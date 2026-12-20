# Optional service setup

The default launcher uses local files and Strands tools. This folder is an optional deployment path. AWS services can incur charges. This template was checked locally and has not been deployed to an AWS account.

## Private AWS deployment

1. Use a separate AWS development account or profile with permissions to deploy the stack. Check current service availability, account credits and billing alerts before proceeding. Use the AWS CLI and SAM CLI on a machine with Python 3.12.
2. Prepare the intended HTTPS frontend origin, for example a dedicated Amplify branch address, with no trailing slash. The root `amplify.yml` builds the `frontend` app. If using Amplify, configure the monorepo app root as `frontend`.
3. Generate a dedicated access key for this single household, for example with `python3 -c "import secrets; print(secrets.token_urlsafe(32))"`. Keep it private. Never use a personal password. This shared key is unsuitable for unrelated users.
4. From the `infra` directory run the following. The first command stages only the API Python files and dependency list. This excludes local media and personal settings.

   ```bash
   python3 prepare.py
   sam validate
   sam build
   sam deploy --guided
   ```

5. Select a stack name and region. Enter the exact HTTPS origin for AllowedOrigins and the dedicated key for KitchenKey. Keep UseBedrock false unless you want the optional review question and have model access. Review the proposed permissions and resources. Avoid saving secrets to configuration or Git.
6. Set `VITE_API_URL` to the ApiEndpoint output, without a trailing slash, in the frontend hosting environment. Rebuild the frontend. Never put the shared key in a VITE variable. Enter it only in the kitchen unlock form.
7. Test with a short non-sensitive file. Confirm the locked API rejects requests without a key, the browser can upload to S3, transcription completes, a second browser can reopen the saved recipe, and deletion works. Check for unexpected costs before using family recordings.

S3 holds raw uploads and transcription output for seven days under the supplied lifecycle rule. Signed playback links are regenerated when recipes open. If playback expires, reopen the recipe. DynamoDB keeps the instructions, notes and saved thumbnails until deleted. Deleting a recipe removes its unshared recording, but a transcription job or output may remain until separately deleted or expired. The app reports oversized recipe records instead of switching to temporary Lambda storage.

The interface reports configured services. It does not test account permissions, region availability or billing eligibility. Before exposing the app to the public, add separate user identities, per-recipe access controls, rate limits and an appropriate retention policy.

## Optional local emulator

Run `docker compose -f infra/docker-compose.yml up -d` from the project root if you have a working LocalStack installation. Check the initialization logs. To try the DynamoDB emulator alone, set LOCALSTACK_ENDPOINT and DYNAMODB_TABLE as shown in `backend/.env.example`, leaving S3_BUCKET blank. Restart the app. The emulator setup was not run in this audit. Remove those settings to return to the local JSON library.
