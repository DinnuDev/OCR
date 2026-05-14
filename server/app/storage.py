"""
Object storage abstraction — S3 / MinIO (production) with DB-blob fallback (dev).

Environment variables
─────────────────────
OBJECT_STORAGE_ENABLED   Set to "1" to activate S3 / MinIO mode.
OBJECT_STORAGE_ENDPOINT  e.g. "http://minio:9000" for MinIO or omit for AWS S3.
OBJECT_STORAGE_ACCESS_KEY
OBJECT_STORAGE_SECRET_KEY
OBJECT_STORAGE_BUCKET    Bucket name (created automatically on first use).
OBJECT_STORAGE_REGION    AWS region, default "us-east-1".

When OBJECT_STORAGE_ENABLED is not set the module falls back to the original
DB-blob behaviour so local dev works without any external services.

Public API
──────────
put_document(doc_id, data)  → storage_key (str)
get_document(storage_key)   → bytes
delete_document(storage_key)
"""
from __future__ import annotations

import io
import os
from pathlib import Path
from typing import Optional

from fastapi import HTTPException

from .config import DATA_DIR, RESULT_DIR
from .database import (
    db_delete_document,
    db_get_document,
    db_list_documents,
    db_update_document,
)

# ── Configuration ─────────────────────────────────────────────────────────────

_ENABLED: bool = os.environ.get("OBJECT_STORAGE_ENABLED", "0").strip() in {"1", "true", "yes"}
_ENDPOINT: str = os.environ.get("OBJECT_STORAGE_ENDPOINT", "").strip()
_ACCESS_KEY: str = os.environ.get("OBJECT_STORAGE_ACCESS_KEY", "").strip()
_SECRET_KEY: str = os.environ.get("OBJECT_STORAGE_SECRET_KEY", "").strip()
_BUCKET: str = os.environ.get("OBJECT_STORAGE_BUCKET", "ocr-documents").strip()
_REGION: str = os.environ.get("OBJECT_STORAGE_REGION", "us-east-1").strip()

_s3_client = None  # lazy-initialised


def _get_s3():
    """Return a boto3 S3 client, creating it on first call."""
    global _s3_client
    if _s3_client is not None:
        return _s3_client

    try:
        import boto3
        from botocore.config import Config as BotoConfig
    except ImportError:
        raise RuntimeError(
            "boto3 is required for object storage. "
            "Install it with: pip install boto3"
        )

    kwargs: dict = {
        "region_name": _REGION,
        "aws_access_key_id": _ACCESS_KEY,
        "aws_secret_access_key": _SECRET_KEY,
        "config": BotoConfig(
            signature_version="s3v4",
            retries={"max_attempts": 3, "mode": "standard"},
        ),
    }
    if _ENDPOINT:
        kwargs["endpoint_url"] = _ENDPOINT

    _s3_client = boto3.client("s3", **kwargs)
    _ensure_bucket(_s3_client)
    return _s3_client


def _ensure_bucket(client) -> None:
    """Create the bucket if it does not already exist."""
    try:
        client.head_bucket(Bucket=_BUCKET)
    except Exception:
        try:
            if _REGION == "us-east-1":
                client.create_bucket(Bucket=_BUCKET)
            else:
                client.create_bucket(
                    Bucket=_BUCKET,
                    CreateBucketConfiguration={"LocationConstraint": _REGION},
                )
        except Exception:
            pass  # May already exist or be pre-created by ops.


# ── Public API ─────────────────────────────────────────────────────────────────

def put_document(doc_id: str, data: bytes) -> str:
    """Upload encrypted document bytes.

    Returns the storage key (S3 object key or sentinel for DB mode).
    The caller should store this key in the ``documents.storage_key`` column
    and clear ``documents.file_data`` to avoid double-storing.
    """
    if not _ENABLED:
        return ""  # Caller writes to DB blob as before.

    key = f"documents/{doc_id}"
    s3 = _get_s3()
    s3.put_object(
        Bucket=_BUCKET,
        Key=key,
        Body=io.BytesIO(data),
        ContentType="application/octet-stream",
    )
    return key


def get_document(storage_key: str) -> bytes:
    """Download document bytes by storage key.

    Raises HTTPException 404 if the object is missing.
    """
    if not _ENABLED or not storage_key:
        raise ValueError("Object storage not enabled or key empty; use DB blob.")

    s3 = _get_s3()
    try:
        resp = s3.get_object(Bucket=_BUCKET, Key=storage_key)
        return resp["Body"].read()
    except s3.exceptions.NoSuchKey:
        raise HTTPException(status_code=404, detail="Document file not found in object store.")
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Object storage error: {exc}")


def delete_document_object(storage_key: str) -> None:
    """Delete the object from the bucket.  Silently ignores missing keys."""
    if not _ENABLED or not storage_key:
        return
    try:
        _get_s3().delete_object(Bucket=_BUCKET, Key=storage_key)
    except Exception:
        pass


def is_object_storage_enabled() -> bool:
    return _ENABLED


# ── Legacy helpers (unchanged public interface for existing callers) ────────────

def load_documents() -> dict:
    """Return all documents as {id: metadata_dict}."""
    return {d["id"]: d for d in db_list_documents()}

def save_documents(documents: dict) -> None:
    """Persist a full documents dict (legacy callers update status then re-save).

    Only the mutable scalar fields are written back; file blobs are untouched.
    New documents must be inserted via db_insert_document().
    """
    allowed = {"status", "error", "doc_type", "lang"}
    for doc_id, doc in documents.items():
        updates = {k: doc[k] for k in allowed if k in doc}
        if updates:
            db_update_document(doc_id, **updates)

def get_doc_or_404(documents: dict, doc_id: str) -> dict:
    """Return the document dict or raise a 404 HTTPException."""
    if doc_id in documents:
        return documents[doc_id]
    doc = db_get_document(doc_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="Document not found")
    return doc

def result_path(doc_id: str) -> Path:
    """Legacy path helper — OCR text is now stored in the DB."""
    return RESULT_DIR / f"{doc_id}.txt"

def format_file_size(size_bytes: int) -> str:
    """Convert a byte count to a human-readable size string."""
    if size_bytes < 1024:
        return f"{size_bytes} B"
    if size_bytes < 1024 ** 2:
        return f"{size_bytes / 1024:.1f} KB"
    if size_bytes < 1024 ** 3:
        return f"{size_bytes / 1024 ** 2:.1f} MB"
    return f"{size_bytes / 1024 ** 3:.1f} GB"
