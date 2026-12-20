from __future__ import annotations

from fastapi.testclient import TestClient

from app.aws_services import SESSIONS_FILE
from app.main import app
from app.strands_pipeline import (
    align_cues_with_frames,
    detect_vague_phrases,
    parse_raw_transcript,
    scale_recipe_ingredients,
)

client = TestClient(app)


def test_health_and_aws_status() -> None:
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json()["ok"] is True

    s = client.get("/api/aws/status")
    assert s.status_code == 200
    data = s.json()
    assert data["strandsInstalled"] is True
    assert data["mode"] in ("local-strands", "aws-live")


def test_starts_empty_without_demo_data() -> None:
    if SESSIONS_FILE.exists():
        SESSIONS_FILE.unlink()
    r = client.get("/api/sessions")
    assert r.status_code == 200
    assert r.json()["sessions"] == []


def test_detect_vague_phrases_hinglish() -> None:
    segs = parse_raw_transcript(
        "[00:05] Kadhai mein thoda sa ghee daal do\n"
        "[00:22] Jab rang badal jaaye tab doodh daalna\n"
        "[00:40] Jab khushboo aane lage tab ek mutthi khoya daal do\n"
        "[00:55] Gajar 1 kg kaddukas kar lo\n",
        duration_sec=60,
    )
    hits = detect_vague_phrases(segs)
    assert len(hits) == 4
    phrases = {h["vaguePhrase"].lower() for h in hits}
    assert "thoda sa" in phrases
    assert any("rang badal" in p for p in phrases)
    assert any("khushboo" in p for p in phrases)
    assert any("ek mutthi" in p for p in phrases)


def test_align_cues_with_and_without_frames() -> None:
    hits = [{"timestampSec": 0.0, "endSec": 5.0, "spokenHindi": "thoda sa", "vaguePhrase": "thoda sa", "issueType": "unmeasured-quantity", "defaultMeasure": "1 tbsp", "defaultVisual": "v", "defaultTip": "t"}]
    aligned_video = align_cues_with_frames(hits, ["f1.jpg", "f2.jpg", "f3.jpg"], 30.0)
    assert aligned_video[0]["frameUrl"] == "f1.jpg"
    aligned_audio = align_cues_with_frames(hits, [], 30.0)
    assert aligned_audio[0]["frameUrl"] == ""


def test_scale_ingredients_deterministic() -> None:
    ings = [{"id": "a", "baseGramsOrMl": 1000, "unit": "g"}, {"id": "b", "baseGramsOrMl": 60, "unit": "ml"}]
    scaled = scale_recipe_ingredients(ings, target_servings=2, base_servings=4)
    assert scaled[0]["scaledAmount"] == 500
    assert scaled[1]["scaledAmount"] == 30


def test_full_live_lifecycle_upload_analyze_verify_photo_delete() -> None:
    bad = client.post("/api/sessions/upload-media", files={"file": ("x.exe", b"nope", "application/octet-stream")})
    assert bad.status_code == 400

    up = client.post("/api/sessions/upload-media", files={"file": ("note.mp3", b"ID3test", "audio/mpeg")})
    assert up.status_code == 200
    meta = up.json()
    assert meta["mediaType"] == "audio"
    assert client.get(meta["url"]).status_code == 200

    resp = client.post(
        "/api/sessions/analyze",
        json={
            "title": "Maa ki Dal Tadka",
            "cookName": "Maa",
            "mediaType": "audio",
            "audioUrl": meta["url"],
            "transcriptText": "[00:05] Thoda sa ghee aur chutki bhar hing daal do\n[00:20] Jab khushboo aane lage tab jeera daalna",
            "durationSec": 40,
            "frameUrls": [],
            "waveformPeaks": [0.2, 0.5, 0.8, 0.4, 0.6, 0.9, 0.7, 0.3, 0.5, 0.4, 0.2, 0.1],
            "servings": 4,
        },
    )
    assert resp.status_code == 200
    sess = resp.json()
    assert sess["isDemoData"] is False
    assert sess["mediaType"] == "audio"
    assert len(sess["cues"]) >= 2

    cue_id = sess["cues"][0]["id"]
    v = client.post(
        f"/api/sessions/{sess['id']}/cues/{cue_id}/verify",
        json={"estimatedMeasure": "2 tbsp ghee", "humanNote": "Confirmed", "status": "family-verified"},
    )
    assert v.status_code == 200
    assert next(c for c in v.json()["cues"] if c["id"] == cue_id)["status"] == "family-verified"

    ph = client.post(
        f"/api/sessions/{sess['id']}/stages/{sess['stages'][0]['id']}/photo",
        json={"frameUrl": "data:image/jpeg;base64,/9j/4AAQSkZJRg=="},
    )
    assert ph.status_code == 200

    dl = client.delete(f"/api/sessions/{sess['id']}")
    assert dl.status_code == 200
    assert client.get(f"/api/sessions/{sess['id']}").status_code == 404
    # Orphaned local media file must be deleted when its session is removed
    assert client.get(meta["url"]).status_code == 404
