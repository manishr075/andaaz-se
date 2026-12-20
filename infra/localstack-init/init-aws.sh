#!/usr/bin/env bash
set -euo pipefail
awslocal s3 mb s3://andaaz-se-local-media || true
awslocal dynamodb create-table \
  --table-name AndaazSeSessions \
  --attribute-definitions AttributeName=id,AttributeType=S \
  --key-schema AttributeName=id,KeyType=HASH \
  --billing-mode PAY_PER_REQUEST || true
echo "LocalStack S3 bucket & DynamoDB table ready."

