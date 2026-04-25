"""
FastAPI application entry point.

All route logic lives in the routes/ package.  This file is intentionally
kept thin: create the app, attach middleware, register routers, and handle
the startup lifecycle event.
"""
import threading
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import SUPPORTED_EXTENSIONS, UPLOAD_DIR, RESULT_DIR
from .ocr import check_tesseract_installed, get_supported_languages
from .storage import load_documents, save_documents
from .tasks import run_ocr_background
from .routes import documents, ocr, aus, postprocess

app = FastAPI(
    title="OCR Document API",
    description="API for document upload and OCR processing using Tesseract",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(documents.router)
app.include_router(ocr.router)
app.include_router(aus.router)
app.include_router(postprocess.router)


@app.on_event("startup")
async def startup_event():
    """Log Tesseract status and re-queue any documents stuck in 'processing'."""
    if check_tesseract_installed():
        langs = get_supported_languages()
        print(f"[OK] Tesseract ready - languages: {', '.join(langs)}")
    else:
        print("[WARN] Tesseract not installed. See: https://github.com/UB-Mannheim/tesseract/wiki")

    documents_data = load_documents()
    stuck = [d for d in documents_data.values() if d.get("status") == "processing"]
    if not stuck:
        return

    print(f"[INFO] Recovering {len(stuck)} stuck document(s)...")
    for doc in stuck:
        fp = Path(doc["file_path"])
        if fp.exists():
            threading.Thread(
                target=run_ocr_background, args=(doc["id"], fp), daemon=True
            ).start()
            print(f"  -> Re-queued {doc['name']} ({doc['id']})")
        else:
            doc["status"] = "failed"
            doc["error"] = "File missing after server restart"
            documents_data[doc["id"]] = doc

    save_documents(documents_data)


@app.get("/")
async def root():
    """Basic liveness check."""
    return {
        "status": "running",
        "tesseract_installed": check_tesseract_installed(),
        "supported_formats": list(SUPPORTED_EXTENSIONS),
    }


@app.get("/health")
async def health_check():
    """Detailed health check including Tesseract and directory status."""
    tesseract_ok = check_tesseract_installed()
    return {
        "status": "healthy",
        "tesseract": {
            "installed": tesseract_ok,
            "languages": get_supported_languages() if tesseract_ok else [],
        },
        "directories": {
            "uploads": UPLOAD_DIR.exists(),
            "results": RESULT_DIR.exists(),
        },
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000, reload=True)
