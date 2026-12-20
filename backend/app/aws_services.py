from __future__ import annotations

import json
import urllib.request
import uuid
from typing import Any

import boto3
from botocore.exceptions import BotoCoreError, ClientError

from .config import DATA_DIR, settings

SESSIONS_FILE = DATA_DIR / "sessions.json"
MEDIA_DIR = DATA_DIR / "media"
MEDIA_DIR.mkdir(parents=True, exist_ok=True)


def _boto_kwargs() -> dict[str, Any]:
    kwargs: dict[str, Any] = {"region_name": settings.aws_region}
    if settings.localstack_endpoint:
        kwargs["endpoint_url"] = settings.localstack_endpoint
    return kwargs


class SessionStore:
    """Real recipe storage starting completely empty.

    Uses Amazon DynamoDB when configured (or LocalStack), otherwise persists
    user-created sessions locally in `backend/data/sessions.json`.
    """

    def __init__(self) -> None:
        self._table = None
        if settings.dynamo_table and (settings.has_aws_credentials or settings.localstack_endpoint):
            try:
                dynamodb = boto3.resource("dynamodb", **_boto_kwargs())
                self._table = dynamodb.Table(settings.dynamo_table)
            except Exception:
                self._table = None

    @property
    def backend_name(self) -> str:
        if self._table is not None:
            return "localstack-dynamodb" if settings.localstack_endpoint else "aws-dynamodb"
        return "local-json"

    def _read_local(self) -> dict[str, dict[str, Any]]:
        if not SESSIONS_FILE.exists():
            return {}
        try:
            raw = json.loads(SESSIONS_FILE.read_text(encoding="utf-8"))
            return raw if isinstance(raw, dict) else {}
        except Exception:
            return {}

    def _write_local(self, data: dict[str, dict[str, Any]]) -> None:
        SESSIONS_FILE.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")

    def list_sessions(self) -> list[dict[str, Any]]:
        if self._table is not None:
            try:
                resp = self._table.scan(Limit=50)
                items = resp.get("Items", [])
                parsed = [json.loads(i["payload"]) if "payload" in i else i for i in items]
                parsed.sort(key=lambda x: x.get("createdAt", ""), reverse=True)
                return parsed
            except (BotoCoreError, ClientError):
                pass
        items = list(self._read_local().values())
        items.sort(key=lambda x: x.get("createdAt", ""), reverse=True)
        return items

    def get_session(self, session_id: str) -> dict[str, Any] | None:
        if self._table is not None:
            try:
                resp = self._table.get_item(Key={"id": session_id})
                item = resp.get("Item")
                if item:
                    return json.loads(item["payload"]) if "payload" in item else item
            except (BotoCoreError, ClientError):
                pass
        return self._read_local().get(session_id)

    def save_session(self, session: dict[str, Any]) -> dict[str, Any]:
        if self._table is not None:
            try:
                self._table.put_item(
                    Item={
                        "id": session["id"],
                        "createdAt": session.get("createdAt", ""),
                        "payload": json.dumps(session, ensure_ascii=False),
                    }
                )
                return session
            except (BotoCoreError, ClientError):
                pass
        data = self._read_local()
        data[session["id"]] = session
        self._write_local(data)
        return session

    def delete_session(self, session_id: str) -> dict[str, Any] | None:
        existing = self.get_session(session_id)
        if existing is None:
            return None
        if self._table is not None:
            try:
                self._table.delete_item(Key={"id": session_id})
                self._cleanup_local_media(existing)
                return existing
            except (BotoCoreError, ClientError):
                pass
        data = self._read_local()
        if session_id in data:
            del data[session_id]
            self._write_local(data)
            self._cleanup_local_media(existing)
            return existing
        return None

    @staticmethod
    def _cleanup_local_media(session: dict[str, Any]) -> None:
        """Delete orphaned local uploaded media files when a session is removed."""
        for key in ("videoUrl", "audioUrl"):
            url = str(session.get(key) or "")
            if "/api/media/" in url:
                fname = url.rsplit("/api/media/", 1)[-1].split("?")[0]
                candidate = (MEDIA_DIR / fname).resolve()
                if str(candidate).startswith(str(MEDIA_DIR.resolve())) and candidate.exists():
                    try:
                        candidate.unlink()
                    except OSError:
                        pass


store = SessionStore()


def create_presigned_upload(filename: str, content_type: str = "video/mp4") -> dict[str, Any]:
    if not settings.s3_bucket or not (settings.has_aws_credentials or settings.localstack_endpoint):
        return {
            "enabled": False,
            "mode": "local",
            "message": "S3 not configured yet — file saved securely on your local server.",
        }
    safe_file = filename.replace(" ", "_")
    key = f"uploads/{uuid.uuid4().hex[:8]}_{safe_file}"
    try:
        s3 = boto3.client("s3", **_boto_kwargs())
        upload_url = s3.generate_presigned_url(
            "put_object",
            Params={"Bucket": settings.s3_bucket, "Key": key, "ContentType": content_type},
            ExpiresIn=900,
        )
        # Bucket stays private (BlockPublicAccess=true); return a signed GET URL for playback
        playback_url = s3.generate_presigned_url(
            "get_object",
            Params={"Bucket": settings.s3_bucket, "Key": key},
            ExpiresIn=604800,
        )
        return {
            "enabled": True,
            "mode": "localstack-s3" if settings.localstack_endpoint else "aws-s3",
            "bucket": settings.s3_bucket,
            "key": key,
            "uploadUrl": upload_url,
            "playbackUrl": playback_url,
            "s3Uri": f"s3://{settings.s3_bucket}/{key}",
        }
    except (BotoCoreError, ClientError) as exc:
        return {
            "enabled": False,
            "mode": "error",
            "message": f"S3 presign failed ({type(exc).__name__}): {exc}",
        }


def upload_file_to_s3(local_bytes: bytes, key: str, content_type: str) -> str | None:
    if not settings.s3_bucket or not (settings.has_aws_credentials or settings.localstack_endpoint):
        return None
    try:
        s3 = boto3.client("s3", **_boto_kwargs())
        s3.put_object(Bucket=settings.s3_bucket, Key=key, Body=local_bytes, ContentType=content_type)
        return f"s3://{settings.s3_bucket}/{key}"
    except (BotoCoreError, ClientError):
        return None


def get_s3_presigned_get(key: str, expires_in: int = 3600) -> str | None:
    if not settings.s3_bucket or not (settings.has_aws_credentials or settings.localstack_endpoint):
        return None
    try:
        s3 = boto3.client("s3", **_boto_kwargs())
        return s3.generate_presigned_url(
            "get_object",
            Params={"Bucket": settings.s3_bucket, "Key": key},
            ExpiresIn=expires_in,
        )
    except (BotoCoreError, ClientError):
        return None


def start_transcribe_job(job_name: str, s3_uri: str, language_code: str | None = None) -> dict[str, Any]:
    if not (settings.has_aws_credentials and not settings.localstack_endpoint):
        return {
            "enabled": False,
            "message": "Amazon Transcribe needs live AWS credentials + an S3 bucket.",
        }
    try:
        tx = boto3.client("transcribe", **_boto_kwargs())
        lang = language_code or settings.transcribe_language
        params: dict[str, Any] = {
            "TranscriptionJobName": job_name,
            "Media": {"MediaFileUri": s3_uri},
            "OutputBucketName": settings.s3_bucket,
        }
        if lang == "auto":
            params["IdentifyLanguage"] = True
            params["LanguageOptions"] = ["hi-IN", "en-IN"]
        else:
            params["LanguageCode"] = lang
        resp = tx.start_transcription_job(**params)
        job = resp["TranscriptionJob"]
        return {
            "enabled": True,
            "jobName": job["TranscriptionJobName"],
            "status": job["TranscriptionJobStatus"],
        }
    except (BotoCoreError, ClientError) as exc:
        return {"enabled": False, "message": f"Transcribe error ({type(exc).__name__}): {exc}"}


def _format_mmss(sec: float) -> str:
    s = max(0, int(sec))
    return f"{s // 60:02d}:{s % 60:02d}"


def get_transcribe_job_result(job_name: str) -> dict[str, Any]:
    """Poll Amazon Transcribe and convert word-level items into timestamped [MM:SS] lines."""
    if not (settings.has_aws_credentials and not settings.localstack_endpoint):
        return {"enabled": False, "status": "UNAVAILABLE", "message": "AWS credentials not configured."}
    try:
        tx = boto3.client("transcribe", **_boto_kwargs())
        resp = tx.get_transcription_job(TranscriptionJobName=job_name)
        job = resp["TranscriptionJob"]
        status = job["TranscriptionJobStatus"]
        if status != "COMPLETED":
            return {
                "enabled": True,
                "jobName": job_name,
                "status": status,
                "failureReason": job.get("FailureReason"),
            }

        uri = job["Transcript"]["TranscriptFileUri"]
        # Fetch transcript JSON cleanly (either via S3 if stored in our bucket or presigned URI)
        raw_text = ""
        if settings.s3_bucket and settings.s3_bucket in uri:
            key = uri.split(f"{settings.s3_bucket}/", 1)[-1].split("?")[0]
            s3 = boto3.client("s3", **_boto_kwargs())
            raw_text = s3.get_object(Bucket=settings.s3_bucket, Key=key)["Body"].read().decode("utf-8")
        else:
            with urllib.request.urlopen(uri, timeout=15) as r:
                raw_text = r.read().decode("utf-8")

        parsed = json.loads(raw_text)
        items = parsed.get("results", {}).get("items", [])
        lines: list[str] = []
        buf_words: list[str] = []
        buf_start: float | None = None
        for item in items:
            itype = item.get("type")
            content = item.get("alternatives", [{}])[0].get("content", "")
            if itype == "pronunciation":
                start = float(item.get("start_time", 0.0))
                if buf_start is None:
                    buf_start = start
                buf_words.append(content)
            elif itype == "punctuation" and buf_words:
                buf_words[-1] = f"{buf_words[-1]}{content}"
                if content in (".", "?", "!", "।") and len(buf_words) >= 3:
                    lines.append(f"[{_format_mmss(buf_start or 0.0)}] {' '.join(buf_words)}")
                    buf_words = []
                    buf_start = None
        if buf_words:
            lines.append(f"[{_format_mmss(buf_start or 0.0)}] {' '.join(buf_words)}")

        full_text = parsed.get("results", {}).get("transcripts", [{}])[0].get("transcript", "")
        return {
            "enabled": True,
            "jobName": job_name,
            "status": "COMPLETED",
            "timestampedText": "\n".join(lines) if lines else full_text,
            "rawTranscript": full_text,
        }
    except (BotoCoreError, ClientError, Exception) as exc:
        return {"enabled": False, "status": "FAILED", "message": f"Transcribe fetch failed: {exc}"}


def synthesize_polly_mp3(text: str) -> bytes | None:
    if not (settings.has_aws_credentials and not settings.localstack_endpoint):
        return None
    try:
        polly = boto3.client("polly", **_boto_kwargs())
        resp = polly.synthesize_speech(
            Text=text[:900],
            OutputFormat="mp3",
            VoiceId=settings.polly_voice_id,
            Engine="neural",
        )
        return resp["AudioStream"].read()
    except (BotoCoreError, ClientError):
        return None
