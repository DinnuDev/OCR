"""
Document management routes — upload, list, retrieve, serve file, delete.
"""
import uuid
import shutil
from datetime import datetime
from pathlib import Path

from fastapi import APIRouter, BackgroundTasks, File, HTTPException, Query, UploadFile
from fastapi.responses import FileResponse

from ..config import SUPPORTED_EXTENSIONS, UPLOAD_DIR
from ..storage import format_file_size, get_doc_or_404, load_documents, result_path, save_documents
from ..tasks import run_ocr_background

router = APIRouter()


@router.post("/upload")
async def upload_file(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    process_ocr: bool = Query(True),
):
    """Upload a document and optionally kick off OCR processing immediately."""
    ext = Path(file.filename).suffix.lower()
    if ext not in SUPPORTED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{ext}'. Supported: {list(SUPPORTED_EXTENSIONS)}",
        )

    file_id = str(uuid.uuid4())
    file_path = UPLOAD_DIR / f"{file_id}{ext}"

    try:
        with open(file_path, "wb") as buf:
            shutil.copyfileobj(file.file, buf)
    except Exception as exc:
        if file_path.exists():
            file_path.unlink()
        raise HTTPException(status_code=500, detail=f"Upload failed: {exc}")

    file_size = file_path.stat().st_size
    status = "processing" if process_ocr else "pending"

    metadata = {
        "id": file_id,
        "name": file.filename,
        "type": ext.lstrip("."),
        "mime_type": SUPPORTED_EXTENSIONS[ext],
        "size": format_file_size(file_size),
        "size_bytes": file_size,
        "status": status,
        "uploaded_at": datetime.utcnow().isoformat() + "Z",
        "file_path": str(file_path),
    }

    if process_ocr:
        background_tasks.add_task(run_ocr_background, file_id, file_path)

    documents = load_documents()
    documents[file_id] = metadata
    save_documents(documents)

    return {
        "id": file_id,
        "name": file.filename,
        "status": status,
        "size": metadata["size"],
        "url": f"/file/{file_id}",
        "message": "File uploaded successfully",
    }


@router.get("/documents")
async def list_documents():
    """Return a list of all uploaded documents with their metadata."""
    documents = load_documents()
    return {"documents": list(documents.values()), "total": len(documents)}


@router.get("/document/{doc_id}")
async def get_document(doc_id: str):
    """Return metadata for a single document."""
    return get_doc_or_404(load_documents(), doc_id)


@router.get("/file/{doc_id}")
async def get_file(doc_id: str):
    """Serve the original uploaded file."""
    documents = load_documents()

    if doc_id not in documents:
        # Fallback: scan uploads directory for a matching file
        matches = list(UPLOAD_DIR.glob(f"{doc_id}.*"))
        if matches:
            fp = matches[0]
            return FileResponse(
                fp,
                filename=fp.name,
                media_type=SUPPORTED_EXTENSIONS.get(fp.suffix, "application/octet-stream"),
            )
        raise HTTPException(status_code=404, detail="File not found")

    doc = documents[doc_id]
    file_path = Path(doc.get("file_path", ""))
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="File not found on disk")

    return FileResponse(
        file_path,
        filename=doc["name"],
        media_type=doc.get("mime_type", "application/octet-stream"),
    )


@router.delete("/document/{doc_id}")
async def delete_document(doc_id: str):
    """Delete a document, its uploaded file, and its OCR result."""
    documents = load_documents()
    doc = get_doc_or_404(documents, doc_id)

    for path in (Path(doc.get("file_path", "")), result_path(doc_id)):
        if path.exists():
            path.unlink()

    del documents[doc_id]
    save_documents(documents)

    return {"message": "Document deleted successfully"}
