# Run Andaaz Se with Amazon S3, Amazon Transcribe and the Strands Agents SDK

The website and FastAPI run on your laptop. S3 receives recordings and transcription results. The Strands Agents Python SDK runs three deterministic tools locally. Recipe text, frames and notes stay in a local JSON library. No Lambda, DynamoDB, Bedrock or Polly is needed in this mode.

## Account and permissions

Use a development identity in an active AWS account that you control. A Builder Center profile alone cannot create S3 buckets. Check billing and account restrictions first. Storage, requests, transcription and data transfer can incur charges. Only upload clips you have permission to process.

* For browser login with AWS CLI v2.32 or later, a non-root IAM user or role needs the AWS managed policy SignInLocalDevelopmentAccess. Identity Center users can use an SSO profile instead.
* Review [the example IAM policy](kitchen-policy.json) with your AWS administrator. It scopes operations to the cookbook bucket prefix, the account’s own S3 resources, and Mumbai transcription jobs with the app's output naming convention. It is an identity policy, not a bucket policy. If the development role already has the required access, do not add duplicate permissions.
* For an IAM user, open IAM → Users → your development user → Permissions → Add permissions → Create inline policy → JSON. Paste the example, review it and save as AndaazKitchen. Attach SignInLocalDevelopmentAccess separately under Add permissions → Attach policies directly. Ask the account administrator if you cannot manage permissions. Avoid broad administrator access. The app does not create or modify IAM identities.
* Official references: [AWS CLI login](https://docs.aws.amazon.com/cli/latest/userguide/cli-configure-sign-in.html), [Amazon Transcribe batch input](https://docs.aws.amazon.com/transcribe/latest/dg/how-input.html), [S3 pricing](https://aws.amazon.com/s3/pricing/), [Transcribe pricing](https://aws.amazon.com/transcribe/pricing/).

## From the project root

Run the following with Python, uv, Git, npm, Node.js and AWS CLI v2 installed. CLI login opens the browser. Select Mumbai (ap-south-1). For Identity Center use `aws configure sso --profile andaaz` followed by `aws sso login --profile andaaz` in place of the login line.

```bash
export AWS_PROFILE=andaaz AWS_REGION=ap-south-1 AWS_DEFAULT_REGION=ap-south-1
aws login --profile andaaz
aws sts get-caller-identity --no-cli-pager
```

Check that the account and role are the intended ones. The next block creates a dedicated private S3 bucket, records its name and account under backend/data/aws-kitchen.json, blocks public access and configures CORS for 127.0.0.1 and localhost on ports 8000, 8080 and 8088 only. Repeating setup reuses the saved bucket and restores those settings. Keep that file private and back it up. A second checkout without the file creates another bucket.

```bash
python3 start.py --setup-aws && python3 start.py --aws
```

Open the laptop link printed by the server. If port 8000 is busy it tries 8080 and 8088 automatically. Enter the temporary kitchen key printed on this startup. The key is regenerated on restart. Keep it, AWS account details and signed links out of screenshots. The first run builds the interface if missing. After a source update run `(cd frontend && npm ci && npm run build)` before restarting.

## Verify real calls

1. Choose Upload, pick a short MP4 with clear audible speech and select Hindi or English. Automatic language selection chooses between these two. Click Amazon Transcribe. Wait on the page. If processing continues past the polling window, choose Check job to reuse that job.
2. Confirm the completion line appears. Check words before saving. With untouched output, the cue picker can use word timestamps. After editing, it uses step times. If an input is incompatible, convert it to MP4 with AAC audio or use WAV for a voice note.
3. Save the recipe. Open the AWS Strands disclosure and inspect the actual phrase and alignment timings. Select a cue, pick a clear still, verify the amount with the cook and link an ingredient. Change servings under Ingredients and check the Strands result.
4. With suitable console permissions check the Mumbai Transcribe job beginning with andaaz-se- and the bucket’s uploads/ and transcripts/ objects. The app policy covers runtime calls. Listing every bucket or job in the console may require separate access.

## Later runs, privacy and cleanup

Use the same directory, profile and region. Run `python3 start.py --aws`. If credentials expired, repeat login. Stop the local server with Ctrl+C. This does not cancel AWS jobs or remove S3 objects. This dedicated bucket has no automatic expiry. The separate SAM demo template has a different retention policy. Back up backend/data and original recordings. The local-only mode keeps a separate library.

To retire this demo, preserve anything you need, allow running jobs to finish and use an authorized account to delete the demo jobs and empty and delete **only** the bucket named in backend/data/aws-kitchen.json. Check billing afterward. Keep public access blocked. If setup reported AccessDenied, read the failed operation, check the profile and policy, then rerun setup from the same checkout. Do not open the bucket publicly to fix access errors.
