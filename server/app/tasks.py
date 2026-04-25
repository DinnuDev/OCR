"""
Background task for running OCR processing outside the request/response cycle.
"""
from pathlib import Path

from .ocr import run_ocr
from .storage import load_documents, save_documents, result_path


def run_ocr_background(file_id: str, file_path: Path) -> None:
    """
    Run OCR on *file_path* and update the document's status in the metadata
    store.  Designed to be called from a daemon thread or FastAPI BackgroundTask
    so the HTTP response is not blocked.
    """
    try:
        text = run_ocr(str(file_path))
        out = result_path(file_id)
        out.write_text(text, encoding="utf-8")
        updates = {"status": "completed", "ocr_result_path": str(out)}
        failed = False
    except Exception as exc:
        print(f"OCR failed for {file_id}: {exc}")
        updates = {"status": "failed", "error": str(exc)}
        failed = True

    # Reload before writing to avoid clobbering concurrent metadata changes
    documents = load_documents()
    if file_id not in documents:
        return

    documents[file_id].update(updates)
    if not failed:
        documents[file_id].pop("error", None)

    save_documents(documents)
