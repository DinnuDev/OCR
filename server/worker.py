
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
import signal
import sys
import tempfile
import time
from pathlib import Path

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
    db_list_workflows,
    db_update_document,
    init_db,
)
from app.ocr import check_tesseract_installed, run_ocr

_POLL_INTERVAL: int = int(os.environ.get("WORKER_POLL_INTERVAL", "5"))
# Set WORKER_STANDALONE=1 to keep this polling worker running even when a
# Celery broker (Redis) is reachable. By default, if the broker is reachable
# this worker exits immediately so that only the Celery workers process jobs,
# avoiding the dual-processing race condition.
_WORKER_STANDALONE: bool = os.environ.get("WORKER_STANDALONE", "0") == "1"

# Graceful-shutdown flag — set to True on SIGTERM so the current job can
# finish before the process exits.
_shutdown_requested: bool = False


def _handle_sigterm(signum: int, frame: object) -> None:
    global _shutdown_requested
    _shutdown_requested = True
    print("[WORKER] SIGTERM received — finishing current job then exiting.")


def _celery_broker_reachable() -> bool:
    """Return True if the Celery/Redis broker responds to a PING."""
    try:
        import redis as _redis  # type: ignore[import]
        url = (
            os.environ.get("CELERY_BROKER_URL")
            or os.environ.get("REDIS_URL")
            or "redis://localhost:6379/0"
        )
        _redis.from_url(url, socket_connect_timeout=2, socket_timeout=2).ping()
        return True
    except Exception:
        return False


def _run_auto_indexing(doc_id: str, ocr_text: str) -> None:
    """
    Automatically index document and extract datapoints after OCR completion.
    
    This runs the Document Indexing and Extraction workflow to:
    1. Identify all document types in the file
    2. Extract fields for each detected type
    3. Validate and store the results
    """
    import json
    from app.workflows import execute_workflow
    
    print(f"[WORKER] Starting auto-indexing for doc={doc_id}")
    
    # Find the indexing workflow
    workflows = db_list_workflows(active_only=True)
    indexing_workflow = None
    for wf in workflows:
        wf_name = wf.get("name", "").lower()
        if "indexing" in wf_name and "extraction" in wf_name:
            indexing_workflow = wf
            break
    
    if not indexing_workflow:
        print("[WORKER] No indexing workflow found - skipping auto-indexing")
        return
    
    # Prepare workflow data
    doc = db_get_document(doc_id)
    workflow_data = {
        "document_id": doc_id,
        "document_name": doc.get("name", "") if doc else "",
        "ocr_text": ocr_text,
    }
    
    # Execute workflow
    try:
        result = execute_workflow(indexing_workflow["id"], workflow_data)
        
        # Extract the final output from the workflow trace
        trace = result.get("trace", [])
        identified_types = []
        
        # Find the identified_types in the trace
        for trace_item in trace:
            if trace_item.get("type") == "action":
                extra = trace_item.get("extra", {})
                if "top_types" in extra:
                    identified_types = extra.get("top_types", [])
                    break
        
        # Store extracted data in the document
        extract_data_json = json.dumps({
            "workflow_execution_id": result.get("execution_id"),
            "status": "success",
            "identified_types": identified_types,
            "total_types_found": len(identified_types),
            "indexed_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        })
        
        # Update document with primary type and extracted data
        primary_type = identified_types[0] if identified_types else "unknown"
        db_update_document(
            doc_id,
            doc_type=primary_type,
            extract_data=extract_data_json
        )
        
        if identified_types:
            print(f"[WORKER] Auto-indexing complete for doc={doc_id}: {len(identified_types)} type(s) found - {', '.join(identified_types[:3])}")
        else:
            print(f"[WORKER] Auto-indexing complete for doc={doc_id}: No document types identified")
            
    except Exception as exc:
        print(f"[WORKER] Indexing workflow execution failed for doc={doc_id}: {exc}")
        raise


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
    print(f"[WORKER] Done OCR: job={job_id} doc={doc_id} ({len(text)} chars)")
    
    # Automatically run document indexing and extraction
    try:
        _run_auto_indexing(doc_id, text)
    except Exception as exc:
        print(f"[WORKER] Auto-indexing failed for doc={doc_id}: {exc}")
        # Don't fail the whole job - OCR is already complete

def run_worker() -> None:
    """Poll for OCR jobs indefinitely.

    Self-disables when a Celery broker is reachable (unless WORKER_STANDALONE=1),
    preventing the dual-processing race where both this worker and a Celery worker
    could claim and process the same job.
    """
    global _shutdown_requested

    # Install graceful-shutdown handler (Docker / Kubernetes send SIGTERM)
    signal.signal(signal.SIGTERM, _handle_sigterm)

    # ── Guard: don't run alongside Celery workers ────────────────────────────
    if not _WORKER_STANDALONE and _celery_broker_reachable():
        print(
            "[WORKER] Celery broker is reachable — Celery workers will handle OCR jobs.\n"
            "         Set WORKER_STANDALONE=1 to force polling mode (not recommended in production).\n"
            "         Exiting polling worker."
        )
        return

    if not check_tesseract_installed():
        print("[WORKER] WARNING: Tesseract not found — OCR will fail.")
    else:
        print("[WORKER] Tesseract OK. Polling for jobs every "
              f"{_POLL_INTERVAL}s. Press Ctrl+C to stop.")

    while True:
        if _shutdown_requested:
            print("[WORKER] Shutdown requested — exiting cleanly.")
            break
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
            if not _shutdown_requested:
                time.sleep(_POLL_INTERVAL)

if __name__ == "__main__":
    init_db()
    run_worker()
