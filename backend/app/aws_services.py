from __future__ import annotations

import json
import os
import re
import tempfile
import uuid
from contextlib import contextmanager
from pathlib import Path
from threading import RLock
from typing import Any

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from fastapi import HTTPException

from .config import DATA_DIR, settings

SESSIONS_FILE = DATA_DIR / "sessions.json"
MEDIA_DIR = DATA_DIR / "media"
MEDIA_DIR.mkdir(parents=True, exist_ok=True)
SAFE_NAME = re.compile(r"[a-f0-9]{12,32}\.(?:mp4|webm|mov|m4v|mp3|wav|m4a|ogg|opus|aac)")
MAX_UPLOAD_BYTES = 80 * 1024 * 1024
_lock = RLock()


def _boto_kwargs() -> dict[str, Any]:
    args: dict[str, Any] = {"region_name": settings.aws_region}
    if settings.localstack_endpoint:
        args.update(endpoint_url=settings.localstack_endpoint, aws_access_key_id="test", aws_secret_access_key="test")
    return args


def _s3():
    args = _boto_kwargs()
    if not settings.localstack_endpoint and settings.aws_region == "ap-south-1":
        # Avoid redirects on presigned browser PUTs to newly created Mumbai buckets.
        args["endpoint_url"] = "https://s3.ap-south-1.amazonaws.com"
    return boto3.client("s3", config=Config(signature_version="s3v4"), **args)


def media_name(url: str) -> str:
    prefix = f"s3://{settings.s3_bucket}/uploads/" if settings.s3_bucket else "/api/media/"
    name = url.removeprefix(prefix)
    if not url.startswith(prefix) or not SAFE_NAME.fullmatch(name):
        raise HTTPException(422, "Use a recording uploaded to this library.")
    return name


def playback(session: dict) -> dict:
    result = dict(session)
    if settings.s3_bucket:
        for field in ("audioUrl", "videoUrl", "voice", "movie"):
            uri = result.get(field)
            if uri:
                name = media_name(uri)
                result[field] = _s3().generate_presigned_url(
                    "get_object", Params={"Bucket": settings.s3_bucket, "Key": f"uploads/{name}"}, ExpiresIn=3600,
                )
    return result


def _pack(session: dict) -> str:
    # Keep one copy of a frame shared by several steps, including in local JSON.
    images = {}
    stages = []
    for stage in session["stages"]:
        image = stage["frameUrl"]
        idx = images.setdefault(image, len(images)) if image else None
        stages.append({**stage, "frameUrl": idx})
    return json.dumps({**session, "stages": stages, "_images": list(images)}, ensure_ascii=False, separators=(",", ":"))


def _unpack(session: dict) -> dict:
    images = session.pop("_images", None)
    if images is not None:
        for stage in session["stages"]:
            idx = stage["frameUrl"]
            stage["frameUrl"] = images[idx] if idx is not None else ""
    return session


class SessionStore:
    """One private household library. Local writes use a single API worker."""
    def __init__(self):
        self._table = (boto3.resource("dynamodb", **_boto_kwargs()).Table(settings.dynamo_table)
                       if settings.dynamo_table else None)

    @property
    def backend_name(self) -> str:
        if self._table is not None:
            return "localstack-dynamodb" if settings.localstack_endpoint else "aws-dynamodb"
        return "local-json"

    def _read_local(self) -> dict:
        if not SESSIONS_FILE.exists():
            return {}
        data = json.loads(SESSIONS_FILE.read_text(encoding="utf-8"))
        if not isinstance(data, dict):
            raise ValueError("Invalid library file")
        return data

    def _write_local(self, data: dict) -> None:
        with tempfile.NamedTemporaryFile(dir=SESSIONS_FILE.parent, delete=False, mode="w", encoding="utf-8") as f:
            path = Path(f.name)
            try:
                json.dump(data, f, ensure_ascii=False)
                f.flush()
                os.fsync(f.fileno())
            except Exception:
                path.unlink(missing_ok=True)
                raise
        try:
            path.replace(SESSIONS_FILE)
        finally:
            path.unlink(missing_ok=True)

    def list_sessions(self) -> list[dict]:
        if self._table is not None:
            items, params = [], {"ConsistentRead": True}
            while True:
                page = self._table.scan(**params)
                items.extend(_unpack(json.loads(i["payload"])) for i in page["Items"])
                if not page.get("LastEvaluatedKey"):
                    break
                params["ExclusiveStartKey"] = page["LastEvaluatedKey"]
        else:
            items = [_unpack(v) for v in self._read_local().values()]
        return sorted(items, key=lambda x: x["createdAt"], reverse=True)

    def get_session(self, sid: str) -> dict:
        if self._table is not None:
            item = self._table.get_item(Key={"id": sid}, ConsistentRead=True).get("Item")
            session = json.loads(item["payload"]) if item else None
        else:
            session = self._read_local().get(sid)
        if not session:
            raise HTTPException(404, "Recipe not found.")
        return _unpack(session)

    def save_session(self, session: dict) -> None:
        with _lock:
            previous = session.get("revision", 0)
            session["revision"] = previous + 1
            payload = _pack(session)
            if self._table is not None:
                if len(payload.encode()) > 390_000:
                    raise HTTPException(413, "Recipe exceeds the cloud row limit. Remove photos or use a shorter clip.")
                params = {"ConditionExpression": "attribute_not_exists(id)"}
                if previous:
                    params = {"ConditionExpression": "revision = :r", "ExpressionAttributeValues": {":r": previous}}
                self._table.put_item(Item={"id": session["id"], "revision": previous + 1,
                                           "createdAt": session["createdAt"], "payload": payload}, **params)
            else:
                data = self._read_local()
                data[session["id"]] = json.loads(payload)
                self._write_local(data)

    @contextmanager
    def update(self, sid: str, revision: int | None):
        with _lock:
            session = self.get_session(sid)
            if revision is not None and revision != session.get("revision"):
                raise HTTPException(409, "Recipe changed on another device. Reopen it and try again.")
            yield session
            self.save_session(session)

    def delete_session(self, sid: str, revision: int | None) -> None:
        with _lock:
            existing = self.get_session(sid)
            if revision is not None and revision != existing.get("revision"):
                raise HTTPException(409, "This recipe changed. Refresh before deleting.")
            if self._table is not None:
                self._table.delete_item(Key={"id": sid}, ConditionExpression="revision = :r",
                                        ExpressionAttributeValues={":r": existing["revision"]})
            else:
                data = self._read_local()
                del data[sid]
                self._write_local(data)
            fields = ("videoUrl","audioUrl","voice","movie")
            retained = {s.get(k) for s in self.list_sessions() for k in fields}
            for uri in {existing.get(k) for k in fields} - retained:
                if not uri:
                    continue
                name = media_name(uri)
                if settings.s3_bucket:
                    _s3().delete_object(Bucket=settings.s3_bucket, Key=f"uploads/{name}")
                else:
                    (MEDIA_DIR / name).unlink(missing_ok=True)


store = SessionStore()


def create_presigned_upload(filename: str, content_type: str, size: int) -> dict:
    if not settings.s3_bucket:
        return {"enabled": False}
    key = f"uploads/{uuid.uuid4().hex}{Path(filename).suffix.lower()}"
    url = _s3().generate_presigned_url("put_object", Params={
        "Bucket": settings.s3_bucket, "Key": key, "ContentType": content_type, "ContentLength": size,
    }, ExpiresIn=900)
    return {"enabled": True, "uploadUrl": url, "s3Uri": f"s3://{settings.s3_bucket}/{key}"}


def start_transcribe_job(job_name: str, s3_uri: str, language_code: str) -> dict:
    if not (settings.cloud and settings.s3_bucket):
        raise HTTPException(503, "Amazon Transcribe is not configured.")
    name = media_name(s3_uri)
    if Path(name).suffix not in {".mp4", ".webm", ".m4a", ".wav", ".mp3", ".ogg"}:
        raise HTTPException(422, "Use MP4, WebM, WAV, MP3, Ogg or M4A for Amazon Transcribe.")
    info = _s3().head_object(Bucket=settings.s3_bucket, Key="uploads/" + name)
    if not 0 < info["ContentLength"] <= MAX_UPLOAD_BYTES:
        raise HTTPException(422, "Choose a non-empty recording up to 80 MB.")
    tx = boto3.client("transcribe", **_boto_kwargs())
    params = {
        "TranscriptionJobName": job_name, "Media": {"MediaFileUri": s3_uri},
        "OutputBucketName": settings.s3_bucket, "OutputKey": f"transcripts/{job_name}.json",
    }
    if language_code == "auto":
        params.update(IdentifyLanguage=True, LanguageOptions=["hi-IN", "en-IN"])
    else:
        params["LanguageCode"] = language_code
    job = tx.start_transcription_job(**params)["TranscriptionJob"]
    return {"jobName": job_name, "status": job["TranscriptionJobStatus"]}


def transcribed_lines(parsed: dict, marks: list | None = None) -> str:
    lines, words, start = [], [], None
    for item in parsed.get("results", {}).get("items", []):
        content = item["alternatives"][0]["content"]
        if item.get("type") == "pronunciation":
            if start is None:
                start = float(item.get("start_time", 0))
            if marks is not None and "start_time" in item:
                offset = sum(len(w) + 1 for w in words)
                marks.append({"line": len(lines), "offset": offset, "time": float(item["start_time"])})
            words.append(content)
        elif words:
            words[-1] += content
        if words and (content in (".", "?", "!", "।") or len(words) >= 32):
            lines.append((start, " ".join(words)))
            start, words = None, []
    if words:
        lines.append((start, " ".join(words)))
    if not lines:
        return next((x["transcript"] for x in parsed.get("results", {}).get("transcripts", [])), "")
    return "\n".join(f"[{int(t)//60:02d}:{int(t)%60:02d}.{int(t*100)%100:02d}] {line}" for t, line in lines)


def get_transcribe_job_result(job_name: str) -> dict:
    if not (settings.cloud and settings.s3_bucket):
        raise HTTPException(503, "Amazon Transcribe is not configured.")
    tx = boto3.client("transcribe", **_boto_kwargs())
    job = tx.get_transcription_job(TranscriptionJobName=job_name)["TranscriptionJob"]
    status = job["TranscriptionJobStatus"]
    if status != "COMPLETED":
        return {"status": status, "failureReason": job.get("FailureReason")}
    body = _s3().get_object(Bucket=settings.s3_bucket, Key=f"transcripts/{job_name}.json")["Body"]
    marks = []
    with body:
        text = transcribed_lines(json.load(body), marks)
    if len(text) > 12000 or len(text.splitlines()) > 300 or len(marks) > 6000:
        raise HTTPException(422, "Transcript too long. Split the recording into shorter clips.")
    return {"status": status, "timestampedText": text, "marks": marks}


def synthesize_polly_mp3(text: str) -> bytes | None:
    if not settings.cloud or not settings.polly_voice_id:
        return None
    try:
        polly = boto3.client("polly", **_boto_kwargs())
        return polly.synthesize_speech(Text=text, OutputFormat="mp3", VoiceId=settings.polly_voice_id,
                                       Engine="neural")["AudioStream"].read()
    except (BotoCoreError, ClientError):
        return None
