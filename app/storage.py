"""Private photo storage: local folder for development, any S3-compatible
service (Supabase Storage, R2, ...) in production. Photos are never public:
the API checks the owner, then streams the photo itself, so the browser never
sees the storage address or keys."""
import logging
from pathlib import Path

from fastapi import HTTPException
from fastapi.responses import FileResponse, Response

from app.config import settings


def media_type(key: str) -> str:
    return "image/webp" if key.endswith(".cut.webp") else "image/jpeg"


class LocalStorage:
    root = Path("data/images")

    def path(self, key: str) -> Path:
        # older rows were saved as "data/images/<name>"
        return Path(key) if key.startswith("data/") else self.root / key

    def put(self, key: str, data: bytes) -> None:
        target = self.path(key)
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(data)

    def read(self, key: str) -> bytes:
        return self.path(key).read_bytes()

    def delete(self, key: str) -> None:
        self.path(key).unlink(missing_ok=True)

    def serve(self, key: str):
        return FileResponse(self.path(key), headers={"Cache-Control": "private"})


class S3Storage:
    def __init__(self, endpoint: str, bucket: str, key_id: str, secret: str,
                 region: str = "auto"):
        import boto3
        from botocore.config import Config

        self.bucket = bucket
        self.client = boto3.client(
            "s3", endpoint_url=endpoint or None, region_name=region,
            aws_access_key_id=key_id, aws_secret_access_key=secret,
            config=Config(
                signature_version="s3v4", s3={"addressing_style": "path"},
                # some S3-compatible hosts reject newer boto3's extra checksums
                request_checksum_calculation="when_required",
                response_checksum_validation="when_required",
                connect_timeout=5, read_timeout=20,
                retries={"max_attempts": 3}, max_pool_connections=30))

    def put(self, key: str, data: bytes) -> None:
        self.client.put_object(Bucket=self.bucket, Key=key, Body=data,
                               ContentType=media_type(key))

    def read(self, key: str) -> bytes:
        return self.client.get_object(Bucket=self.bucket, Key=key)["Body"].read()

    def delete(self, key: str) -> None:
        self.client.delete_object(Bucket=self.bucket, Key=key)

    def serve(self, key: str):
        from botocore.exceptions import BotoCoreError, ClientError

        try:
            body = self.client.get_object(Bucket=self.bucket, Key=key)["Body"].read()
        except ClientError as e:
            logging.getLogger("uvicorn.error").warning("Storage read failed for %s: %s", key, e)
            raise HTTPException(404, "Image not found")
        except BotoCoreError as e:
            logging.getLogger("uvicorn.error").warning("Storage unreachable for %s: %s", key, e)
            raise HTTPException(502, "Storage unavailable")
        return Response(body, media_type=media_type(key),
                        headers={"Cache-Control": "private, max-age=3600"})


def make_storage():
    if settings.storage_backend == "s3":
        return S3Storage(settings.s3_endpoint, settings.s3_bucket,
                         settings.s3_access_key_id, settings.s3_secret_access_key,
                         settings.s3_region)
    return LocalStorage()


store = make_storage()