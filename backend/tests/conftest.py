"""Never read, modify or delete the developer's recipe library when running tests."""
import os
import tempfile
from pathlib import Path

import pytest

_root = tempfile.TemporaryDirectory()
os.environ["DATA_DIR"] = _root.name
os.environ["AWS_EC2_METADATA_DISABLED"] = "true"
for name in ("S3_BUCKET", "DYNAMODB_TABLE", "LOCALSTACK_ENDPOINT", "AWS_LAMBDA_FUNCTION_NAME",
             "USE_BEDROCK", "ANDAAZ_ACCESS_KEY", "AWS_ACCESS_KEY_ID", "AWS_SECRET_ACCESS_KEY", "AWS_PROFILE"):
    os.environ.pop(name, None)


@pytest.fixture(autouse=True)
def clean_store():
    (Path(_root.name) / "sessions.json").unlink(missing_ok=True)
