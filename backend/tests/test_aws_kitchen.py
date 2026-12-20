"""Exercise the AWS wire contract with real boto3 clients and no AWS/network calls."""
import io
import json
from dataclasses import replace
from urllib.parse import parse_qs, urlsplit

import boto3
import pytest
from botocore.response import StreamingBody
from botocore.stub import Stubber
from fastapi import HTTPException

import aws_kitchen as kitchen
from app import aws_services as aws
from app.strands_pipeline import run_strands_analysis

ACCOUNT = "123456789012"
BUCKET = "andaaz-kitchen-" + "a" * 20
JOB = "andaaz-se-" + "b" * 32
NAME = "c" * 32 + ".mp4"
URI = f"s3://{BUCKET}/uploads/{NAME}"


def client(name):
    return boto3.client(name, region_name=kitchen.REGION, aws_access_key_id="test", aws_secret_access_key="test")


def test_setup_and_reuse_private_bucket(tmp_path, monkeypatch):
    state = tmp_path / "settings.json"
    s3 = client("s3")
    monkeypatch.setattr(kitchen.secrets, "token_hex", lambda n: "a" * 20)
    common = {"Bucket": BUCKET, "ExpectedBucketOwner": ACCOUNT}
    with Stubber(s3) as stub:
        stub.add_response("create_bucket", {}, {"Bucket": BUCKET, "CreateBucketConfiguration":{"LocationConstraint": kitchen.REGION}})
        for setup in (True, False):
            stub.add_response("head_bucket", {}, common)
            if setup:
                stub.add_response("put_public_access_block", {}, dict(common, PublicAccessBlockConfiguration=kitchen.BLOCK))
                stub.add_response("put_bucket_cors", {}, dict(common, CORSConfiguration=kitchen.CORS))
            stub.add_response("get_public_access_block", {"PublicAccessBlockConfiguration": kitchen.BLOCK}, common)
            stub.add_response("get_bucket_cors", kitchen.CORS, common)
            assert kitchen.configure(s3, ACCOUNT, setup, state) == BUCKET
        with pytest.raises(SystemExit, match="mismatch"):
            kitchen.configure(s3,"987654321000",True,state)
        stub.assert_no_pending_responses()


def test_signed_upload_and_playback(monkeypatch):
    monkeypatch.setattr(aws, "settings", replace(aws.settings, s3_bucket=BUCKET))
    monkeypatch.setenv("AWS_ACCESS_KEY_ID","test")
    monkeypatch.setenv("AWS_SECRET_ACCESS_KEY","test")
    result = aws.create_presigned_upload("my-private-name.mp4", "video/mp4", 15700)
    put = urlsplit(result["uploadUrl"])
    assert put.scheme == "https" and "my-private-name" not in put.path
    assert parse_qs(put.query)["X-Amz-SignedHeaders"] == ["content-length;content-type;host"]
    play = aws.playback({"videoUrl": result["s3Uri"]})
    assert urlsplit(play["videoUrl"]).path == put.path


def test_transcribe_job_to_strands_with_word_timing(monkeypatch):
    s3, tx = client("s3"), client("transcribe")
    monkeypatch.setattr(aws, "settings", replace(aws.settings, s3_bucket=BUCKET))
    monkeypatch.setattr(aws, "_s3", lambda: s3)
    monkeypatch.setattr(aws.boto3, "client", lambda name, **kw: tx)
    key = f"transcripts/{JOB}.json"
    params = {"TranscriptionJobName": JOB, "Media":{"MediaFileUri":URI},
              "OutputBucketName":BUCKET, "OutputKey":key, "IdentifyLanguage":True, "LanguageOptions":["hi-IN","en-IN"]}
    doc = {"results":{"items":[{"type":"pronunciation","start_time":t,"alternatives":[{"content":w}]}
                              for t,w in [("0.00","Add"),("3.25","some"),("3.70","ghee")]]}}
    data = json.dumps(doc).encode()
    with Stubber(s3) as objects, Stubber(tx) as jobs:
        objects.add_response("head_object", {"ContentLength": 10000}, {"Bucket":BUCKET,"Key":"uploads/"+NAME})
        jobs.add_response("start_transcription_job", {"TranscriptionJob":{"TranscriptionJobStatus":"IN_PROGRESS"}}, params)
        jobs.add_response("get_transcription_job", {"TranscriptionJob":{"TranscriptionJobStatus":"COMPLETED"}}, {"TranscriptionJobName":JOB})
        objects.add_response("get_object", {"Body":StreamingBody(io.BytesIO(data),len(data))}, {"Bucket":BUCKET,"Key":key})
        assert aws.start_transcribe_job(JOB,URI,"auto")["status"]=="IN_PROGRESS"
        result = aws.get_transcribe_job_result(JOB)
        recipe = run_strands_analysis("Halwa","",result["timestampedText"],6,list("abcdef"),marks=result["marks"])
        assert recipe["cues"][0]["timestampSec"] == 3.25
        assert recipe["stages"][0]["frameUrl"] == "d"
        jobs.assert_no_pending_responses()
        objects.assert_no_pending_responses()


@pytest.mark.parametrize("uri", [URI.replace(BUCKET,"wrong-bucket"),URI.replace(".mp4",".mov")])
def test_bad_input_rejected_before_job(monkeypatch,uri):
    monkeypatch.setattr(aws, "settings", replace(aws.settings,s3_bucket=BUCKET))
    with pytest.raises(HTTPException) as exc:
        aws.start_transcribe_job(JOB,uri,"auto")
    assert exc.value.status_code == 422


def test_port_fallback():
    import socket
    with socket.socket() as busy:
        busy.bind(("127.0.0.1", 0))
        busy.listen()
        used = busy.getsockname()[1]
        assert kitchen.free_port((used, 0)) == 0
        with pytest.raises(SystemExit, match="in use"):
            kitchen.free_port((used,))
    for port in kitchen.PORTS:
        assert f"http://127.0.0.1:{port}" in kitchen.ORIGINS
