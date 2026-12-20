from __future__ import annotations

import copy
import json
from typing import Any

import boto3
from botocore.exceptions import BotoCoreError, ClientError

from .config import DATA_DIR, settings
from .sample_data import SAMPLE_SESSIONS

SESSIONS_FILE = DATA_DIR / "sessions.json"
MEDIA_DIR = DATA_DIR / "media"
MEDIA_DIR.mkdir(parents=True, exist_ok=True)


def _boto_kwargs() -> dict[str, Any]:
    kwargs: dict[str, Any] = {"region_name": settings.aws_region}
    if settings.localstack_endpoint:
        kwargs["endpoint_url"] = settings.localstack_endpoint
    return kwargs


class SessionStore:
    """Uses Amazon DynamoDB when configured (or LocalStack), with transparent local JSON persistence."""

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
            data = {s["id"]: copy.deepcopy(s) for s in SAMPLE_SESSIONS}
            self._write_local(data)
            return data
        try:
            raw = json.loads(SESSIONS_FILE.read_text(encoding="utf-8"))
            for sample in SAMPLE_SESSIONS:
                if sample["id"] not in raw:
                    raw[sample["id"]] = copy.deepcopy(sample)
            return raw
        except Exception:
            data = {s["id"]: copy.deepcopy(s) for s in SAMPLE_SESSIONS}
            self._write_local(data)
            return data

    def _write_local(self, data: dict[str, dict[str, Any]]) -> None:
        SESSIONS_FILE.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")

    def list_sessions(self) -> list[dict[str, Any]]:
        if self._table is not None:
            try:
                resp = self._table.scan(Limit=30)
                items = resp.get("Items", [])
                parsed = [json.loads(i["payload"]) if "payload" in i else i for i in items]
                for sample in reversed(SAMPLE_SESSIONS):
                    if not any(s.get("id") == sample["id"] for s in parsed):
                        parsed.insert(0, copy.deepcopy(sample))
                return parsed
            except (BotoCoreError, ClientError):
                pass
        return list(self._read_local().values())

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


store = SessionStore()


def create_presigned_upload(filename: str, content_type: str = "video/mp4") -> dict[str, Any]:
    if not settings.s3_bucket or not (settings.has_aws_credentials or settings.localstack_endpoint):
        return {
            "enabled": False,
            "mode": "local",
            "message": "S3 bucket not configured. Frames stay in your browser and metadata is saved locally.",
        }
    key = f"uploads/{filename.replace(' ', '_')}"
    try:
        s3 = boto3.client("s3", **_boto_kwargs())
        url = s3.generate_presigned_url(
            "put_object",
            Params={"Bucket": settings.s3_bucket, "Key": key, "ContentType": content_type},
            ExpiresIn=900,
        )
        return {
            "enabled": True,
            "mode": "localstack-s3" if settings.localstack_endpoint else "aws-s3",
            "bucket": settings.s3_bucket,
            "key": key,
            "uploadUrl": url,
            "s3Uri": f"s3://{settings.s3_bucket}/{key}",
        }
    except (BotoCoreError, ClientError) as exc:
        return {
            "enabled": False,
            "mode": "error",
            "message": f"S3 presign failed ({type(exc).__name__}): {exc}",
        }


def start_transcribe_job(job_name: str, s3_uri: str, language_code: str | None = None) -> dict[str, Any]:
    if not (settings.has_aws_credentials and not settings.localstack_endpoint):
        return {
            "enabled": False,
            "message": "Amazon Transcribe requires live AWS credentials (Free Tier includes 60 min/month for 12 months).",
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

