#!/usr/bin/env bash
set -euo pipefail

TABLE_NAME="${TABLE_NAME:-spy-game-room}"
AWS_REGION="${AWS_DEFAULT_REGION:-eu-west-2}"

echo "Ensuring DynamoDB table '${TABLE_NAME}' exists in region '${AWS_REGION}'..."
if awslocal dynamodb describe-table --table-name "${TABLE_NAME}" --region "${AWS_REGION}" >/dev/null 2>&1; then
  echo "Table '${TABLE_NAME}' already exists."
else
  awslocal dynamodb create-table \
    --table-name "${TABLE_NAME}" \
    --attribute-definitions \
      AttributeName=PK,AttributeType=S \
      AttributeName=SK,AttributeType=S \
    --key-schema \
      AttributeName=PK,KeyType=HASH \
      AttributeName=SK,KeyType=RANGE \
    --billing-mode PAY_PER_REQUEST \
    --region "${AWS_REGION}"

  awslocal dynamodb wait table-exists \
    --table-name "${TABLE_NAME}" \
    --region "${AWS_REGION}"
fi

awslocal dynamodb update-time-to-live \
  --table-name "${TABLE_NAME}" \
  --time-to-live-specification "Enabled=true,AttributeName=ttlEpoch" \
  --region "${AWS_REGION}" >/dev/null 2>&1 || true

echo "DynamoDB table '${TABLE_NAME}' is ready."
