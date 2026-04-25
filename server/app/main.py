"""
FastAPI Server for OCR Document Processing
"""
import os
import uuid
import shutil
import json
from datetime import datetime
from pathlib import Path
from typing import Optional

import threading

from fastapi import FastAPI, UploadFile, File, HTTPException, Query, Body, BackgroundTasks
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles

from .ocr import run_ocr, ocr_region, check_tesseract_installed, get_supported_languages

# Initialize FastAPI app
app = FastAPI(
    title="OCR Document API",
    description="API for document upload and OCR processing using Tesseract",
    version="1.0.0"
)

# CORS configuration for frontend
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],  # In production, specify exact origins
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Directory configuration
BASE_DIR = Path(__file__).parent.parent
UPLOAD_DIR = BASE_DIR / "uploads"
RESULT_DIR = BASE_DIR / "results"
METADATA_FILE = BASE_DIR / "documents.json"

# Supported file types
SUPPORTED_EXTENSIONS = {
    '.pdf': 'application/pdf',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.tiff': 'image/tiff',
    '.tif': 'image/tiff',
    '.gif': 'image/gif',
    '.bmp': 'image/bmp',
    '.webp': 'image/webp',
    '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
}

# Create directories
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
RESULT_DIR.mkdir(parents=True, exist_ok=True)


def load_documents():
    """Load document metadata from JSON file"""
    if METADATA_FILE.exists():
        with open(METADATA_FILE, 'r') as f:
            return json.load(f)
    return {}


def save_documents(documents):
    """Save document metadata to JSON file"""
    with open(METADATA_FILE, 'w') as f:
        json.dump(documents, f, indent=2)


def get_file_extension(filename: str) -> str:
    """Get file extension from filename"""
    return Path(filename).suffix.lower()


def format_file_size(size_bytes: int) -> str:
    """Format file size to human readable string"""
    if size_bytes < 1024:
        return f"{size_bytes} B"
    elif size_bytes < 1024 * 1024:
        return f"{size_bytes / 1024:.1f} KB"
    else:
        return f"{size_bytes / (1024 * 1024):.1f} MB"


@app.on_event("startup")
async def startup_event():
    """Check Tesseract installation on startup and recover stuck documents."""
    if check_tesseract_installed():
        print("✓ Tesseract OCR is installed and ready")
        langs = get_supported_languages()
        print(f"✓ Available languages: {', '.join(langs)}")
    else:
        print("⚠ WARNING: Tesseract OCR is not installed!")
        print("  Please install from: https://github.com/UB-Mannheim/tesseract/wiki")

    # Re-queue any documents left in 'processing' from a previous crashed/reloaded run
    documents = load_documents()
    stuck = [doc for doc in documents.values() if doc.get("status") == "processing"]
    if stuck:
        print(f"↻ Recovering {len(stuck)} stuck document(s)...")
        for doc in stuck:
            file_path = Path(doc["file_path"])
            if file_path.exists():
                t = threading.Thread(
                    target=_run_ocr_background,
                    args=(doc["id"], file_path, file_path.suffix),
                    daemon=True,
                )
                t.start()
                print(f"  → Re-queued {doc['name']} ({doc['id']})")
            else:
                doc["status"] = "failed"
                doc["error"] = "File missing after server restart"
                documents[doc["id"]] = doc
        save_documents(documents)


@app.get("/")
async def root():
    """Health check endpoint"""
    return {
        "status": "running",
        "tesseract_installed": check_tesseract_installed(),
        "supported_formats": list(SUPPORTED_EXTENSIONS.keys())
    }


@app.get("/health")
async def health_check():
    """Detailed health check"""
    return {
        "status": "healthy",
        "tesseract": {
            "installed": check_tesseract_installed(),
            "languages": get_supported_languages() if check_tesseract_installed() else []
        },
        "directories": {
            "uploads": UPLOAD_DIR.exists(),
            "results": RESULT_DIR.exists()
        }
    }


def _run_ocr_background(file_id: str, file_path: Path, ext: str):
    """Run OCR in the background and update document metadata."""
    documents = load_documents()
    doc = documents.get(file_id)
    if not doc:
        return
    try:
        ocr_text = run_ocr(str(file_path))
        result_path = RESULT_DIR / f"{file_id}.txt"
        with open(result_path, "w", encoding="utf-8") as f:
            f.write(ocr_text)
        doc["status"] = "completed"
        doc["ocr_result_path"] = str(result_path)
    except Exception as e:
        doc["status"] = "failed"
        doc["error"] = str(e)
        print(f"OCR background processing failed for {file_id}: {e}")
    documents = load_documents()  # reload in case other writes happened
    documents[file_id] = doc
    save_documents(documents)


@app.post("/upload")
async def upload_file(background_tasks: BackgroundTasks, file: UploadFile = File(...), process_ocr: bool = Query(True)):
    """
    Upload a document for OCR processing
    
    Args:
        file: The file to upload
        process_ocr: Whether to immediately process OCR (default: True)
    
    Returns:
        Document metadata including ID and OCR status
    """
    # Validate file type
    ext = get_file_extension(file.filename)
    if ext not in SUPPORTED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type: {ext}. Supported: {list(SUPPORTED_EXTENSIONS.keys())}"
        )
    
    # Generate unique ID
    file_id = str(uuid.uuid4())
    
    # Save file with original extension
    file_path = UPLOAD_DIR / f"{file_id}{ext}"
    
    try:
        # Save uploaded file
        with open(file_path, "wb") as buffer:
            shutil.copyfileobj(file.file, buffer)
        
        # Get file size
        file_size = file_path.stat().st_size
        
        # Create document metadata
        doc_metadata = {
            "id": file_id,
            "name": file.filename,
            "type": ext.lstrip('.'),
            "mime_type": SUPPORTED_EXTENSIONS.get(ext, 'application/octet-stream'),
            "size": format_file_size(file_size),
            "size_bytes": file_size,
            "status": "pending",
            "uploaded_at": datetime.utcnow().isoformat() + "Z",
            "file_path": str(file_path),
        }
        
        # Kick off OCR in the background so the upload returns immediately
        if process_ocr:
            doc_metadata["status"] = "processing"
            background_tasks.add_task(_run_ocr_background, file_id, file_path, ext)

        # Save metadata
        documents = load_documents()
        documents[file_id] = doc_metadata
        save_documents(documents)
        
        return {
            "id": file_id,
            "name": file.filename,
            "status": doc_metadata["status"],
            "size": doc_metadata["size"],
            "url": f"/file/{file_id}",
            "message": "File uploaded successfully"
        }
        
    except Exception as e:
        # Clean up on error
        if file_path.exists():
            file_path.unlink()
        raise HTTPException(status_code=500, detail=f"Upload failed: {str(e)}")


@app.get("/documents")
async def list_documents():
    """Get list of all uploaded documents"""
    documents = load_documents()
    return {
        "documents": list(documents.values()),
        "total": len(documents)
    }


@app.get("/document/{doc_id}")
async def get_document(doc_id: str):
    """Get document metadata by ID"""
    documents = load_documents()
    if doc_id not in documents:
        raise HTTPException(status_code=404, detail="Document not found")
    return documents[doc_id]


@app.get("/file/{doc_id}")
async def get_file(doc_id: str):
    """
    Serve the uploaded file
    """
    documents = load_documents()
    
    if doc_id not in documents:
        # Try to find file by ID pattern
        for file_path in UPLOAD_DIR.glob(f"{doc_id}.*"):
            if file_path.exists():
                return FileResponse(
                    file_path,
                    filename=file_path.name,
                    media_type=SUPPORTED_EXTENSIONS.get(file_path.suffix, 'application/octet-stream')
                )
        raise HTTPException(status_code=404, detail="File not found")
    
    doc = documents[doc_id]
    file_path = Path(doc.get("file_path", ""))
    
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="File not found on disk")
    
    return FileResponse(
        file_path,
        filename=doc["name"],
        media_type=doc.get("mime_type", 'application/octet-stream')
    )


@app.get("/ocr/{doc_id}")
async def get_ocr_result(doc_id: str):
    """
    Get OCR text result for a document
    """
    # Try to read from result file
    result_path = RESULT_DIR / f"{doc_id}.txt"
    
    if result_path.exists():
        with open(result_path, "r", encoding="utf-8") as f:
            text = f.read()
        return {"text": text, "status": "completed"}
    
    # Check document status
    documents = load_documents()
    if doc_id in documents:
        doc = documents[doc_id]
        if doc["status"] == "failed":
            return {"text": "", "status": "failed", "error": doc.get("error", "OCR processing failed")}
        elif doc["status"] == "pending":
            return {"text": "", "status": "pending", "message": "OCR not yet processed"}
        elif doc["status"] == "processing":
            return {"text": "", "status": "processing", "message": "OCR in progress"}
    
    raise HTTPException(status_code=404, detail="OCR result not found")


@app.post("/ocr/{doc_id}/reprocess")
async def reprocess_ocr(doc_id: str, lang: str = Query("eng")):
    """
    Reprocess OCR for a document
    """
    documents = load_documents()
    
    if doc_id not in documents:
        raise HTTPException(status_code=404, detail="Document not found")
    
    doc = documents[doc_id]
    file_path = Path(doc.get("file_path", ""))
    
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="Original file not found")
    
    try:
        # Process OCR
        ocr_text = run_ocr(str(file_path), lang=lang)
        
        # Save result
        result_path = RESULT_DIR / f"{doc_id}.txt"
        with open(result_path, "w", encoding="utf-8") as f:
            f.write(ocr_text)
        
        # Update metadata
        doc["status"] = "completed"
        doc["ocr_result_path"] = str(result_path)
        doc.pop("error", None)
        save_documents(documents)
        
        return {"text": ocr_text, "status": "completed"}
        
    except Exception as e:
        doc["status"] = "failed"
        doc["error"] = str(e)
        save_documents(documents)
        raise HTTPException(status_code=500, detail=f"OCR processing failed: {str(e)}")


@app.delete("/document/{doc_id}")
async def delete_document(doc_id: str):
    """Delete a document and its OCR result"""
    documents = load_documents()
    
    if doc_id not in documents:
        raise HTTPException(status_code=404, detail="Document not found")
    
    doc = documents[doc_id]
    
    # Delete files
    file_path = Path(doc.get("file_path", ""))
    if file_path.exists():
        file_path.unlink()
    
    result_path = RESULT_DIR / f"{doc_id}.txt"
    if result_path.exists():
        result_path.unlink()
    
    # Remove from metadata
    del documents[doc_id]
    save_documents(documents)
    
    return {"message": "Document deleted successfully"}


@app.post("/extract/{doc_id}")
async def extract_data(doc_id: str, extraction_data: dict = Body(...)):
    """
    Extract OCR text from specific coordinates in a document
    
    Request body should contain:
    {
        "sections": [
            {
                "name": "section_name",
                "coordinates": {"x": 0, "y": 0, "width": 100, "height": 50},
                "page": 1,
                "children": [
                    {
                        "name": "field_name",
                        "type": "text",
                        "coordinates": {"x": 0, "y": 0, "width": 100, "height": 20},
                        "page": 1
                    }
                ]
            }
        ],
        "lang": "eng" (optional)
    }
    """
    documents = load_documents()
    
    if doc_id not in documents:
        raise HTTPException(status_code=404, detail="Document not found")
    
    doc = documents[doc_id]
    file_path = UPLOAD_DIR / doc["filename"]
    
    if not file_path.exists():
        raise HTTPException(status_code=404, detail="File not found")
    
    lang = extraction_data.get("lang", "eng")
    sections = extraction_data.get("sections", [])
    
    result = {}
    
    try:
        for section in sections:
            if section.get("type") != "section":
                continue
                
            section_name = section.get("name")
            if not section_name:
                continue
            
            section_data = {}
            
            if section.get("coordinates"):
                section_data["_metadata"] = {
                    "page": section.get("page", 1),
                    "coordinates": section["coordinates"],
                    "status": "extracted"
                }
            
            children = section.get("children", [])
            for child in children:
                if child.get("type") == "section":
                    continue
                
                field_name = child.get("name")
                if not field_name:
                    continue
                
                coords = child.get("coordinates")
                page = child.get("page", 1)
                
                if coords and all(k in coords for k in ["x", "y", "width", "height"]):
                    try:
                        extracted_text = ocr_region(
                            str(file_path),
                            page,
                            coords["x"],
                            coords["y"],
                            coords["width"],
                            coords["height"],
                            lang
                        )
                        
                        section_data[field_name] = {
                            "value": extracted_text.strip(),
                            "type": child.get("type", "text"),
                            "coordinates": coords,
                            "page": page,
                            "extractionMethod": "OCR"
                        }
                    except Exception as e:
                        section_data[field_name] = {
                            "value": "",
                            "type": child.get("type", "text"),
                            "coordinates": coords,
                            "page": page,
                            "error": str(e)
                        }
            
            result[section_name] = section_data
        
        return {
            "document_id": doc_id,
            "document_name": doc["name"],
            "extracted_data": result
        }
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Extraction failed: {str(e)}")


@app.get("/languages")
async def get_languages():
    """Get available OCR languages"""
    if check_tesseract_installed():
        return {"languages": get_supported_languages()}
    return {"languages": [], "error": "Tesseract not installed"}


# ── AUS Export Endpoint ───────────────────────────────────────────────────────

@app.get("/documents/{doc_id}/export")
async def export_document_for_aus(
    doc_id: str,
    x_api_key: Optional[str] = None,
):
    """
    Export a processed document's extracted fields for the AUS pipeline.

    The response payload is HMAC-SHA256 signed so the AUS can verify
    authenticity.  Set the AUS_API_KEY and HMAC_SECRET environment
    variables on this server to enable security.

    The caller (AUS) should present X-API-Key in the query-string or
    as a header; this endpoint checks AUS_API_KEY from the environment.
    """
    import hmac as _hmac
    import hashlib
    import json as _json

    # Optional API-key guard (only enforced when AUS_API_KEY is set)
    expected_key = os.getenv("AUS_API_KEY", "")
    if expected_key and x_api_key != expected_key:
        raise HTTPException(status_code=401, detail="Invalid or missing API key")

    documents = load_documents()
    if doc_id not in documents:
        raise HTTPException(status_code=404, detail="Document not found")

    doc = documents[doc_id]

    # OCR full text (if available)
    result_path = RESULT_DIR / f"{doc_id}.txt"
    ocr_preview = ""
    if result_path.exists():
        with open(result_path, "r", encoding="utf-8") as f:
            ocr_preview = f.read()[:500]

    # Extracted fields saved by the JSON Extractor (if used)
    extracted_fields = doc.get("extracted_fields", {})

    payload = {
        "document_id": doc_id,
        "timestamp": datetime.utcnow().isoformat() + "Z",
        "filename": doc.get("name", ""),
        "extracted_fields": extracted_fields,
        "ocr_text_preview": ocr_preview,
        "confidence": doc.get("ocr_confidence", 0.95),
        "document_type": doc.get("type", "unknown"),
    }

    # HMAC-SHA256 signature for integrity verification
    hmac_secret = os.getenv("HMAC_SECRET", "")
    if hmac_secret:
        payload_str = _json.dumps(payload, sort_keys=True, separators=(",", ":"))
        signature = _hmac.new(
            hmac_secret.encode("utf-8"),
            payload_str.encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()
    else:
        signature = ""

    return JSONResponse({"payload": payload, "signature": signature})


@app.post("/documents/{doc_id}/push-to-aus")
async def push_document_to_aus(doc_id: str):
    """
    Push a document's extracted data to the AUS intake endpoint.
    Requires AUS_WEBHOOK_URL and HMAC_SECRET env vars to be set.
    """
    import httpx
    import hmac as _hmac
    import hashlib
    import json as _json

    aus_url = os.getenv("AUS_WEBHOOK_URL", "")
    if not aus_url:
        raise HTTPException(status_code=400, detail="AUS_WEBHOOK_URL environment variable not set")

    # Re-use the export endpoint logic
    documents = load_documents()
    if doc_id not in documents:
        raise HTTPException(status_code=404, detail="Document not found")

    doc = documents[doc_id]
    result_path = RESULT_DIR / f"{doc_id}.txt"
    ocr_preview = ""
    if result_path.exists():
        with open(result_path, "r", encoding="utf-8") as f:
            ocr_preview = f.read()[:500]

    extracted_fields = doc.get("extracted_fields", {})
    payload = {
        "document_id": doc_id,
        "timestamp": datetime.utcnow().isoformat() + "Z",
        "filename": doc.get("name", ""),
        "extracted_fields": extracted_fields,
        "ocr_text_preview": ocr_preview,
        "confidence": doc.get("ocr_confidence", 0.95),
        "document_type": doc.get("type", "unknown"),
    }

    hmac_secret = os.getenv("HMAC_SECRET", "")
    payload_str = _json.dumps(payload, sort_keys=True, separators=(",", ":"))
    signature = ""
    if hmac_secret:
        signature = _hmac.new(
            hmac_secret.encode("utf-8"),
            payload_str.encode("utf-8"),
            hashlib.sha256,
        ).hexdigest()

    aus_api_key = os.getenv("AUS_API_KEY", "")

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                f"{aus_url.rstrip('/')}/intake/ocr",
                json={"payload": payload, "signature": signature},
                headers={"X-API-Key": aus_api_key},
            )
        return {
            "status": "pushed",
            "aus_status": resp.status_code,
            "aus_response": resp.json() if resp.headers.get("content-type","").startswith("application/json") else resp.text,
        }
    except Exception as e:
        raise HTTPException(status_code=502, detail=f"Failed to push to AUS: {str(e)}")


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000, reload=True)
