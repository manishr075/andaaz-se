from __future__ import annotations

import importlib.metadata
import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import FastAPI, HTTPException, Response
from fastapi.middleware.cors import CORSMiddleware
from mangum import Mangum
from pydantic import BaseModel, Field

from .aws_services import (
    create_presigned_upload,
    start_transcribe_job,
    store,
    synthesize_polly_mp3,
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


class AnalyzeRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=120)
    cookName: str = "Dadi"
    transcriptText: str = Field(..., min_length=3, max_length=12000)
    durationSec: float = Field(default=60.0, ge=5.0, le=3600.0)
    frameUrls: list[str] = Field(default_factory=list, max_length=12)
    language: str = "Hinglish (hi-IN / en-IN)"
    servings: int = Field(default=4, ge=1, le=30)
    videoUrl: str = ""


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


@app.post("/api/sessions/analyze")
def analyze_session(req: AnalyzeRequest) -> dict[str, Any]:
    # Strip oversized data URLs only if needed? Allow compact JPEG frame thumbnails (~20-60KB each)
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
    )
    store.save_session(session)
    return session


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
