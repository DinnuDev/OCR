#!/usr/bin/env python
"""
OCR Background Worker

Polls the ocr_jobs table for queued jobs and processes them using Tesseract.
Runs independently of the FastAPI web server — start it as a separate process
so OCR continues even when the web app is not running.

Usage:
    python server/worker.py                  # foreground, default 5-second poll
    WORKER_POLL_INTERVAL=10 python server/worker.py
"""
import os
import sys
import tempfile
import time
from pathlib import Path

# Make `app.*` importable when running as: python server/worker.py
sys.path.insert(0, str(Path(__file__).parent))

from app.crypto import decrypt_bytes, encrypt_text
from app.database import (
    db_claim_next_job,
    db_complete_job,
    db_fail_job,
    db_get_document,
    db_get_file_data,
    db_set_document_failed,
    db_set_ocr_result,
    init_db,
)
from app.ocr import check_tesseract_installed, run_ocr

_POLL_INTERVAL: int = int(os.environ.get("WORKER_POLL_INTERVAL", "5"))


def _process_one(job_id: str, doc_id: str, lang: str) -> None:
    """Process a single OCR job and update the database accordingly."""
    print(f"[WORKER] Processing job={job_id} doc={doc_id} lang={lang}")

    encrypted_data = db_get_file_data(doc_id)
    if encrypted_data is None:
        raise ValueError(f"File data not found in DB for doc={doc_id}")

    doc = db_get_document(doc_id)
    if doc is None:
        raise ValueError(f"Document metadata not found for doc={doc_id}")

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

    db_set_ocr_result(doc_id, encrypt_text(text), "completed")
    db_complete_job(job_id)
    print(f"[WORKER] Done: job={job_id} doc={doc_id} ({len(text)} chars)")


def run_worker() -> None:
    """Poll for OCR jobs indefinitely."""
    if not check_tesseract_installed():
        print("[WORKER] WARNING: Tesseract not found — OCR will fail.")
    else:
        print("[WORKER] Tesseract OK. Polling for jobs every "
              f"{_POLL_INTERVAL}s. Press Ctrl+C to stop.")

    while True:
        try:
            claim = db_claim_next_job()
            if claim is None:
                time.sleep(_POLL_INTERVAL)
                continue

            job_id, doc_id, lang = claim
            try:
                _process_one(job_id, doc_id, lang)
            except Exception as exc:
                print(f"[WORKER] FAILED job={job_id} doc={doc_id}: {exc}")
                try:
                    db_set_document_failed(doc_id, str(exc))
                    db_fail_job(job_id, str(exc))
                except Exception as inner:
                    print(f"[WORKER] Could not record failure: {inner}")

        except KeyboardInterrupt:
            print("[WORKER] Stopped.")
            break
        except Exception as exc:
            print(f"[WORKER] Unexpected error: {exc}")
            time.sleep(_POLL_INTERVAL)


if __name__ == "__main__":
    init_db()
    run_worker()
