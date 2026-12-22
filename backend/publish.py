"""Publish the isolated AWS demo. Default mode only builds and tests locally."""
import argparse
import json
import os
import re
from pathlib import Path
import secrets
import shutil
import subprocess
import tempfile
import time
import zipfile

import boto3
from botocore.exceptions import BotoCoreError, ClientError, WaiterError
import httpx

from aws_kitchen import BASE, REGION, STATE, BLOCK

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
    run("npm", "run", "build", "--", "--outDir", out, "--emptyOutDir", cwd=ROOT / "frontend",
        env=dict(os.environ, VITE_API_URL=endpoint))
    if not (out / "index.html").is_file() or not any(endpoint in f.read_text() for f in out.glob("assets/*.js")):
        raise SystemExit("Frontend API URL check failed.")
    bundle = tmp / "web.zip"
    archive(out, bundle)
    return bundle


def prepare_stack(session, bucket, bundle, key, name):
    cf = session.client("cloudformation")
    template = TEMPLATE.read_text()
    operation = stack_operation(cf, name)
    path = "deployments/" + secrets.token_hex(12) + ".zip"
    with bundle.open("rb") as body:
        session.client("s3").put_object(Bucket=bucket, Key=path, Body=body)
    print("Private Lambda package:", path, flush=True)
    args = dict(StackName=name, TemplateBody=template, Capabilities=["CAPABILITY_IAM", "CAPABILITY_AUTO_EXPAND"],
                Parameters=[{"ParameterKey": k, "ParameterValue": v} for k,v in
                            {"ArtifactBucket":bucket, "ArtifactKey":path, "KitchenKey":key}.items()])
    if operation == "create":
        cf.create_stack(**args)
    else:
        cf.update_stack(**args)
    print("Waiting for CloudFormation:", name, flush=True)
    try:
        cf.get_waiter(f"stack_{operation}_complete").wait(StackName=name, WaiterConfig={"Delay":12,"MaxAttempts":125})
    except WaiterError:
        show_failures(cf, name)
        raise SystemExit(f"Stack {name} did not finish successfully. Inspect its events in {REGION}.") from None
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


def show_failures(cf, name):
    """Show failed resources and denied operations without logging raw event data."""
    try:
        events = cf.describe_stack_events(StackName=name)["StackEvents"]
    except (ClientError, BotoCoreError):
        print("Stack events unavailable. Check cloudformation:DescribeStackEvents.")
        return
    for event in events:
        status = event["ResourceStatus"]
        if status in {"CREATE_IN_PROGRESS", "UPDATE_IN_PROGRESS"} and event.get("ResourceType") == "AWS::CloudFormation::Stack":
            break
        reason = event.get("ResourceStatusReason", "")
        denied = re.search(r"not authorized to perform:\s*([\w-]+:\w+)", reason, re.I)
        if denied or (status.endswith("_FAILED") and "cancelled" not in reason.lower()):
            print(event["LogicalResourceId"], status, "denied " + denied[1] if denied else "")


def stack_operation(cf, name):
    try:
        status = cf.describe_stacks(StackName=name)["Stacks"][0]["StackStatus"]
    except ClientError as exc:
        if exc.response["Error"]["Code"] == "ValidationError" and "does not exist" in str(exc):
            return "create"
        raise
    if status in {"CREATE_COMPLETE", "UPDATE_COMPLETE", "UPDATE_ROLLBACK_COMPLETE"}:
        return "update"
    if status == "ROLLBACK_COMPLETE":
        show_failures(cf, name)
        raise SystemExit(f"{name} is in ROLLBACK_COMPLETE. Review its resources and events before manually removing the failed stack. No resources changed.")
    raise SystemExit(f"{name} is in {status}. Resolve or wait for this operation before publishing.")


def preflight():
    profile = os.getenv("AWS_PROFILE", "").strip()
    if not profile:
        raise SystemExit("Set AWS_PROFILE to a named, non-root deployment profile first.")
    if not STATE.exists():
        raise SystemExit("Use the checkout containing backend/data/aws-kitchen.json.")
    state = json.loads(STATE.read_text())
    session = boto3.Session(profile_name=profile, region_name=REGION)
    identity = session.client("sts").get_caller_identity()
    if identity["Arn"].endswith(":root") or identity["Account"] != state["account"]:
        raise SystemExit("Select a non-root deployment profile in the original AWS account.")
    bucket = state["bucket"]
    if not re.fullmatch(r"andaaz-kitchen-[a-f0-9]{20}", bucket):
        raise SystemExit("Unexpected package bucket.")
    protection = session.client("s3").get_public_access_block(Bucket=bucket, ExpectedBucketOwner=identity["Account"])
    if not all(protection["PublicAccessBlockConfiguration"].get(key) for key in BLOCK):
        raise SystemExit("Package bucket must block public access.")
    name = "andaaz-demo-" + bucket[-10:]
    cf = session.client("cloudformation")
    operation = stack_operation(cf, name)
    cf.validate_template(TemplateBody=TEMPLATE.read_text())
    print(f"Checked identity, private bucket, template and stack ({operation}). Resource permissions are not guaranteed.")
    return session, bucket, name


def deployment_key(path):
    try:
        with open(path, "x", opener=lambda p, flags: os.open(p, flags, 0o600)) as output:
            output.write(secrets.token_urlsafe(32) + "\n")
    except FileExistsError:
        pass
    if path.is_symlink() or not path.is_file() or (os.name == "posix" and path.stat().st_mode & 0o077):
        raise SystemExit("Use a private regular key file with permissions 0600.")
    value = path.read_text().strip()
    if not re.fullmatch(r"[a-zA-Z0-9_-]{24,128}", value):
        raise SystemExit("Check the existing kitchen key file. It was not overwritten.")
    return value


def main():
    parser = argparse.ArgumentParser()
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--publish", action="store_true", help="Create or update billable AWS resources")
    mode.add_argument("--check-aws", action="store_true", help="Read-only deployment checks without building or uploading")
    args = parser.parse_args()
    if args.publish or args.check_aws:
        session, bucket, name = preflight()
        if args.check_aws:
            return
    with tempfile.TemporaryDirectory() as temp:
        tmp = Path(temp)
        run("uv","run","--frozen","--python","3.12","python","-m","pytest","-q")
        run("npm","ci","--no-audit","--no-fund",cwd=ROOT / "frontend")
        bundle = package(tmp)
        frontend(tmp, "https://example.invalid")
        print("Local API and web packages built.", flush=True)
        if not args.publish:
            return
        keyfile = STATE.parent / (name + ".key")
        key = deployment_key(keyfile)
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
