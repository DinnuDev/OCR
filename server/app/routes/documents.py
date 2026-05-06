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
from datetime import datetime
from pathlib import Path

from fastapi import APIRouter, File, HTTPException, Query, Request, UploadFile

from fastapi.responses import Response

from ..config import SUPPORTED_EXTENSIONS
from ..crypto import decrypt_bytes, encrypt_bytes
from ..database import (
    db_delete_document,
    db_enqueue_job,
    db_get_document,
    db_get_file_data,
    db_insert_document,
    db_list_documents,
)
from ..storage import format_file_size
from ..tasks import run_ocr_task
from ..rate_limiter import limiter

router = APIRouter()


@router.post("/upload")
@limiter.limit("30/minute")
async def upload_file(
    request: Request,
    file: UploadFile = File(...),
    process_ocr: bool = Query(True),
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
    ext = Path(file.filename).suffix.lower()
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

    # Store file encrypted in database
    db_insert_document(
        file_id,
        file.filename,
        ext.lstrip("."),
        SUPPORTED_EXTENSIONS[ext],
        file_size,
        format_file_size(file_size),
        status,
        datetime.utcnow().isoformat() + "Z",
        "eng",
        encrypt_bytes(raw),
    )

    # Enqueue OCR task with Celery if requested
    if process_ocr:
        job_id = db_enqueue_job(file_id, "eng")
        # Send task to Celery (returns immediately)
        run_ocr_task.delay(file_id, job_id, "eng")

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
async def list_documents(request: Request):
    """Return all uploaded documents with their metadata. Rate limited to 100/minute."""
    docs = db_list_documents()
    return {"documents": docs, "total": len(docs)}


@router.get("/document/{doc_id}")
@limiter.limit("100/minute")
async def get_document(request: Request, doc_id: str):
    """Return metadata for a single document. Rate limited to 100/minute."""
    doc = db_get_document(doc_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="Document not found")
    return doc


@router.get("/file/{doc_id}")
@limiter.limit("100/minute")
async def get_file(request: Request, doc_id: str):
    """Serve the original uploaded file (decrypted from DB storage). Rate limited to 100/minute."""
    doc = db_get_document(doc_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="Document not found")

    file_data = db_get_file_data(doc_id)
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
async def delete_document(request: Request, doc_id: str):
    """Delete a document and all its data from the database. Rate limited to 20/minute."""
    doc = db_get_document(doc_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="Document not found")
    db_delete_document(doc_id)
    return {"message": "Document deleted successfully"}

