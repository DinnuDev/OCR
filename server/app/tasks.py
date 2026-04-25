"""
Background task for running OCR processing outside the request/response cycle.
"""
import os
import tempfile
from typing import Optional

from .crypto import decrypt_bytes, encrypt_text
from .database import (
    db_complete_job,
    db_fail_job,
    db_get_document,
    db_get_file_data,
    db_set_document_failed,
    db_set_ocr_result,
    db_update_document,
)
from .ocr import run_ocr


def run_ocr_background(file_id: str, job_id: Optional[str] = None, lang: str = "eng") -> None:
    """
    Run OCR on the file stored in the DB and update the document's status.

    Designed to be called from a daemon thread or FastAPI BackgroundTask so
    the HTTP response is not blocked.

    If *job_id* is provided the corresponding ocr_jobs row is updated to
    'done' or 'failed' so the standalone worker does not re-process the job.
    """
    try:
        # Mark job as processing immediately so the worker won't pick it up
        if job_id:
            from .database import get_db
            with get_db() as conn:
                conn.execute(
                    "UPDATE ocr_jobs SET status='processing', started_at=datetime('now') WHERE id=?",
                    [job_id],
                )

        encrypted_data = db_get_file_data(file_id)
        if encrypted_data is None:
            raise ValueError("File data not found in database")

        doc = db_get_document(file_id)
        if doc is None:
            raise ValueError(f"Document {file_id} not found in database")

        raw_bytes = decrypt_bytes(encrypted_data)
        ext = "." + (doc.get("type") or "tmp")

        with tempfile.NamedTemporaryFile(suffix=ext, delete=False) as tmp:
            tmp.write(raw_bytes)
            tmp_path = tmp.name

        try:
            text = run_ocr(tmp_path, lang=lang)
        finally:
            try:
                os.unlink(tmp_path)
            except OSError:
                pass

        db_set_ocr_result(file_id, encrypt_text(text), "completed")
        if job_id:
            db_complete_job(job_id)

    except Exception as exc:
        print(f"[OCR] Failed for {file_id}: {exc}")
        db_set_document_failed(file_id, str(exc))
        if job_id:
            db_fail_job(job_id, str(exc))
