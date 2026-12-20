from __future__ import annotations

import importlib.metadata
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal

from fastapi import FastAPI, File, HTTPException, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from mangum import Mangum
from pydantic import BaseModel, Field

from .aws_services import (
    MEDIA_DIR,
    create_presigned_upload,
    get_s3_presigned_get,
    get_transcribe_job_result,
    start_transcribe_job,
    store,
    synthesize_polly_mp3,
    upload_file_to_s3,
)
from .config import settings
from .strands_pipeline import run_strands_analysis, scale_recipe_ingredients

app = FastAPI(
    title="Andaaz Se API",
    version="1.0.0",
    description="AWS Strands Agents + Transcribe + S3 + DynamoDB + Polly backend for WinterHacks 2026.",
)

origins = [o.strip() for o in settings.cors_origins.split(",") if o.strip()] or ["*"]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


ALLOWED_MEDIA_EXTS = {".mp4", ".webm", ".mov", ".m4v", ".mp3", ".wav", ".m4a", ".ogg", ".opus", ".aac", ".jpg", ".jpeg", ".png", ".webp"}
MAX_UPLOAD_BYTES = 80 * 1024 * 1024  # 80 MB local cap
SAFE_NAME_RE = re.compile(r"^[a-f0-9]{12}\.[a-z0-9]{2,5}$")


class AnalyzeRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=120)
    cookName: str = "Dadi"
    transcriptText: str = Field(..., min_length=3, max_length=12000)
    durationSec: float = Field(default=60.0, ge=3.0, le=3600.0)
    frameUrls: list[str] = Field(default_factory=list, max_length=12)
    language: str = "Hinglish (hi-IN / en-IN)"
    servings: int = Field(default=4, ge=1, le=30)
    videoUrl: str = ""
    audioUrl: str = ""
    mediaType: Literal["video", "audio", "text"] = "video"
    waveformPeaks: list[float] = Field(default_factory=list, max_length=100)


class StagePhotoRequest(BaseModel):
    frameUrl: str = Field(..., min_length=10)


class VerifyCueRequest(BaseModel):
    estimatedMeasure: str | None = None
    beginnerTranslation: str | None = None
    humanNote: str | None = None
    status: str = "family-verified"


class ScaleRequest(BaseModel):
    servings: int = Field(..., ge=1, le=40)


class UploadUrlRequest(BaseModel):
    filename: str
    contentType: str = "video/mp4"


class TranscribeStartRequest(BaseModel):
    s3Uri: str
    languageCode: str = "auto"


class PollyRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=900)


@app.get("/api/health")
def health() -> dict[str, Any]:
    return {"ok": True, "service": "andaaz-se", "storage": store.backend_name}


@app.get("/api/aws/status")
def aws_status() -> dict[str, Any]:
    mode = settings.effective_mode
    live_cloud = mode == "aws-live"
    return {
        "backendConnected": True,
        "mode": mode,
        "strandsInstalled": True,
        "strandsVersion": importlib.metadata.version("strands-agents"),
        "bedrockConfigured": bool(settings.use_bedrock and settings.has_aws_credentials),
        "awsCredentialsPresent": settings.has_aws_credentials,
        "localstackDetected": bool(settings.localstack_endpoint),
        "s3Bucket": settings.s3_bucket or "not-configured (browser local frames)",
        "dynamoTable": settings.dynamo_table or f"local-json ({store.backend_name})",
        "region": settings.aws_region,
        "pollyAvailable": live_cloud,
        "transcribeAvailable": live_cloud,
        "disclaimer": (
            "Live AWS mode active — uploads use S3/Transcribe/Bedrock/Polly."
            if live_cloud
            else "Free local Strands mode active — Strands @tool functions run locally with zero AWS cost; set AWS credentials + infra/template.yaml outputs to switch to live cloud."
        ),
    }


@app.get("/api/sessions")
def list_sessions() -> dict[str, Any]:
    return {"sessions": store.list_sessions(), "storage": store.backend_name}


@app.get("/api/sessions/{session_id}")
def get_session(session_id: str) -> dict[str, Any]:
    sess = store.get_session(session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="Session not found")
    return sess


@app.post("/api/sessions/upload-media")
async def upload_media(file: UploadFile = File(...)) -> dict[str, Any]:
    """Save uploaded media locally (or S3 on AWS Lambda) and return a playable URL."""
    suffix = Path(file.filename or "clip.mp4").suffix.lower()
    if suffix not in ALLOWED_MEDIA_EXTS:
        raise HTTPException(status_code=400, detail=f"Unsupported file format '{suffix}'. Upload MP4, WebM, MOV, MP3, WAV, M4A, OGG, or an image.")
    content = await file.read()
    if len(content) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="File exceeds 80 MB limit.")
    safe_name = f"{uuid.uuid4().hex[:12]}{suffix}"
    is_audio = suffix in {".mp3", ".wav", ".m4a", ".ogg", ".opus", ".aac"} or (file.content_type or "").startswith("audio/")
    is_image = suffix in {".jpg", ".jpeg", ".png", ".webp"} or (file.content_type or "").startswith("image/")
    s3_key = f"uploads/{safe_name}"
    s3_uri = upload_file_to_s3(content, s3_key, file.content_type or "application/octet-stream")
    if s3_uri:
        # Return a presigned GET URL so playback works seamlessly across phones and Lambda restarts
        play_url = get_s3_presigned_get(s3_key, expires_in=86400) or f"/api/media/{safe_name}"
    else:
        (MEDIA_DIR / safe_name).write_bytes(content)
        play_url = f"/api/media/{safe_name}"
    return {
        "url": play_url,
        "filename": safe_name,
        "mediaType": "image" if is_image else ("audio" if is_audio else "video"),
        "bytes": len(content),
        "s3Uri": s3_uri,
    }


@app.delete("/api/sessions/{session_id}")
def delete_session(session_id: str) -> dict[str, Any]:
    removed = store.delete_session(session_id)
    if removed is None:
        raise HTTPException(status_code=404, detail="Session not found")
    return {"ok": True, "deletedId": session_id}


@app.get("/api/media/{filename}")
def get_media(filename: str) -> FileResponse:
    if not SAFE_NAME_RE.match(filename):
        raise HTTPException(status_code=400, detail="Invalid media filename")
    path = (MEDIA_DIR / filename).resolve()
    if not str(path).startswith(str(MEDIA_DIR.resolve())) or not path.exists():
        raise HTTPException(status_code=404, detail="Media file not found")
    return FileResponse(path)


@app.post("/api/sessions/analyze")
def analyze_session(req: AnalyzeRequest) -> dict[str, Any]:
    safe_frames = req.frameUrls[:8]
    session = run_strands_analysis(
        title=req.title,
        cook_name=req.cookName,
        transcript_text=req.transcriptText,
        duration_sec=req.durationSec,
        frame_urls=safe_frames,
        language=req.language,
        servings=req.servings,
        video_url=req.videoUrl,
        audio_url=req.audioUrl,
        media_type=req.mediaType,
        waveform_peaks=req.waveformPeaks,
    )
    store.save_session(session)
    return session


@app.post("/api/sessions/{session_id}/stages/{stage_id}/photo")
def attach_stage_photo(session_id: str, stage_id: str, req: StagePhotoRequest) -> dict[str, Any]:
    sess = store.get_session(session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="Session not found")
    matched = False
    for stg in sess.get("stages", []):
        if stg["id"] == stage_id:
            stg["frameUrl"] = req.frameUrl
            matched = True
            break
    if not matched:
        raise HTTPException(status_code=404, detail="Stage not found")
    for cue in sess.get("cues", []):
        if cue["stageId"] == stage_id and not cue.get("frameUrl"):
            cue["frameUrl"] = req.frameUrl
    store.save_session(sess)
    return sess


@app.post("/api/sessions/{session_id}/cues/{cue_id}/verify")
def verify_cue(session_id: str, cue_id: str, req: VerifyCueRequest) -> dict[str, Any]:
    sess = store.get_session(session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="Session not found")
    updated = False
    for cue in sess.get("cues", []):
        if cue["id"] == cue_id:
            if req.estimatedMeasure is not None:
                cue["estimatedMeasure"] = req.estimatedMeasure.strip()[:120]
            if req.beginnerTranslation is not None:
                cue["beginnerTranslation"] = req.beginnerTranslation.strip()[:600]
            if req.humanNote is not None:
                cue["humanNote"] = req.humanNote.strip()[:400]
            cue["status"] = req.status if req.status in ("aligned", "needs-check", "family-verified") else "family-verified"
            cue["source"] = "human-verified" if cue["status"] == "family-verified" else cue["source"]
            cue["confidence"] = 1.0 if cue["status"] == "family-verified" else cue["confidence"]
            updated = True
            break
    if not updated:
        raise HTTPException(status_code=404, detail="Cue not found")
    sess.setdefault("trace", []).append(
        {
            "id": f"tr-{uuid.uuid4().hex[:6]}",
            "step": "Family Verification Lock-In",
            "agent": "HumanLoop",
            "detail": f"Cue `{cue_id}` updated to `{req.status}` by family reviewer.",
            "timestamp": datetime.now(timezone.utc).strftime("%H:%M:%S"),
            "status": "ok",
            "latencyMs": 8,
        }
    )
    store.save_session(sess)
    return sess


@app.post("/api/sessions/{session_id}/stages/{stage_id}/toggle")
def toggle_stage(session_id: str, stage_id: str) -> dict[str, Any]:
    sess = store.get_session(session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="Session not found")
    found = False
    for stg in sess.get("stages", []):
        if stg["id"] == stage_id:
            stg["completed"] = not bool(stg.get("completed", False))
            found = True
            break
    if not found:
        raise HTTPException(status_code=404, detail="Stage not found")
    store.save_session(sess)
    return sess


@app.post("/api/sessions/{session_id}/scale")
def scale_session(session_id: str, req: ScaleRequest) -> dict[str, Any]:
    sess = store.get_session(session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="Session not found")
    scaled = scale_recipe_ingredients(
        sess.get("ingredients", []),
        target_servings=req.servings,
        base_servings=int(sess.get("baseServings", 4)),
    )
    return {"baseServings": sess.get("baseServings", 4), "targetServings": req.servings, "ingredients": scaled}


@app.post("/api/sessions/upload-url")
def upload_url(req: UploadUrlRequest) -> dict[str, Any]:
    return create_presigned_upload(req.filename, req.contentType)


@app.post("/api/transcribe/start")
def transcribe_start(req: TranscribeStartRequest) -> dict[str, Any]:
    job_name = f"andaaz-se-{uuid.uuid4().hex[:10]}"
    return start_transcribe_job(job_name, req.s3Uri, req.languageCode)


@app.get("/api/transcribe/{job_name}")
def transcribe_status(job_name: str) -> dict[str, Any]:
    if not re.match(r"^[a-zA-Z0-9._-]{3,120}$", job_name):
        raise HTTPException(status_code=400, detail="Invalid job name")
    return get_transcribe_job_result(job_name)


@app.post("/api/polly/speak")
def polly_speak(req: PollyRequest) -> Response:
    audio = synthesize_polly_mp3(req.text)
    if audio is None:
        raise HTTPException(
            status_code=503,
            detail="Amazon Polly unavailable in local free mode; browser Web Speech API will read this step aloud.",
        )
    return Response(content=audio, media_type="audio/mpeg")


# AWS Lambda entry point (API Gateway HTTP API v2) via Mangum
handler = Mangum(app)
