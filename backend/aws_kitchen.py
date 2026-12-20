"""Prepare a dedicated Mumbai bucket or launch the loopback-only AWS kitchen."""
import json
import os
from pathlib import Path
import re
import secrets
import socket
import sys

import boto3
from botocore.exceptions import BotoCoreError, ClientError

REGION = "ap-south-1"
BASE = Path(__file__).resolve().parent
STATE = BASE / "data" / "aws-kitchen.json"
PORTS = (8000, 8080, 8088)
ORIGINS = [f"http://{host}:{port}" for port in PORTS for host in ("127.0.0.1", "localhost")]


def free_port(ports=PORTS):
    for port in ports:
        with socket.socket() as probe:
            try:
                probe.bind(("127.0.0.1", port))
            except OSError:
                continue
            return port
    raise SystemExit("Ports 8000, 8080 and 8088 are in use. Stop an old kitchen with Ctrl+C.")


CORS = {"CORSRules": [{
    "AllowedOrigins": ORIGINS,
    "AllowedMethods": ["PUT", "GET", "HEAD"],
    "AllowedHeaders": ["*"],
    "ExposeHeaders": ["ETag", "Content-Range", "Accept-Ranges"],
    "MaxAgeSeconds": 300,
}]}
BLOCK = dict(BlockPublicAcls=True, IgnorePublicAcls=True, BlockPublicPolicy=True, RestrictPublicBuckets=True)


def configure(s3, account, setup, state=STATE):
    if not state.exists():
        if not setup:
            raise SystemExit("First run python3 start.py --setup-aws to create the private bucket.")
        bucket = "andaaz-kitchen-" + secrets.token_hex(10)
        state.parent.mkdir(parents=True, exist_ok=True)
        s3.create_bucket(Bucket=bucket, CreateBucketConfiguration={"LocationConstraint": REGION})
        print("Created", bucket, flush=True)
        # Save the identity immediately so retries continue with the same bucket.
        with state.open("x") as output:
            json.dump({"account": account, "bucket": bucket}, output)
    info = json.loads(state.read_text())
    bucket = info["bucket"]
    if info["account"] != account or not re.fullmatch(r"andaaz-kitchen-[a-f0-9]{20}", bucket):
        raise SystemExit("AWS account or bucket mismatch. Check the selected profile.")
    params = {"Bucket": bucket, "ExpectedBucketOwner": account}
    s3.head_bucket(**params)
    if setup:
        s3.put_public_access_block(**params, PublicAccessBlockConfiguration=BLOCK)
        s3.put_bucket_cors(**params, CORSConfiguration=CORS)
    actual = s3.get_public_access_block(**params)["PublicAccessBlockConfiguration"]
    if not all(actual.get(key) for key in BLOCK):
        raise SystemExit("Public access protection changed. Run --setup-aws to restore it.")
    rules = s3.get_bucket_cors(**params)["CORSRules"]
    if len(rules) != 1 or any(set(rules[0].get(k, [])) != set(CORS["CORSRules"][0][k])
                              for k in ("AllowedOrigins", "AllowedMethods", "AllowedHeaders")):
        raise SystemExit("The bucket needs localhost CORS. Run --setup-aws again.")
    return bucket


def main():
    if sys.argv[1:] not in (["--setup-aws"], ["--aws"]):
        raise SystemExit("Use --setup-aws or --aws alone. This launcher serves loopback addresses only.")
    setup = sys.argv[1] == "--setup-aws"
    if not os.environ.get("AWS_PROFILE"):
        raise SystemExit("Select the signed-in AWS profile first, e.g. export AWS_PROFILE=andaaz")
    session = boto3.Session(profile_name=os.environ["AWS_PROFILE"], region_name=REGION)
    identity = session.client("sts").get_caller_identity()
    if identity["Arn"].endswith(":root"):
        raise SystemExit("Use a development IAM user or role instead of root.")
    bucket = configure(session.client("s3"), identity["Account"], setup)
    print(f"Verified private S3 bucket {bucket} in {REGION}.", flush=True)
    if setup:
        print("Run python3 start.py --aws to start the kitchen.")
        return
    port = free_port()
    key = secrets.token_urlsafe(24)
    # Match the explicit profile used for setup, even if the shell has old access keys.
    for name in ("AWS_ACCESS_KEY_ID","AWS_SECRET_ACCESS_KEY","AWS_SESSION_TOKEN","AWS_DEFAULT_PROFILE"):
        os.environ.pop(name, None)
    os.environ.update(AWS_REGION=REGION, AWS_DEFAULT_REGION=REGION, S3_BUCKET=bucket,
                      DATA_DIR=str(BASE / "data" / bucket), USE_BEDROCK="false", DYNAMODB_TABLE="",
                      LOCALSTACK_ENDPOINT="", POLLY_VOICE_ID="", ANDAAZ_ACCESS_KEY=key,
                      CORS_ORIGINS=",".join(ORIGINS), PYTHON_DOTENV_DISABLED="1")
    print("Temporary kitchen key (keep private):", key, flush=True)
    os.execv(sys.executable, [sys.executable, str(BASE / "serve.py"), "--port", str(port)])


if __name__ == "__main__":
    try:
        main()
    except ClientError as exc:
        raise SystemExit(f"{exc.operation_name}: {exc.response['Error']['Code']}. Check AWS permissions and profile.") from None
    except BotoCoreError as exc:
        raise SystemExit(f"{type(exc).__name__}: check your CLI sign-in and network, then retry.") from None
