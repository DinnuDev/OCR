"""
Training Studio API routes.

Endpoints
---------
POST   /api/training/sessions                  Create a new training session
GET    /api/training/sessions                  List sessions for the current user
GET    /api/training/sessions/{id}             Get a single session
POST   /api/training/sessions/{id}/upload      Upload + OCR a document into the session
GET    /api/training/sessions/{id}/documents   List documents in a session
GET    /api/training/sessions/{id}/documents/{tdoc_id}  Get document detail
POST   /api/training/sessions/{id}/documents/{tdoc_id}/labels  Save labels
POST   /api/training/sessions/{id}/run         Trigger model training
GET    /api/training/sessions/{id}/status      Get training run status
"""
from __future__ import annotations

import json
import logging
import threading
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, File, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field

from ..accuracy import (
    create_training_session,
    get_training_session,
    list_training_sessions,
    add_training_document,
    save_document_labels,
    get_training_documents,
    get_training_document,
    update_session_status,
    generate_training_data,
)
from ..config import SUPPORTED_EXTENSIONS

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/training", tags=["training"])

# ── Pydantic models ──────────────────────────────────────────────────────────

class CreateSessionRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    description: Optional[str] = Field("", max_length=1000)


class LabelData(BaseModel):
    """Labels submitted for a single training document."""
    document_type: str = Field(..., description="Document type (e.g. 'invoice', 'form')")
    fields: Dict[str, Optional[str]] = Field(
        default_factory=dict,
        description="field_name → correct value",
    )
    checkboxes: List[Dict[str, Any]] = Field(
        default_factory=list,
        description="List of {label, checked, x, y} for form checkboxes/radios",
    )
    classifier_keywords: List[str] = Field(
        default_factory=list,
        description="Keywords that identify this document type",
    )
    regex_patterns: Dict[str, str] = Field(
        default_factory=dict,
        description="field_name → regex pattern (user-provided)",
    )


class TrainRequest(BaseModel):
    epochs: int = Field(20, ge=1, le=100)
    dropout: float = Field(0.3, ge=0.0, le=0.9)
    min_confidence: float = Field(0.7, ge=0.0, le=1.0)
    update_classifier: bool = Field(
        True,
        description="Whether to update the document classifier keyword hints",
    )


# ── helpers ──────────────────────────────────────────────────────────────────

def _get_username(request: Request) -> str:
    """Extract username from JWT in Authorization header (best-effort)."""
    try:
        from ..auth import verify_token
        token = request.headers.get("Authorization", "").removeprefix("Bearer ").strip()
        payload = verify_token(token)
        return payload.get("sub", "unknown")
    except Exception:
        return "unknown"


def _ocr_bytes(raw: bytes, mime_type: str, filename: str) -> tuple[str, int, list]:
    """
    Run OCR on uploaded bytes. Returns (ocr_text, page_count, form_elements).
    form_elements is a list of PageElements dicts.
    """
    from ..postprocessing.checkbox_extractor import extract_form_elements_from_bytes

    # Run coordinate-based form element extraction
    page_results = extract_form_elements_from_bytes(raw, mime_type)
    form_elements = [p.to_dict() for p in page_results]
    page_count = max(len(page_results), 1)

    # Run OCR for text
    from ..ocr.engine import run_ocr
    import tempfile, os
    from pathlib import Path

    ext = Path(filename).suffix.lower() or ".bin"
    with tempfile.NamedTemporaryFile(suffix=ext, delete=False) as tmp:
        tmp.write(raw)
        tmp_path = tmp.name

    try:
        ocr_text = run_ocr(tmp_path, lang="eng")
    except Exception as exc:
        logger.warning(f"OCR failed for {filename}: {exc}")
        ocr_text = ""
    finally:
        try:
            os.unlink(tmp_path)
        except OSError:
            pass

    return ocr_text, page_count, form_elements


def _run_training_async(session_id: str, train_req: TrainRequest) -> None:
    """Run model training in a background thread."""
    try:
        update_session_status(session_id, "training")

        # Collect labeled documents for classifier keyword update
        docs = get_training_documents(session_id)
        labeled = [d for d in docs if d["status"] == "labeled" and d["labels"]]

        if not labeled:
            update_session_status(
                session_id, "failed", error_message="No labeled documents found."
            )
            return

        # 1. Update classifier keyword hints from labeled data
        if train_req.update_classifier:
            _update_classifier_keywords(labeled)

        # 2. Update regex patterns from labeled data
        _apply_regex_patterns(labeled)

        # 3. Train spaCy NER model if enough training examples exist
        ner_metrics: Dict[str, Any] = {}
        td = generate_training_data(min_confidence=train_req.min_confidence)
        if len(td) >= 10:
            try:
                from ..postprocessing.model_trainer import ModelTrainer
                trainer = ModelTrainer()
                counts = trainer.prepare_training_data(
                    min_confidence=train_req.min_confidence
                )
                if counts.get("training", 0) >= 5:
                    ner_metrics = trainer.train_model(
                        epochs=train_req.epochs,
                        dropout=train_req.dropout,
                    )
                    trainer.save_model(f"training_session_{session_id[:8]}")
            except Exception as exc:
                logger.warning(f"NER training failed (non-fatal): {exc}")
                ner_metrics = {"error": str(exc)}
        else:
            ner_metrics = {"skipped": "Not enough labeled examples (need ≥ 10)"}

        metrics = {
            "labeled_documents": len(labeled),
            "training_examples": len(td),
            "ner": ner_metrics,
        }
        update_session_status(session_id, "completed", metrics=metrics)

    except Exception as exc:
        logger.error(f"Training session {session_id} failed: {exc}")
        update_session_status(session_id, "failed", error_message=str(exc))


def _update_classifier_keywords(labeled_docs: List[Dict[str, Any]]) -> None:
    """Merge user-provided classifier keywords into the document classifier."""
    from ..postprocessing.classifier import register_keywords

    kw_map: Dict[str, set] = {}
    for doc in labeled_docs:
        doc_type = doc.get("document_type", "").strip()
        if not doc_type:
            continue
        try:
            labels = json.loads(doc["labels"]) if isinstance(doc["labels"], str) else doc["labels"]
        except Exception:
            continue
        kws = labels.get("classifier_keywords", [])
        if doc_type not in kw_map:
            kw_map[doc_type] = set()
        kw_map[doc_type].update(k.lower().strip() for k in kws if k.strip())

    for doc_type, keywords in kw_map.items():
        if keywords:
            register_keywords(doc_type, list(keywords))
            logger.info(f"Updated classifier for '{doc_type}': {len(keywords)} keywords")


def _apply_regex_patterns(labeled_docs: List[Dict[str, Any]]) -> None:
    """
    Persist user-defined regex patterns into a patterns file that the
    extractor will pick up on the next extraction request.

    Patterns are stored in server/data/custom_patterns.json:
      { "document_type": { "field_name": "regex_pattern" } }
    """
    import json as _json
    from pathlib import Path

    patterns_path = Path(__file__).parent.parent.parent / "data" / "custom_patterns.json"
    try:
        existing: Dict[str, Any] = _json.loads(patterns_path.read_text()) if patterns_path.exists() else {}
    except Exception:
        existing = {}

    changed = False
    for doc in labeled_docs:
        doc_type = doc.get("document_type", "").strip()
        if not doc_type:
            continue
        try:
            labels = _json.loads(doc["labels"]) if isinstance(doc["labels"], str) else doc["labels"]
        except Exception:
            continue
        regex_pats = labels.get("regex_patterns", {})
        if not regex_pats:
            continue
        if doc_type not in existing:
            existing[doc_type] = {}
        for field, pat in regex_pats.items():
            if pat.strip():
                existing[doc_type][field] = pat.strip()
                changed = True

    if changed:
        patterns_path.write_text(_json.dumps(existing, indent=2))
        logger.info(f"Saved custom regex patterns to {patterns_path}")


# ── Endpoints ────────────────────────────────────────────────────────────────

@router.post("/sessions", status_code=201)
async def create_session(body: CreateSessionRequest, request: Request) -> Dict[str, Any]:
    """Create a new training session."""
    username = _get_username(request)
    session = create_training_session(
        name=body.name,
        description=body.description or "",
        created_by=username,
    )
    return session


@router.get("/sessions")
async def list_sessions(request: Request) -> List[Dict[str, Any]]:
    """List training sessions for the current user."""
    username = _get_username(request)
    return list_training_sessions(created_by=username)


@router.get("/sessions/{session_id}")
async def get_session(session_id: str) -> Dict[str, Any]:
    """Get a single training session."""
    session = get_training_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    return session


@router.post("/sessions/{session_id}/upload", status_code=201)
async def upload_training_document(
    session_id: str,
    file: UploadFile = File(...),
) -> Dict[str, Any]:
    """
    Upload a document into a training session.

    The file is OCR'd immediately; form elements (checkboxes, radio buttons)
    are extracted using coordinate analysis. The result is stored and returned
    so the UI can render the labeling panel.
    """
    session = get_training_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    if session["status"] not in ("labeling",):
        raise HTTPException(
            status_code=400,
            detail=f"Session is in status '{session['status']}' — cannot add documents",
        )

    ext = "." + (file.filename or "file.bin").rsplit(".", 1)[-1].lower()
    if ext not in SUPPORTED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{ext}'. Supported: {list(SUPPORTED_EXTENSIONS)}",
        )

    try:
        raw = await file.read()
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Failed to read upload: {exc}")

    mime_type = SUPPORTED_EXTENSIONS[ext]

    try:
        ocr_text, page_count, form_elements = _ocr_bytes(raw, mime_type, file.filename or "file")
    except Exception as exc:
        logger.error(f"OCR failed for training document: {exc}")
        ocr_text, page_count, form_elements = "", 1, []

    tdoc_id = add_training_document(
        session_id=session_id,
        original_name=file.filename or "unknown",
        mime_type=mime_type,
        ocr_text=ocr_text,
        page_count=page_count,
        form_elements=form_elements,
    )

    doc = get_training_document(tdoc_id)
    if doc:
        # Don't return raw ocr_text in the list response (can be large)
        doc["ocr_preview"] = (ocr_text[:500] + "…") if len(ocr_text) > 500 else ocr_text
    return doc or {"tdoc_id": tdoc_id, "status": "pending"}


@router.get("/sessions/{session_id}/documents")
async def list_documents(session_id: str) -> List[Dict[str, Any]]:
    """List all documents in a training session (without full OCR text)."""
    session = get_training_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    docs = get_training_documents(session_id)
    # Strip heavy fields for the list view
    for d in docs:
        if d.get("ocr_text") and len(d["ocr_text"]) > 300:
            d["ocr_text"] = d["ocr_text"][:300] + "…"
    return docs


@router.get("/sessions/{session_id}/documents/{tdoc_id}")
async def get_document_detail(session_id: str, tdoc_id: str) -> Dict[str, Any]:
    """Get full document detail including OCR text and form elements."""
    doc = get_training_document(tdoc_id)
    if not doc or doc["session_id"] != session_id:
        raise HTTPException(status_code=404, detail="Document not found")

    # Parse stored JSON fields
    for json_field in ("form_elements", "labels"):
        raw = doc.get(json_field)
        if isinstance(raw, str):
            try:
                doc[json_field] = json.loads(raw)
            except Exception:
                doc[json_field] = [] if json_field == "form_elements" else {}

    return doc


@router.post("/sessions/{session_id}/documents/{tdoc_id}/labels")
async def submit_labels(
    session_id: str,
    tdoc_id: str,
    body: LabelData,
) -> Dict[str, Any]:
    """
    Save the user's labels for a training document.

    This records:
    - Document type assignment
    - Field value ground truths (feed into NER training)
    - Checkbox states (stored for form element accuracy)
    - Classifier keywords (fed to the document classifier)
    - Regex patterns (stored in custom_patterns.json)
    """
    doc = get_training_document(tdoc_id)
    if not doc or doc["session_id"] != session_id:
        raise HTTPException(status_code=404, detail="Document not found")

    labels = {
        "fields": body.fields,
        "checkboxes": body.checkboxes,
        "classifier_keywords": body.classifier_keywords,
        "regex_patterns": body.regex_patterns,
    }
    save_document_labels(tdoc_id, body.document_type, labels)
    return {"success": True, "tdoc_id": tdoc_id, "document_type": body.document_type}


@router.post("/sessions/{session_id}/run")
async def run_training(
    session_id: str,
    body: TrainRequest,
) -> Dict[str, Any]:
    """
    Start the training run for a session.

    Training runs asynchronously in a background thread. Poll
    GET /sessions/{id}/status for progress.

    Training steps:
    1. Update document classifier with user-provided keywords.
    2. Save user-provided regex patterns to custom_patterns.json.
    3. Build spaCy NER training examples from labeled fields.
    4. Train an incremental NER model (if ≥ 10 examples available).
    5. Save model to server/models/.
    """
    session = get_training_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    if session["status"] == "training":
        raise HTTPException(status_code=409, detail="Training already in progress")

    docs = get_training_documents(session_id)
    labeled_count = sum(1 for d in docs if d["status"] == "labeled")
    if labeled_count == 0:
        raise HTTPException(
            status_code=400,
            detail="No labeled documents. Label at least one document before training.",
        )

    # Dispatch via Celery when available; fall back to a daemon thread so the
    # endpoint always returns immediately regardless of broker availability.
    try:
        from ..tasks import run_training_task, _CELERY_AVAILABLE
        if _CELERY_AVAILABLE:
            run_training_task.delay(session_id, body.model_dump())
        else:
            raise RuntimeError("Celery unavailable")
    except Exception:
        thread = threading.Thread(
            target=_run_training_async,
            args=(session_id, body),
            daemon=True,
        )
        thread.start()

    return {
        "session_id": session_id,
        "status": "training",
        "labeled_documents": labeled_count,
        "message": "Training started. Poll /status for progress.",
    }


@router.get("/sessions/{session_id}/status")
async def get_training_status(session_id: str) -> Dict[str, Any]:
    """Get the current status of a training session."""
    session = get_training_session(session_id)
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    metrics_raw = session.get("metrics")
    if isinstance(metrics_raw, str):
        try:
            session["metrics"] = json.loads(metrics_raw)
        except Exception:
            session["metrics"] = {}

    return {
        "session_id": session_id,
        "status": session["status"],
        "document_count": session["document_count"],
        "labeled_count": session["labeled_count"],
        "started_at": session.get("started_at"),
        "completed_at": session.get("completed_at"),
        "error_message": session.get("error_message"),
        "metrics": session.get("metrics") or {},
    }
