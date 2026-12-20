"""Publish the isolated AWS demo. Default mode only builds and tests locally."""
import argparse
import json
import os
from pathlib import Path
import secrets
import shutil
import subprocess
import tempfile
import time
import zipfile

import boto3
from botocore.exceptions import BotoCoreError, ClientError
import httpx

from aws_kitchen import BASE, REGION, STATE

ROOT = BASE.parent
TEMPLATE = ROOT / "infra/demo.yaml"


def run(*args, cwd=BASE, **kwargs):
    subprocess.run(args, cwd=cwd, check=True, **kwargs)


def archive(folder, target):
    with zipfile.ZipFile(target, "w", zipfile.ZIP_DEFLATED) as bundle:
        for path in sorted(folder.rglob("*")):
            if path.is_symlink():
                raise SystemExit(f"Unexpected symlink in build: {path.name}")
            if path.is_file() and "__pycache__" not in path.parts:
                bundle.write(path, path.relative_to(folder))


def package(tmp):
    target = tmp / "lambda"
    lock = tmp / "locked.txt"
    run("uv", "export", "--frozen", "--no-dev", "--no-emit-project", "-o", lock, stdout=subprocess.DEVNULL)
    run("uv", "pip", "install", "--no-deps", "--only-binary", ":all:", "--python-version", "3.12",
        "--python-platform", "x86_64-manylinux_2_28", "--target", target, "-r", lock)
    (target / "app").mkdir()
    for module in (BASE / "app").glob("*.py"):
        if module.is_symlink():
            raise SystemExit("Check application symlinks.")
        shutil.copyfile(module, target / "app" / module.name)
    bundle = tmp / "api.zip"
    archive(target, bundle)
    with zipfile.ZipFile(bundle) as z:
        if sum(f.file_size for f in z.infolist()) >= 250 * 1024**2:
            raise SystemExit("Lambda package too large.")
    return bundle


def frontend(tmp, endpoint):
    out = tmp / "web"
    run("npm", "run", "build", "--", "--outDir", out, cwd=ROOT / "frontend",
        env=dict(os.environ, VITE_API_URL=endpoint))
    if not (out / "index.html").is_file() or not any(endpoint in f.read_text() for f in out.glob("assets/*.js")):
        raise SystemExit("Frontend API URL check failed.")
    bundle = tmp / "web.zip"
    archive(out, bundle)
    return bundle


def prepare_stack(session, bucket, bundle, key, name):
    cf = session.client("cloudformation")
    template = TEMPLATE.read_text()
    cf.validate_template(TemplateBody=template)
    path = "deployments/" + secrets.token_hex(12) + ".zip"
    with bundle.open("rb") as body:
        session.client("s3").put_object(Bucket=bucket, Key=path, Body=body)
    print("Private Lambda package:", path, flush=True)
    args = dict(StackName=name, TemplateBody=template, Capabilities=["CAPABILITY_IAM", "CAPABILITY_AUTO_EXPAND"],
                Parameters=[{"ParameterKey": k, "ParameterValue": v} for k,v in
                            {"ArtifactBucket":bucket, "ArtifactKey":path, "KitchenKey":key}.items()])
    try:
        cf.describe_stacks(StackName=name)
    except ClientError as exc:
        if exc.response["Error"]["Code"] != "ValidationError" or "does not exist" not in str(exc):
            raise
        cf.create_stack(**args)
        operation = "create"
    else:
        cf.update_stack(**args)
        operation = "update"
    print("Waiting for CloudFormation:", name, flush=True)
    cf.get_waiter(f"stack_{operation}_complete").wait(StackName=name, WaiterConfig={"Delay":12,"MaxAttempts":125})
    stack = cf.describe_stacks(StackName=name)["Stacks"][0]
    return {o["OutputKey"]:o["OutputValue"] for o in stack["Outputs"]}


def publish_site(amplify, app_id, bundle):
    args = dict(appId=app_id, branchName="main")
    job = amplify.create_deployment(**args)
    # The upload URL is signed. Never print it, including on errors.
    with bundle.open("rb") as body:
        response = httpx.put(job["zipUploadUrl"], content=body.read(), timeout=150)
    if not response.is_success:
        raise SystemExit(f"Amplify upload failed with HTTP {response.status_code}.")
    amplify.start_deployment(**args, jobId=job["jobId"])
    for _ in range(100):
        status = amplify.get_job(**args, jobId=job["jobId"])["job"]["summary"]["status"]
        if status == "SUCCEED":
            return
        if status in ("CANCELLED","FAILED"):
            break
        time.sleep(6)
    raise SystemExit("Inspect the deployment job in Amplify: " + status)


def verify(site, api, key):
    for _ in range(16):
        try:
            home = httpx.get(site, timeout=12)
            if home.status_code == 200 and 'id="root"' in home.text:
                break
        except httpx.RequestError:
            pass
        time.sleep(5)
    else:
        raise SystemExit("Website not ready. Check Amplify and DNS.")
    url = api + "/api/aws/status"
    if httpx.get(url, timeout=35).status_code != 401:
        raise SystemExit("API lock check failed. Do not share the URL.")
    response = httpx.get(url, headers={"Origin":site,"Authorization":"Bearer "+key}, timeout=35)
    if response.status_code != 200 or response.headers.get("access-control-allow-origin") != site:
        raise SystemExit("Check API authorization and CORS in CloudFormation.")
    status = response.json()
    if not all(status.get(k) for k in ("s3Enabled","transcribeAvailable","strandsInstalled","accessRequired")):
        raise SystemExit("Check the cloud service settings.")


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--publish", action="store_true", help="Create or update billable AWS resources")
    args = parser.parse_args()
    with tempfile.TemporaryDirectory() as temp:
        tmp = Path(temp)
        run("uv","run","--frozen","--python","3.12","python","-m","pytest","-q")
        run("npm","ci","--no-audit","--no-fund",cwd=ROOT / "frontend")
        bundle = package(tmp)
        frontend(tmp, "https://example.invalid")
        print("Local API and web packages built.", flush=True)
        if not args.publish:
            return
        if not STATE.exists():
            raise SystemExit("Use the existing checkout containing backend/data/aws-kitchen.json.")
        state = json.loads(STATE.read_text())
        session = boto3.Session(profile_name=os.environ["AWS_PROFILE"], region_name=REGION)
        identity = session.client("sts").get_caller_identity()
        if identity["Arn"].endswith(":root") or identity["Account"] != state["account"]:
            raise SystemExit("Select a non-root deployment profile in the original AWS account.")
        bucket = state["bucket"]
        if not bucket.startswith("andaaz-kitchen-"):
            raise SystemExit("Unexpected package bucket.")
        s3 = session.client("s3")
        protection = s3.get_public_access_block(Bucket=bucket, ExpectedBucketOwner=identity["Account"])
        if not all(protection["PublicAccessBlockConfiguration"].values()):
            raise SystemExit("Package bucket must block public access.")
        name = "andaaz-demo-" + bucket[-10:]
        keyfile = STATE.parent / (name + ".key")
        if not keyfile.exists():
            with keyfile.open("x",opener=lambda p,flags:os.open(p, flags, 0o600)) as f:
                f.write(secrets.token_urlsafe(32)+"\n")
        key = keyfile.read_text().strip()
        outputs = prepare_stack(session,bucket,bundle,key,name)
        site, api = outputs["Website"], outputs["ApiEndpoint"]
        web = frontend(tmp,api)
        publish_site(session.client("amplify"),outputs["AppId"],web)
        verify(site,api,key)
        print("Website:",site,"\nAPI:",api,"\nPrivate key file:",keyfile)
        print("Next, upload a short approved clip to verify S3 and Amazon Transcribe.")


if __name__ == "__main__":
    try:
        main()
    except ClientError as exc:
        raise SystemExit(f"{exc.operation_name}: {exc.response['Error']['Code']}. Check the deployment role and stack events.") from None
    except (BotoCoreError, httpx.HTTPError) as exc:
        raise SystemExit(f"{type(exc).__name__}: check credentials, CloudFormation events and Amplify jobs.") from None
