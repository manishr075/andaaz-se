from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
# AWS Lambda mounts /var/task read-only; only /tmp is writable at runtime.
_DEFAULT_DATA_DIR = Path("/tmp/andaaz-se-data") if os.getenv("AWS_LAMBDA_FUNCTION_NAME") else BASE_DIR / "data"
DATA_DIR = Path(os.getenv("DATA_DIR", str(_DEFAULT_DATA_DIR)))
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
    transcribe_language: str = os.getenv("TRANSCRIBE_LANGUAGE", "hi-IN")
    cors_origins: str = os.getenv("CORS_ORIGINS", "*")

    @property
    def has_aws_credentials(self) -> bool:
        if os.getenv("AWS_ACCESS_KEY_ID") and os.getenv("AWS_SECRET_ACCESS_KEY"):
            return True
        if os.getenv("AWS_PROFILE") or os.getenv("AWS_LAMBDA_FUNCTION_NAME"):
            return True
        return Path.home().joinpath(".aws", "credentials").exists()

    @property
    def effective_mode(self) -> str:
        if self.has_aws_credentials and (self.s3_bucket or self.dynamo_table or self.use_bedrock):
            return "aws-live"
        return "local-strands"


settings = Settings()
