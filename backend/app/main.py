from __future__ import annotations

import importlib.metadata
import re
import secrets
import uuid
from pathlib import Path
from typing import Annotated, Literal

from botocore.exceptions import BotoCoreError, ClientError
from fastapi import Depends, FastAPI, Header, HTTPException, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from mangum import Mangum
from pydantic import BaseModel, ConfigDict, Field, StringConstraints

from . import speech
from .aws_services import (
    MAX_UPLOAD_BYTES, MEDIA_DIR, SAFE_NAME, create_presigned_upload, get_transcribe_job_result,
    media_name, playback, start_transcribe_job, store, synthesize_polly_mp3,
)
from .config import BASE_DIR, IS_LAMBDA, settings
from .strands_pipeline import run_strands_analysis, scale_recipe_ingredients


def require_access(authorization: str = Header(default="")):
    if settings.access_key and not secrets.compare_digest(
        authorization.encode(), f"Bearer {settings.access_key}".encode()
    ):
        raise HTTPException(401, "Enter the access key for this kitchen.")


app = FastAPI(title="Andaaz Se", version="2.0.0", dependencies=[Depends(require_access)])
app.add_middleware(
    CORSMiddleware, allow_origins=[s.strip() for s in settings.cors_origins.split(",") if s.strip()],
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"], allow_headers=["Authorization", "Content-Type", "If-Match"],
)


@app.exception_handler(ClientError)
@app.exception_handler(BotoCoreError)
@app.exception_handler(OSError)
@app.exception_handler(ValueError)
async def service_error(_request, exc):
    if isinstance(exc, ClientError) and exc.response["Error"]["Code"] == "ConditionalCheckFailedException":
        return JSONResponse({"detail": "This recipe changed. Reopen it before saving."}, 409)
    return JSONResponse({"detail": "Storage or cloud service unavailable. Check the server configuration and retry."}, 503)


class Payload(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, allow_inf_nan=False)


Photo = Annotated[str, StringConstraints(max_length=150_000, pattern=r"^data:image/(jpeg|png|webp);base64,[a-zA-Z0-9+/]+=*$")]
Revision = Annotated[int | None, Header(alias="If-Match")]


class WordMark(Payload):
    line: int = Field(ge=0, lt=300)
    offset: int = Field(ge=0, le=12000)
    time: float = Field(ge=0, le=3600)


class AnalyzeRequest(Payload):
    marks: list[WordMark] = Field(default_factory=list, max_length=6000)
    title: str = Field(min_length=1, max_length=120)
    cookName: str = Field(default="", max_length=80)
    transcriptText: str = Field(min_length=1, max_length=12000)
    durationSec: float = Field(default=60, gt=0, le=3600)
    frameUrls: list[Photo] = Field(default_factory=list, max_length=6)
    language: str = Field(default="Hinglish", max_length=50)
    servings: int = Field(default=4, ge=1, le=30)
    videoUrl: str = Field(default="", max_length=512)
    audioUrl: str = Field(default="", max_length=512)
    mediaType: Literal["video", "audio", "text"] = "text"
    waveformPeaks: list[Annotated[float, Field(ge=0, le=1)]] = Field(default_factory=list, max_length=100)


class Keepsake(Payload):
    memory: str = Field(default="", max_length=1500)
    link: str = Field(default="", max_length=1200, pattern=r"^(https://[^\s]+)?$")
    cover: Photo | None = None
    voice: str | None = None
    movie: str | None = None


@app.post("/api/sessions/{session_id}/keepsake")
def save_keepsake(session_id: str, req: Keepsake, revision: Revision = None):
    edits = req.model_dump(exclude_unset=True)
    for key in ("voice", "movie"):
        if edits.get(key):
            name = media_name(edits[key])
            if not settings.s3_bucket and not (MEDIA_DIR / name).is_file():
                raise HTTPException(404, "Recording missing.")
    with store.update(session_id, revision) as session:
        session.update(edits)
    return playback(session)


class StagePhotoRequest(Payload):
    frameUrl: Photo
    frameTime: float | None = Field(default=None, ge=0)


class VerifyCueRequest(Payload):
    estimatedMeasure: str = Field(min_length=1, max_length=120)
    beginnerTranslation: str | None = Field(default=None, max_length=600)
    humanNote: str = Field(default="", max_length=400)
    status: Literal["family-verified", "needs-check"] = "family-verified"
    ingredientIndex: int | None = Field(default=None, ge=0)
    amount: float | None = Field(default=None, gt=0, le=1e7)
    unit: str = Field(default="", max_length=24)


class Ingredient(Payload):
    name: str = Field(min_length=1, max_length=80)
    baseGramsOrMl: float | None = Field(default=None, gt=0, le=1e7)
    unit: str = Field(default="", max_length=24)


class IngredientRequest(Payload):
    ingredients: list[Ingredient] = Field(max_length=100)


class ScaleRequest(Payload):
    servings: int = Field(ge=1, le=40)


class UploadUrlRequest(Payload):
    filename: str = Field(max_length=256)
    contentType: str = Field(max_length=120)
    size: int = Field(gt=0, le=MAX_UPLOAD_BYTES)


class TranscribeStartRequest(Payload):
    s3Uri: str = Field(max_length=512)
    languageCode: Literal["hi-IN", "en-IN", "auto"] = "auto"


class PollyRequest(Payload):
    text: str = Field(min_length=1, max_length=900)


@app.get("/api/health")
def health():
    return {"ok": True, "service": "andaaz-se", "storage": store.backend_name}


@app.get("/api/aws/status")
def aws_status():
    return {
        "mode": "localstack" if settings.localstack_endpoint else "aws-live" if settings.cloud else "local-strands",
        "localSpeech": speech.available(), "strandsInstalled": True, "strandsVersion": importlib.metadata.version("strands-agents"),
        "storage": store.backend_name, "region": settings.aws_region,
        "accessRequired": bool(settings.access_key), "s3Enabled": bool(settings.s3_bucket),
        "pollyAvailable": settings.cloud and bool(settings.polly_voice_id), "transcribeAvailable": settings.cloud and bool(settings.s3_bucket),
        "bedrockConfigured": settings.use_bedrock and settings.cloud,
    }


@app.get("/api/sessions")
def list_sessions(summary: bool = False):
    sessions = store.list_sessions()
    if summary:
        items = [{
            "id": s["id"], "title": s["title"], "cookName": s["cookName"], "mediaType": s["mediaType"],
            "stepCount": len(s["stages"]), "openCues": sum(c["status"] != "family-verified" for c in s["cues"]),
            "thumbnail": s.get("cover") or next((st["frameUrl"] for st in s["stages"] if st["frameUrl"]), ""),
            "revision": s.get("revision", 0), "createdAt": s["createdAt"],
        } for s in sessions]
    else:
        items = [playback(s) for s in sessions]
    return {"sessions": items, "storage": store.backend_name}


@app.get("/api/sessions/{session_id}")
def get_session(session_id: str):
    return playback(store.get_session(session_id))


def new_filename(filename: str) -> str:
    name = uuid.uuid4().hex + Path(filename).suffix.lower()
    if not SAFE_NAME.fullmatch(name):
        raise HTTPException(400, "Unsupported file type. Choose a supported audio or video file.")
    return name


@app.post("/api/sessions/upload-media")
def upload_media(file: UploadFile):
    if settings.s3_bucket:
        raise HTTPException(400, "Use the direct S3 upload for this installation.")
    name = new_filename(file.filename or "")
    if not file.size or file.size > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "Choose a non-empty file up to 80 MB.")
    path = MEDIA_DIR / name
    try:
        with path.open("xb") as target:
            while chunk := file.file.read(1024 * 1024):
                target.write(chunk)
    except OSError:
        path.unlink(missing_ok=True)
        raise
    audio = Path(name).suffix in {".mp3", ".wav", ".m4a", ".ogg", ".opus", ".aac"} or (file.content_type or "").startswith("audio/")
    return {"url": f"/api/media/{name}", "mediaType": "audio" if audio else "video"}


@app.get("/api/media/{filename}")
def get_media(filename: str):
    if not SAFE_NAME.fullmatch(filename) or not (MEDIA_DIR / filename).is_file():
        raise HTTPException(404, "Recording not found.")
    return FileResponse(MEDIA_DIR / filename, headers={"X-Content-Type-Options": "nosniff", "Cache-Control": "no-store"})


@app.delete("/api/sessions/{session_id}")
def delete_session(session_id: str, revision: Revision = None):
    store.delete_session(session_id, revision)
    return {"ok": True, "deletedId": session_id}


@app.post("/api/sessions/analyze")
def analyze_session(req: AnalyzeRequest):
    if (bool(req.videoUrl) != (req.mediaType == "video")) or (bool(req.audioUrl) != (req.mediaType == "audio")):
        raise HTTPException(422, "Select the correct file or choose written steps.")
    uri = req.videoUrl or req.audioUrl
    if uri:
        name = media_name(uri)
        if not settings.s3_bucket and not (MEDIA_DIR / name).is_file():
            raise HTTPException(404, "The recording is missing. Upload it again.")
    try:
        session = run_strands_analysis(
            req.title, req.cookName, req.transcriptText, req.durationSec, req.frameUrls,
            req.language, req.servings, req.videoUrl, req.audioUrl, req.mediaType, req.waveformPeaks, [m.model_dump() for m in req.marks],
        )
    except ValueError as exc:
        raise HTTPException(422, str(exc)) from exc
    store.save_session(session)
    return playback(session)


def find_item(items, item_id):
    item = next((x for x in items if x["id"] == item_id), None)
    if not item:
        raise HTTPException(404, "Step or cue not found.")
    return item


@app.post("/api/sessions/{session_id}/stages/{stage_id}/photo")
def attach_stage_photo(session_id: str, stage_id: str, req: StagePhotoRequest, revision: Revision = None):
    with store.update(session_id, revision) as s:
        stage = find_item(s["stages"], stage_id)
        if req.frameTime is not None and req.frameTime > s["videoDurationSec"]:
            raise HTTPException(422, "Photo time is outside the clip.")
        stage.update(frameUrl=req.frameUrl, frameTime=req.frameTime, pickedByCook=True)
    return playback(s)


@app.post("/api/sessions/{session_id}/cues/{cue_id}/verify")
def verify_cue(session_id: str, cue_id: str, req: VerifyCueRequest, revision: Revision = None):
    with store.update(session_id, revision) as s:
        cue = find_item(s["cues"], cue_id)
        cue.update(estimatedMeasure=req.estimatedMeasure, humanNote=req.humanNote, status=req.status)
        if req.beginnerTranslation is not None:
            cue["beginnerTranslation"] = req.beginnerTranslation
        if req.ingredientIndex is not None:
            if req.ingredientIndex >= len(s["ingredients"]) or not req.amount or not req.unit:
                raise HTTPException(422, "Choose an ingredient, amount and unit.")
            s["ingredients"][req.ingredientIndex].update(baseGramsOrMl=req.amount, unit=req.unit)
    return playback(s)


@app.post("/api/sessions/{session_id}/stages/{stage_id}/toggle")
def toggle_stage(session_id: str, stage_id: str, revision: Revision = None):
    with store.update(session_id, revision) as s:
        stage = find_item(s["stages"], stage_id)
        stage["completed"] = not stage["completed"]
    return playback(s)


@app.post("/api/sessions/{session_id}/ingredients")
def edit_ingredients(session_id: str, req: IngredientRequest, revision: Revision = None):
    with store.update(session_id, revision) as s:
        s["ingredients"] = [i.model_dump() for i in req.ingredients]
    return playback(s)


@app.post("/api/sessions/{session_id}/scale")
def scale_session(session_id: str, req: ScaleRequest):
    s = store.get_session(session_id)
    return {"baseServings": s["baseServings"], "targetServings": req.servings,
            "ingredients": scale_recipe_ingredients(s["ingredients"], req.servings, s["baseServings"])}


@app.post("/api/sessions/upload-url")
def upload_url(req: UploadUrlRequest):
    new_filename(req.filename)
    return create_presigned_upload(req.filename, req.contentType, req.size)


@app.post("/api/transcribe/local")
def local_speech(file: UploadFile, language: Literal["auto", "hi-IN", "en-IN"] = "auto"):
    if not speech.available():
        raise HTTPException(503, "Start the local app with --speech or import captions.")
    new_filename(file.filename or "")
    if not file.size or file.size > MAX_UPLOAD_BYTES:
        raise HTTPException(413, "Choose a non-empty recording up to 80 MB.")
    return speech.transcribe(file.file, None if language == "auto" else language[:2])


@app.post("/api/transcribe/start")
def transcribe_start(req: TranscribeStartRequest):
    return start_transcribe_job(f"andaaz-se-{uuid.uuid4().hex}", req.s3Uri, req.languageCode)


@app.get("/api/transcribe/{job_name}")
def transcribe_status(job_name: str):
    if not re.fullmatch(r"andaaz-se-[a-f0-9]{32}", job_name):
        raise HTTPException(400, "Invalid job name.")
    return get_transcribe_job_result(job_name)


@app.post("/api/polly/speak")
def polly_speak(req: PollyRequest):
    audio = synthesize_polly_mp3(req.text)
    if audio is None:
        raise HTTPException(503, "Cloud voice unavailable.")
    return Response(content=audio, media_type="audio/mpeg")


# One origin for the installed app, including on a phone. Vite is only needed in development.
dist = BASE_DIR.parent / "frontend" / "dist"
if not IS_LAMBDA and (dist / "index.html").is_file():
    app.mount("/", StaticFiles(directory=dist, html=True), name="web")

if IS_LAMBDA:
    handler = Mangum(app, lifespan="off")
