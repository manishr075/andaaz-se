from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
IS_LAMBDA = bool(os.getenv("AWS_LAMBDA_FUNCTION_NAME"))
DATA_DIR = Path(os.getenv("DATA_DIR", "/tmp/andaaz-se-data" if IS_LAMBDA else str(BASE_DIR / "data")))
DATA_DIR.mkdir(parents=True, exist_ok=True)


@dataclass(frozen=True)
class Settings:
    aws_region: str = os.getenv("AWS_REGION", "ap-south-1")
    s3_bucket: str = os.getenv("S3_BUCKET", "")
    dynamo_table: str = os.getenv("DYNAMODB_TABLE", "")
    localstack_endpoint: str = os.getenv("LOCALSTACK_ENDPOINT", "")
    bedrock_model_id: str = os.getenv("BEDROCK_MODEL_ID", "apac.amazon.nova-lite-v1:0")
    use_bedrock: bool = os.getenv("USE_BEDROCK", "false").lower() in ("1", "true", "yes")
    polly_voice_id: str = os.getenv("POLLY_VOICE_ID", "Kajal")
    cors_origins: str = os.getenv("CORS_ORIGINS", "http://127.0.0.1:5173,http://localhost:5173")
    access_key: str = os.getenv("ANDAAZ_ACCESS_KEY", "")

    @property
    def has_aws_credentials(self) -> bool:
        return bool(IS_LAMBDA or os.getenv("AWS_PROFILE") or
                    (os.getenv("AWS_ACCESS_KEY_ID") and os.getenv("AWS_SECRET_ACCESS_KEY")) or
                    (Path.home() / ".aws" / "credentials").exists())

    @property
    def cloud(self) -> bool:
        return not self.localstack_endpoint and bool(self.s3_bucket or self.dynamo_table or self.use_bedrock)


settings = Settings()
if IS_LAMBDA and not (settings.access_key and settings.s3_bucket and settings.dynamo_table):
    raise RuntimeError("Lambda requires ANDAAZ_ACCESS_KEY, S3_BUCKET and DYNAMODB_TABLE.")
