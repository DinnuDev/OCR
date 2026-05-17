"""
Document management routes — upload, list, retrieve, serve file, delete.

Files are stored as AES-256-GCM encrypted BLOBs inside the SQLite database
(server/data/ocr_engine.db) rather than on the filesystem.

OCR processing is handled asynchronously via Celery tasks, enabling:
  - Immediate HTTP response
  - Horizontal scaling across multiple workers
  - Automatic retries with exponential backoff
"""
import uuid
from datetime import datetime, timezone
from pathlib import Path

from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, UploadFile

from fastapi.responses import Response

from ..config import SUPPORTED_EXTENSIONS
from ..crypto import decrypt_bytes, encrypt_bytes
from ..database import (
    db_delete_document,
    db_enqueue_job,
    db_get_document,
    db_get_document_version,
    db_get_document_versions,
    db_get_file_data,
    db_insert_document,
    db_list_documents,
    db_update_document,
    get_db,
)
from ..storage import format_file_size, put_document, get_document as get_document_object, delete_document_object
from ..tasks import run_ocr_task
from ..rate_limiter import limiter
from ..tenants import require_tenant_id

router = APIRouter()


@router.post("/upload")
@limiter.limit("30/minute")
async def upload_file(
    request: Request,
    file: UploadFile = File(...),
    process_ocr: bool = Query(True),
    folder_id: Optional[str] = Query(None),
    tenant_id: str = Depends(require_tenant_id),
):
    """
    Upload a document and store it in the encrypted database.
    
    If process_ocr=True, enqueue an OCR task via Celery for asynchronous processing.
    The HTTP request completes immediately; OCR processing happens in a worker.
    
    Rate limited to 30/minute to prevent queue saturation.
    
    Args:
        file: The file to upload
        process_ocr: Whether to start OCR processing (default: True)
    
    Returns:
        JSON response with document metadata and processing status
    """
    ext = Path(file.filename or "").suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{ext}'. Supported: {list(SUPPORTED_EXTENSIONS)}",
        )

    try:
        raw = await file.read()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Upload failed: {exc}")

    file_id = str(uuid.uuid4())
    file_size = len(raw)
    status = "processing" if process_ocr else "pending"

    encrypted = encrypt_bytes(raw)

    # Store in object storage if enabled; fall back to DB blob.
    storage_key = put_document(file_id, encrypted)
    blob_for_db = None if storage_key else encrypted

    db_insert_document(
        file_id,
        file.filename or "",
        ext.lstrip("."),
        SUPPORTED_EXTENSIONS[ext],
        file_size,
        format_file_size(file_size),
        status,
        datetime.now(timezone.utc).isoformat() + "Z",
        "eng",
        blob_for_db,
        tenant_id,
    )
    if storage_key:
        db_update_document(file_id, storage_key=storage_key)

    # Assign to folder if provided
    if folder_id:
        db_update_document(file_id, folder_id=folder_id)

    # Enqueue OCR task with Celery if requested
    if process_ocr:
        # Read the configured OCR language from settings (default to "eng")
        try:
            with get_db() as _conn:
                _row = _conn.execute(
                    "SELECT ocr_language FROM llm_settings WHERE id=1"
                ).fetchone()
            ocr_lang = (_row[0] or "eng") if _row else "eng"
        except Exception:
            ocr_lang = "eng"
        job_id = db_enqueue_job(file_id, ocr_lang)
        # Send task to Celery (returns immediately)
        run_ocr_task.delay(file_id, job_id, ocr_lang)  # type: ignore[attr-defined]

    return {
        "id": file_id,
        "name": file.filename,
        "status": status,
        "size": format_file_size(file_size),
        "url": f"/file/{file_id}",
        "message": "File uploaded successfully. OCR processing starting..." if process_ocr else "File uploaded. Ready for processing.",
    }


@router.get("/documents")
@limiter.limit("100/minute")
async def list_documents(
    request: Request,
    folder_id: Optional[str] = Query(None, description="Filter by folder (use 'unclassified' for root-only docs)"),
    tenant_id: str = Depends(require_tenant_id),
):
    """Return all uploaded documents with their metadata. Rate limited to 100/minute."""
    docs = db_list_documents(tenant_id, folder_filter=folder_id)
    return {"documents": docs, "total": len(docs)}


@router.get("/document/{doc_id}")
@limiter.limit("100/minute")
async def get_document(
    request: Request,
    doc_id: str,
    tenant_id: str = Depends(require_tenant_id),
):
    """Return metadata for a single document. Rate limited to 100/minute."""
    doc = db_get_document(doc_id, tenant_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="Document not found")
    return doc


@router.get("/file/{doc_id}")
@limiter.limit("100/minute")
async def get_file(
    request: Request,
    doc_id: str,
    tenant_id: str = Depends(require_tenant_id),
):
    """Serve the original uploaded file (decrypted from DB storage). Rate limited to 100/minute."""
    doc = db_get_document(doc_id, tenant_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="Document not found")

    # Try object storage first, then DB blob.
    storage_key = doc.get("storage_key") or ""
    if storage_key:
        raw = decrypt_bytes(get_document_object(storage_key))
    else:
        file_data = db_get_file_data(doc_id, tenant_id)
        if file_data is None:
            raise HTTPException(status_code=404, detail="File data not found in database")
        raw = decrypt_bytes(file_data)

    return Response(
        content=raw,
        media_type=doc.get("mime_type") or "application/octet-stream",
        headers={"Content-Disposition": f'inline; filename="{doc["name"]}"'},
    )


@router.delete("/document/{doc_id}")
@limiter.limit("20/minute")
async def delete_document(
    request: Request,
    doc_id: str,
    tenant_id: str = Depends(require_tenant_id),
):
    """Delete a document and all its data from the database. Rate limited to 20/minute."""
    doc = db_get_document(doc_id, tenant_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="Document not found")
    # Remove from object store if stored there.
    delete_document_object(doc.get("storage_key") or "")
    db_delete_document(doc_id, tenant_id)
    return {"message": "Document deleted successfully"}


@router.get("/documents/{doc_id}/versions")
@limiter.limit("100/minute")
async def list_document_versions(
    request: Request,
    doc_id: str,
    tenant_id: str = Depends(require_tenant_id),
):
    """Return the full version history for a document (OCR run list, newest first)."""
    doc = db_get_document(doc_id, tenant_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="Document not found")
    versions = db_get_document_versions(doc_id, tenant_id)
    return {"document_id": doc_id, "versions": versions, "total": len(versions)}


@router.get("/documents/{doc_id}/versions/{version_num}")
@limiter.limit("100/minute")
async def get_document_version(
    request: Request,
    doc_id: str,
    version_num: int,
    tenant_id: str = Depends(require_tenant_id),
):
    """Return one historical OCR version including the decrypted text."""
    doc = db_get_document(doc_id, tenant_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="Document not found")
    version = db_get_document_version(doc_id, version_num, tenant_id)
    if version is None:
        raise HTTPException(status_code=404, detail=f"Version {version_num} not found")
    return version

