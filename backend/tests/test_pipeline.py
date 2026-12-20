from __future__ import annotations

from fastapi.testclient import TestClient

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


def test_align_cues_with_frames_bounds() -> None:
    hits = [{"timestampSec": 0.0, "endSec": 5.0, "spokenHindi": "thoda sa", "vaguePhrase": "thoda sa", "issueType": "unmeasured-quantity", "defaultMeasure": "1 tbsp", "defaultVisual": "v", "defaultTip": "t"}]
    frames = ["f1.jpg", "f2.jpg", "f3.jpg", "f4.jpg"]
    aligned = align_cues_with_frames(hits, frames, 40.0)
    assert aligned[0]["frameUrl"] == "f1.jpg"
    assert aligned[0]["previousFrameUrl"] == "f1.jpg"


def test_scale_ingredients_deterministic() -> None:
    ings = [{"id": "a", "baseGramsOrMl": 1000, "unit": "g"}, {"id": "b", "baseGramsOrMl": 60, "unit": "ml"}]
    scaled = scale_recipe_ingredients(ings, target_servings=2, base_servings=4)
    assert scaled[0]["scaledAmount"] == 500
    assert scaled[1]["scaledAmount"] == 30


def test_analyze_and_verify_roundtrip() -> None:
    resp = client.post(
        "/api/sessions/analyze",
        json={
            "title": "Nani ki Chai",
            "cookName": "Nani",
            "transcriptText": "[00:04] Pani mein thoda sa adrak daal do\n[00:18] Jab khushboo aane lage tab doodh daal dena",
            "durationSec": 40,
            "frameUrls": ["/sample/frames/stage_01_prep.jpg", "/sample/frames/stage_02_ghee.jpg"],
            "servings": 2,
        },
    )
    assert resp.status_code == 200
    sess = resp.json()
    assert sess["executionMode"] in ("local-strands", "aws-live")
    assert len(sess["cues"]) == 2
    cue_id = sess["cues"][0]["id"]

    v = client.post(
        f"/api/sessions/{sess['id']}/cues/{cue_id}/verify",
        json={"estimatedMeasure": "1-inch crushed ginger", "humanNote": "Confirmed by Nani", "status": "family-verified"},
    )
    assert v.status_code == 200
    updated_cue = next(c for c in v.json()["cues"] if c["id"] == cue_id)
    assert updated_cue["status"] == "family-verified"
    assert updated_cue["confidence"] == 1.0


def test_audio_only_session_and_media_upload() -> None:
    s_list = client.get("/api/sessions")
    assert s_list.status_code == 200
    ids = {s["id"] for s in s_list.json()["sessions"]}
    assert "demo-gajar-ka-halwa" in ids
    assert "demo-nani-chai-audio" in ids

    bad = client.post(
        "/api/sessions/upload-media",
        files={"file": ("hack.exe", b"nope", "application/octet-stream")},
    )
    assert bad.status_code == 400

    up = client.post(
        "/api/sessions/upload-media",
        files={"file": ("voice.mp3", b"ID3faketest", "audio/mpeg")},
    )
    assert up.status_code == 200
    meta = up.json()
    assert meta["mediaType"] == "audio"

    dl = client.get(meta["url"])
    assert dl.status_code == 200

    audio_sess = client.post(
        "/api/sessions/analyze",
        json={
            "title": "Dadi Voice Note Dal",
            "cookName": "Dadi",
            "mediaType": "audio",
            "audioUrl": meta["url"],
            "transcriptText": "[00:05] Thoda sa jeera aur chutki bhar hing daal do\n[00:20] Jab khushboo aane lage tab dal palat dena",
            "durationSec": 35,
            "frameUrls": [],
            "waveformPeaks": [0.2, 0.5, 0.8, 0.4, 0.6, 0.9, 0.7, 0.3, 0.5, 0.4, 0.2, 0.1],
            "servings": 4,
        },
    )
    assert audio_sess.status_code == 200
    created = audio_sess.json()
    assert created["mediaType"] == "audio"
    assert created["audioUrl"] == meta["url"]
    assert created["stages"][0]["frameUrl"] == ""

    ph = client.post(
        f"/api/sessions/{created['id']}/stages/{created['stages'][0]['id']}/photo",
        json={"frameUrl": "/sample/frames/stage_02_ghee.jpg"},
    )
    assert ph.status_code == 200
    assert ph.json()["stages"][0]["frameUrl"] == "/sample/frames/stage_02_ghee.jpg"

