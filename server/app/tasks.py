"""
Background task for running OCR processing as a distributed Celery task.

This module contains Celery tasks that process OCR jobs asynchronously,
enabling horizontal scaling and resilience:
  - Automatic retries on failure (up to 3 attempts)
  - Task visibility and monitoring via Flower
  - Distributed execution across worker processes
  - No blocking of HTTP requests
"""
import os
import tempfile
import time as _time
from typing import Optional

try:
    from .celery_app import app as celery_app
    _CELERY_AVAILABLE = True
except Exception as exc:
    celery_app = None  # type: ignore[assignment]
    _CELERY_AVAILABLE = False
    print(f"[WARN] Celery unavailable, falling back to synchronous OCR tasks: {exc}")
from .crypto import decrypt_bytes, encrypt_text
from .database import (
    db_complete_job,
    db_fail_job,
    db_get_document,
    db_get_file_data,
    db_set_document_failed,
    db_set_ocr_result,
)
from .ocr import run_ocr
from .metrics import ocr_job_duration_seconds


def _celery_run_ocr_task(self, file_id: str, job_id: Optional[str] = None, lang: str = "eng") -> dict:
    is_celery_task = _CELERY_AVAILABLE and self is not None
    """
    Celery task to run OCR on a file stored in the database and update the document's status.

    This task is executed asynchronously by a Celery worker, allowing:
      - HTTP request to complete immediately
      - Multiple OCR jobs to run in parallel across worker processes
      - Automatic retry on failure (exponential backoff)
      - Progress tracking and result persistence

    Args:
        file_id: UUID of the file to process
        job_id: Optional UUID of the ocr_jobs record to update with status
        lang: Tesseract language code (default: "eng")

    Returns:
        Dictionary with task result: { "file_id": str, "text_length": int, "status": str }

    Raises:
        Exception: On file retrieval, OCR execution, or database errors
                   (will trigger automatic retry)
    """
    try:
        # Update job status to 'processing' if job_id is provided
        if job_id:
            from .database import get_db, _now as _db_now
            with get_db() as conn:
                conn.execute(
                    "UPDATE ocr_jobs SET status='processing', started_at=? WHERE id=?",
                    [_db_now(), job_id],
                )

        # Retrieve encrypted file data from database
        encrypted_data = db_get_file_data(file_id)
        if encrypted_data is None:
            raise ValueError("File data not found in database")

        # Retrieve document metadata
        doc = db_get_document(file_id)
        if doc is None:
            raise ValueError(f"Document {file_id} not found in database")

        # Decrypt file data
        raw_bytes = decrypt_bytes(encrypted_data)
        ext = "." + (doc.get("type") or "tmp")

        # Write to temporary file for Tesseract
        with tempfile.NamedTemporaryFile(suffix=ext, delete=False) as tmp:
            tmp.write(raw_bytes)
            tmp_path = tmp.name

        _t0 = _time.perf_counter()
        try:
            # Run OCR via Tesseract
            text = run_ocr(tmp_path, lang=lang)
        finally:
            # Clean up temporary file
            try:
                os.unlink(tmp_path)
            except OSError:
                pass

        _duration = _time.perf_counter() - _t0
        ocr_job_duration_seconds.labels(status="completed").observe(_duration)

        # Store encrypted OCR result in database
        db_set_ocr_result(file_id, encrypt_text(text), "completed")
        
        # Mark job as complete if job_id is provided
        if job_id:
            db_complete_job(job_id)

        return {
            "file_id": file_id,
            "text_length": len(text),
            "status": "completed",
        }

    except Exception as exc:
        # Record failure duration if timing started (best-effort)
        try:
            _dur = _time.perf_counter() - _t0  # type: ignore[name-defined]
            ocr_job_duration_seconds.labels(status="failed").observe(_dur)
        except Exception:
            pass

        # Update job status to 'failed' if job_id is provided
        if job_id:
            try:
                db_fail_job(job_id, str(exc))
            except Exception as db_exc:
                print(f"[OCR] Failed to update job {job_id} status: {db_exc}")

        # Update document status to 'failed'
        try:
            db_set_document_failed(file_id, str(exc))
        except Exception as db_exc:
            print(f"[OCR] Failed to update document {file_id} status: {db_exc}")

        # Log the error
        print(f"[OCR] Failed for {file_id}: {exc}")

        # Retry only in Celery mode.
        if is_celery_task:
            try:
                raise self.retry(exc=exc, countdown=60)
            except self.MaxRetriesExceededError:
                print(f"[OCR] Task {self.request.id} failed after {self.max_retries} retries")
                raise
        raise


if _CELERY_AVAILABLE:
    run_ocr_task = celery_app.task(bind=True, max_retries=3, queue="ocr")(_celery_run_ocr_task)
else:
    def run_ocr_task(file_id: str, job_id: Optional[str] = None, lang: str = "eng") -> dict:
        return _celery_run_ocr_task(None, file_id, job_id, lang)

    def _run_ocr_task_delay(file_id: str, job_id: Optional[str] = None, lang: str = "eng") -> dict:
        # Synchronous fallback used when Celery is not installed.
        # Do not crash callers (startup/upload) if one OCR task fails.
        try:
            return run_ocr_task(file_id, job_id, lang)
        except Exception as exc:
            print(f"[WARN] OCR task failed in sync fallback for {file_id}: {exc}")
            return {"status": "error", "file_id": file_id, "error": str(exc)}

    run_ocr_task.delay = _run_ocr_task_delay  # type: ignore[attr-defined]


# Backward compatibility: keep the synchronous function for direct calls (if needed)
def run_ocr_background(file_id: str, job_id: Optional[str] = None, lang: str = "eng") -> None:
    """
    Synchronous wrapper for run_ocr_task (for backward compatibility).

    This function can be called directly for synchronous processing,
    or imported in tests. For production, use run_ocr_task.delay() instead.
    """
    # Call the Celery task directly in synchronous mode
    run_ocr_task(file_id, job_id, lang)


# ── Training task ─────────────────────────────────────────────────────────────

def _celery_run_training_task(self, session_id: str, train_config: dict) -> dict:
    """
    Celery task to run model training asynchronously.

    *train_config* is a plain dict (JSON-serialisable) with the same fields
    as ``TrainRequest``; the route converts the Pydantic model before
    dispatching.

    Progress is tracked via ``update_session_status`` in the training DB.
    """
    # Import here to avoid circular imports at module level
    from .routes.training_routes import _run_training_async, TrainRequest
    try:
        req = TrainRequest(**train_config)
        _run_training_async(session_id, req)
        return {"status": "completed", "session_id": session_id}
    except Exception as exc:
        print(f"[TRAINING] Celery task failed for session {session_id}: {exc}")
        return {"status": "failed", "session_id": session_id, "error": str(exc)}


if _CELERY_AVAILABLE:
    run_training_task = celery_app.task(
        bind=True,
        max_retries=0,          # training is idempotent but expensive; don't auto-retry
        queue="ocr",            # reuse the same worker pool
    )(_celery_run_training_task)
else:
    def run_training_task(session_id: str, train_config: dict) -> dict:  # type: ignore[misc]
        return _celery_run_training_task(None, session_id, train_config)

    def _run_training_task_delay(session_id: str, train_config: dict) -> dict:
        try:
            return run_training_task(session_id, train_config)
        except Exception as exc:
            print(f"[WARN] Training task failed in sync fallback for {session_id}: {exc}")
            return {"status": "error", "session_id": session_id, "error": str(exc)}

    run_training_task.delay = _run_training_task_delay  # type: ignore[attr-defined]

