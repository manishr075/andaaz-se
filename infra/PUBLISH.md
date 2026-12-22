# Andaaz Se demo launch

Use the existing checkout containing backend/data/aws-kitchen.json. Keep backend/data private. The local launcher reuses the dedicated bucket and tries 8000, 8080 and 8088 in order after setup updates its localhost CORS rules.

## Local AWS test

Use a clean, non-root named AWS CLI profile in the original account. Revoke previously exposed credentials before continuing. For browser sign-in use AWS CLI 2.32+ with SignInLocalDevelopmentAccess and the kitchen permissions in AWS-KITCHEN.md.

```bash
export AWS_PROFILE=andaaz-clean AWS_REGION=ap-south-1 AWS_DEFAULT_REGION=ap-south-1
aws login --profile andaaz-clean
aws sts get-caller-identity --no-cli-pager
```

Check the account privately. Then run from the repo root.

```bash
(cd frontend && npm ci --no-audit --no-fund && npm run build) &&
python3 start.py --setup-aws &&
python3 start.py --aws
```

Open the printed Laptop address, unlock privately, and use the checklist below. Stop with Ctrl+C. The local server is optional for the hosted demo.

## Hosted demo

Check AWS costs, budgets and permissions first. Use a temporary deployment role in the same account. The kitchen policy alone cannot deploy. The deployer needs CloudFormation stack management and template validation, access to read bucket protection and upload Lambda archives under deployments/ in the original bucket, provisioning rights for the resources in demo.yaml including creating and passing a Lambda execution role, and Amplify manual deployment and job access. An account administrator can run the publish command using a suitable role. Do not add blanket administrator rights to the application user.

From the repository root, this builds and tests without deploying.

```bash
(cd backend && uv run --frozen --python 3.12 --with awscrt==0.38.0 python publish.py)
```

### Check a deployment before rebuilding

Select an authorized, non-root profile in the same account. Set `AWS_PROFILE` to its name. The following command makes read-only AWS calls. It skips tests, packaging, key generation and uploads.

```bash
(cd backend && uv run --frozen --python 3.12 --with awscrt==0.38.0 python publish.py --check-aws)
```

This checks identity, bucket public access protection, the current stack state and template validation. It cannot predict every IAM permission needed by individual resources. If a stack rolls back, look for the logical resource and denied action in the terminal. For example, a denied `amplify:CreateApp` concerns the website, while `dynamodb:DescribeTable` concerns the recipe table. Have the account administrator review those permissions on the deployment identity. Never use a root session or widen the runtime role to fix deployment access.

A failed creation in `ROLLBACK_COMPLETE` blocks a retry. Inspect events and retained resources first. The publisher never deletes a stack. If the account owner chooses to remove the failed stack, wait for deletion to finish and repeat the read-only check. The kitchen bucket is separate.

### Publish

To deploy, select the authorized deployment profile and append --publish. This creates or updates a billable Mumbai stack named andaaz-demo- plus the last ten characters of the original bucket. It creates an Amplify website and branch, HTTP API, Lambda and execution role, new private media bucket and DynamoDB table. It does not migrate existing recipes. Uploaded media and transcript files in the **new** bucket expire after seven days. Notes and frames in DynamoDB remain. Every publish uploads a fresh Lambda package to the original bucket.

```bash
(cd backend && uv run --frozen --python 3.12 --with awscrt==0.38.0 python publish.py --publish)
```

After deployment the script tests the home page, API authentication, CORS and service flags. It prints the site address, API endpoint and path to a private key file. Use the value of that file to unlock. Never post the key, put it in the frontend or record it. Everyone with this key can read, edit and delete the entire demo collection. Use only non-sensitive examples. The public site initially shows an unlock screen. Keep the video self-contained.

If an operation fails, inspect CloudFormation events and Amplify jobs in Mumbai before retrying. A rollback can leave resources. A stack in ROLLBACK_COMPLETE must be inspected and removed before a fresh create. The hosted site does not depend on your laptop after publishing.

## Live acceptance test

1. Use a short MP4 recording with permission. Select Upload, choose a language and click Amazon Transcribe. Confirm S3 upload and completed transcript. Review the words.
2. Save the dish, expand AWS Strands and inspect the timings. Compare phrase timestamps to the actual clip, pin the clearest still and enter the cook's answer. Link an ingredient.
3. Double the serving count in Ingredients, check that a measured quantity doubles and that unknown amounts stay unconfirmed. Open the recipe card, refresh and check the saved still and answer.
4. Open How it works, close it, then navigate Home, Recipes and Upload. Test the published URL in a private browser window.

## After judging

Stop using the demo before cleanup. Back up any material you need. With an authorized AWS identity, check the stack outputs. Empty only the demo media bucket, then delete the demo stack in CloudFormation and verify its resources are gone. Check for remaining Lambda logs, Transcribe jobs, and deployment archives in the original bucket. The original kitchen bucket is separate and persists. Inspect Billing, revoke temporary access and retain only the backups you need.
