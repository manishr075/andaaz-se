"""Local, opt-in speech recognition. No recording is sent to a model provider."""
from functools import lru_cache
from importlib.util import find_spec
from threading import Lock

from fastapi import HTTPException

from .config import IS_LAMBDA, settings

_worker = Lock()


def available():
    return not IS_LAMBDA and not settings.s3_bucket and find_spec("faster_whisper") is not None


@lru_cache(maxsize=1)
def _model():
    from faster_whisper import WhisperModel
    return WhisperModel("base", device="cpu", compute_type="int8", cpu_threads=4)


def captions(segments):
    lines, marks = [], []
    for segment in segments:
        text = segment.text.strip()
        if not text:
            continue
        ms = int(segment.start * 1000)
        minutes, rem = divmod(ms, 60000)
        # Keep word offsets only while the original transcript is unchanged.
        pos = 0
        for word in segment.words or []:
            token = word.word.strip()
            offset = text.find(token, pos)
            if offset >= 0 and token:
                marks.append({"line": len(lines), "offset": offset, "time": float(word.start)})
                pos = offset + len(token)
        lines.append(f"[{minutes:02}:{rem//1000:02}.{rem%1000:03}] {text}")
        if len(lines) > 300 or len(marks) > 6000 or len("\n".join(lines)) > 12000:
            raise HTTPException(422, "Split this recording into shorter parts and try again.")
    if not lines:
        raise HTTPException(422, "No speech found. Try a clearer recording or type the steps.")
    return {"timestampedText": "\n".join(lines), "marks": marks}


def transcribe(file, language):
    if not _worker.acquire(blocking=False):
        raise HTTPException(429, "Another recording is being transcribed. Try again shortly.")
    try:
        try:
            model = _model()
        except Exception as exc:
            raise HTTPException(503, "Whisper could not load. Check internet for the first download or import captions.") from exc
        try:
            # Limit decoded length even if the client sent misleading metadata.
            import av
            import numpy as np
            with av.open(file, mode="r", options={"protocol_whitelist": "pipe"}) as source:
                resample = av.AudioResampler(format="s16", layout="mono", rate=16000)
                samples = bytearray()
                for frame in source.decode(audio=0):
                    for chunk in resample.resample(frame):
                        samples.extend(chunk.to_ndarray().tobytes())
                    if len(samples) > 2 * 16000 * 600:
                        raise HTTPException(422, "For local transcription use a clip under 10 minutes.")
                for chunk in resample.resample(None):
                    samples.extend(chunk.to_ndarray().tobytes())
            audio = np.frombuffer(samples, dtype=np.int16).astype(np.float32) / 32768
            segments, _ = model.transcribe(audio, language=language, vad_filter=True, word_timestamps=True)
            return captions(segments)
        except HTTPException:
            raise
        except Exception as exc:
            raise HTTPException(422, "Could not read speech. Check the audio track or import captions.") from exc
    finally:
        _worker.release()
