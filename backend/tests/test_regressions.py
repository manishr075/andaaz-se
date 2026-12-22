from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from io import BytesIO
import wave

import pytest
from botocore.exceptions import ClientError
from fastapi.testclient import TestClient

from app import aws_services, main
from app.aws_services import SESSIONS_FILE, store, transcribed_lines
from app.ingredients import extract_ingredients
from app.strands_pipeline import parse_raw_transcript, run_strands_analysis

client = TestClient(main.app)


def create(text="Add 100 ml milk.\nAdd a little sugar.", **kwargs):
    res = client.post("/api/sessions/analyze", json={"title": "Chai", "transcriptText": text, **kwargs})
    assert res.status_code == 200, res.text
    return res.json()


def test_no_invented_measures_steps_or_waveforms():
    s = create()
    assert [x["baseGramsOrMl"] for x in s["ingredients"]] == [100, None]
    assert s["cues"][0]["estimatedMeasure"] == ""
    assert s["waveformPeaks"] == []
    assert len(s["stages"]) == 2
    assert all("heatPercent" not in st for st in s["stages"])
    assert not create("Stir gently.")["ingredients"]
    assert client.post("/api/sessions/analyze", json={"title": "Soup", "transcriptText": "    "}).status_code == 422


@pytest.mark.parametrize("line,amount,unit", [
    ("1½ cups milk", 1.5, "cup"), ("1 / 0 cup water", None, ""),
    ("1/2 tsp salt", 0.5, "tsp"), ("Add 1 1/2 cups of milk", 1.5, "cup"),
    ("gajar 1 kg", 1, "kg"), ("२ चम्मच घी", 2, "spoon"), ("a little sugar", None, ""),
    ("Add 2-3 tsp salt", None, ""), ("Add 1 tsp salt, then 2 tsp salt", None, ""),
])
def test_amounts(line, amount, unit):
    ingredient, = extract_ingredients([line])
    assert (ingredient["baseGramsOrMl"], ingredient["unit"]) == (amount, unit)


def test_hindi_and_multiple_cues_are_reachable():
    s = create("थोड़ा सा घी डालो। खुशबू आने पर एक मुट्ठी गाजर डालो।\nA pinch of salt, then a pinch of sugar.")
    assert len(s["stages"]) == 2
    assert [c["vaguePhrase"] for c in s["cues"]] == ["थोड़ा सा", "खुशबू", "एक मुट्ठी", "pinch", "pinch"]
    assert {c["stageId"] for c in s["cues"]} == {x["id"] for x in s["stages"]}


def test_short_clip_and_interpolated_timestamps():
    s = run_strands_analysis("Chai", "Maa", "[00:00] Milk\nAdd sugar.\n[00:03.250] Stir until fragrant.", 5, ["a","b","c"])
    assert s["videoDurationSec"] == 5
    assert [x["startSec"] for x in s["stages"]] == [0, 1.625, 3.25]
    assert s["stages"][1]["estimatedTime"]
    assert s["cues"][0]["timestampSec"] == 3.25
    assert s["stages"][2]["frameUrl"] == "b"
    assert len(parse_raw_transcript("Add\n" * 20, 4)) == 20


@pytest.mark.parametrize("lines", ["[00:05] Out of bounds", "[00:03] Later\n[00:01] Earlier", "[00:68] Invalid"])
def test_bad_clip_timestamps(lines):
    with pytest.raises(ValueError):
        parse_raw_transcript(lines, 5)


def test_confirm_and_scale_persist_with_stale_edit_rejected():
    s = create()
    path = "/api/sessions/" + s["id"]
    body = {"estimatedMeasure": "2 tsp sugar", "humanNote": "Level spoons", "ingredientIndex": 1, "amount": 2, "unit": "tsp"}
    endpoint = path + "/cues/" + s["cues"][0]["id"] + "/verify"
    assert client.post(endpoint, json={"estimatedMeasure": " "}).status_code == 422
    assert client.post(endpoint, json=body, headers={"If-Match": "1"}).status_code == 200
    assert client.post(endpoint, json=body, headers={"If-Match": "1"}).status_code == 409
    assert client.delete(path, headers={"If-Match": "1"}).status_code == 409
    assert client.get(path).json()["cues"][0]["humanNote"] == "Level spoons"
    scaled = client.post(path + "/scale", json={"servings": 2}).json()
    assert [i["scaledAmount"] for i in scaled["ingredients"]] == [50, 1]
    assert client.get("/api/sessions?summary=true").json()["sessions"][0]["openCues"] == 0
    items = [{"name": "Tulsi", "baseGramsOrMl": None, "unit": ""}]
    assert client.post(path + "/ingredients", json={"ingredients": items}).json()["ingredients"] == items
    assert client.post(path + "/scale", json={"servings": 8}).json()["ingredients"][0]["scaledAmount"] is None


def test_real_wave_upload_seek_and_replace_photo():
    data = BytesIO()
    with wave.open(data, "wb") as wav:
        wav.setparams((1, 2, 8000, 0, "NONE", ""))
        wav.writeframes(bytes(16000))
    url = client.post("/api/sessions/upload-media", files={"file": ("clip.wav", data.getvalue(), "audio/wav")}).json()["url"]
    part = client.get(url, headers={"Range": "bytes=0-3"})
    assert part.status_code == 206 and part.content == b"RIFF"
    s = create("Warm milk", audioUrl=url, mediaType="audio", durationSec=1)
    path = "/api/sessions/" + s["id"]
    for image in ("AAAA","BBBB"):
        photo = "data:image/jpeg;base64," + image
        assert client.post(path+"/stages/stg-01/photo", json={"frameUrl": photo}).status_code == 200
        assert client.get(path).json()["stages"][0]["frameUrl"] == photo
    assert client.delete(path).status_code == 200
    assert client.get(url).status_code == 404


def test_bad_uploads_and_media_mismatches():
    assert client.post("/api/sessions/upload-media", files={"file": ("clip.wav", b"", "audio/wav")}).status_code == 413
    for url in ("", "blob:temporary", "https://example.invalid/clip.mp4"):
        response = client.post("/api/sessions/analyze", json={"title": "a", "transcriptText": "Mix", "mediaType": "video", "videoUrl": url})
        assert response.status_code == 422


def test_cloud_write_failure_never_claims_a_local_save(monkeypatch):
    class Unavailable:
        def put_item(self, **_):
            raise ClientError({"Error":{"Code":"ServiceUnavailable"}}, "PutItem")
    monkeypatch.setattr(store, "_table", Unavailable())
    result = client.post("/api/sessions/analyze", json={"title":"Soup","transcriptText":"Stir"})
    assert result.status_code == 503 and not SESSIONS_FILE.exists()


def test_corrupt_library_is_not_overwritten():
    SESSIONS_FILE.write_text("{incomplete", encoding="utf-8")
    assert client.get("/api/sessions").status_code == 503
    assert client.post("/api/sessions/analyze", json={"title":"Soup","transcriptText":"Stir"}).status_code == 503
    assert SESSIONS_FILE.read_text() == "{incomplete"


def test_concurrent_saves_preserved():
    with ThreadPoolExecutor(max_workers=4) as pool:
        results = list(pool.map(lambda i: create("Stir step " + str(i)), range(10)))
    assert len(results) == len(client.get("/api/sessions").json()["sessions"]) == 10


def test_access_key_protects_data_and_media(monkeypatch):
    monkeypatch.setattr(main, "settings", replace(main.settings, access_key="test-kitchen"))
    for path in ("/api/sessions", "/api/aws/status", "/api/media/123456789abc.mp3"):
        assert client.get(path).status_code == 401
    assert client.get("/api/sessions", headers={"Authorization":"Bearer test-kitchen"}).status_code == 200


def test_transcription_groups_and_preserves_words():
    items = [{"type":"pronunciation","start_time":"5.25","alternatives":[{"content":"दूध"}]},
             {"type":"punctuation","alternatives":[{"content":"।"}]}]
    assert transcribed_lines({"results":{"items":items}}) == "[00:05.25] दूध।"


def test_cloud_pagination_and_image_deduplication(monkeypatch):
    s = create("Stir\nStrain")
    for stage in s["stages"]:
        stage["frameUrl"] = "data:image/jpeg;base64,AAAA"
    payload = aws_services._pack(s)
    assert payload.count("data:image/jpeg") == 1
    class Pages:
        def scan(self, **kwargs):
            page = {"Items":[{"payload":payload}]}
            if "ExclusiveStartKey" not in kwargs:
                page["LastEvaluatedKey"] = {"id":"page"}
            return page
    monkeypatch.setattr(store,"_table",Pages())
    assert len(store.list_sessions()) == 2


def test_keepsake_edits():
    s = create()
    path = '/api/sessions/' + s['id']
    headers = {'If-Match': str(s['revision'])}
    data = {'link':'https://example.org/', 'memory':'Sunday', 'cover':'data:image/png;base64,AAAA'}
    assert client.post(path+'/keepsake', headers=headers, json=data).is_success
    assert client.get(path).json()['memory']=='Sunday'
    assert client.get('/api/sessions?summary=true').json()['sessions'][0]['thumbnail']==data['cover']
    assert client.post(path+'/keepsake', headers=headers, json=data).status_code==409
    assert client.post(path+'/keepsake', json={'link':'file:///temp'}).status_code==422


def test_extra_recording_cleanup():
    s=create()
    path='/api/sessions/'+s['id']
    uri=client.post('/api/sessions/upload-media',files={'file':('note.mp3',b'example')}).json()['url']
    assert client.post(path+'/keepsake',json={'voice':uri}).is_success
    assert client.get(uri).is_success
    assert client.delete(path).is_success
    assert client.get(uri).status_code==404


def test_measures_follow_the_correct_prepared_ingredient():
    rows = extract_ingredients(["Add ghee 500 g grated carrots and 2 tbsp of chopped almonds."])
    assert [r["baseGramsOrMl"] for r in rows] == [None, 500, 2]
    assert extract_ingredients(["1 or 2 cups milk"])[0]["baseGramsOrMl"] is None


def test_browser_vocabulary_matches_the_python_tools():
    import json
    from export_rules import TARGET, vocabulary
    assert json.loads(TARGET.read_text(encoding="utf-8")) == json.loads(json.dumps(vocabulary()))
