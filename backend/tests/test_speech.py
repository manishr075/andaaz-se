from types import SimpleNamespace as Item

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

from app import main, speech
from app.strands_pipeline import run_strands_analysis

client = TestClient(main.app)


def test_offset_uses_spoken_word_and_correct_frame():
    words = [Item(word=" Add", start=0.25), Item(word=" thoda", start=3.2)]
    result = speech.captions([Item(start=0.25, text=" Add thoda sa ghee", words=words)])
    assert result["timestampedText"] == "[00:00.250] Add thoda sa ghee"
    recipe = run_strands_analysis("Halwa", "", result["timestampedText"], 6,
                                  list("abcdef"), marks=result["marks"])
    assert recipe["cues"][0]["timestampSec"] == 3.2
    assert recipe["stages"][0]["frameUrl"] == "d"
    assert recipe["cues"][0]["wordTimed"] is True


def test_mistimed_word_falls_back_to_step():
    recipe = run_strands_analysis("Chai", "", "[00:01] Some sugar", 5, [],
                                  marks=[dict(line=0, offset=0, time=8)])
    assert recipe["cues"][0]["timestampSec"] == 1
    assert not recipe["cues"][0]["wordTimed"]


def test_silence_and_overlong_text():
    for segments in ([], [Item(start=0, text="a"*12001, words=None)]):
        with pytest.raises(HTTPException) as err:
            speech.captions(segments)
        assert err.value.status_code == 422


def test_local_api_optional(monkeypatch):
    monkeypatch.setattr(speech, "available", lambda: False)
    assert not client.get("/api/aws/status").json()["localSpeech"]
    assert client.post("/api/transcribe/local", files={"file": ("tea.mp4", b"x")}).status_code == 503


def test_local_api_language_and_upload(monkeypatch):
    monkeypatch.setattr(speech, "available", lambda: True)
    monkeypatch.setattr(speech, "transcribe", lambda file, lang: [file.read().decode(), lang])
    response = client.post("/api/transcribe/local?language=hi-IN", files={"file": ("tea.wav", b"tea")})
    assert response.json() == ["tea", "hi"]
    assert client.post("/api/transcribe/local", files={"file": ("bad.txt", b"x")}).status_code == 400
    assert client.post("/api/transcribe/local", files={"file": ("tea.wav", b"")}).status_code == 413
