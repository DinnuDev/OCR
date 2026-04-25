"""
Document metadata persistence — thin wrapper over the SQLite database.

Keeps the same public interface so existing callers work without changes.
"""
from pathlib import Path

from fastapi import HTTPException

from .config import DATA_DIR, RESULT_DIR
from .database import (
    db_delete_document,
    db_get_document,
    db_list_documents,
    db_update_document,
)


def load_documents() -> dict:
    """Return all documents as {id: metadata_dict}."""
    return {d["id"]: d for d in db_list_documents()}


def save_documents(documents: dict) -> None:
    """Persist a full documents dict (legacy callers update status then re-save).

    Only the mutable scalar fields are written back; file blobs are untouched.
    New documents must be inserted via db_insert_document().
    """
    allowed = {"status", "error", "doc_type", "lang"}
    for doc_id, doc in documents.items():
        updates = {k: doc[k] for k in allowed if k in doc}
        if updates:
            db_update_document(doc_id, **updates)


def get_doc_or_404(documents: dict, doc_id: str) -> dict:
    """Return the document dict or raise a 404 HTTPException."""
    if doc_id in documents:
        return documents[doc_id]
    # Also query the DB directly in case `documents` is a stale snapshot
    doc = db_get_document(doc_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="Document not found")
    return doc


def result_path(doc_id: str) -> Path:
    """Legacy path helper — OCR text is now stored in the DB."""
    return RESULT_DIR / f"{doc_id}.txt"


def format_file_size(size_bytes: int) -> str:
    """Convert a byte count to a human-readable size string."""
    if size_bytes < 1024:
        return f"{size_bytes} B"
    if size_bytes < 1024 ** 2:
        return f"{size_bytes / 1024:.1f} KB"
    return f"{size_bytes / 1024 ** 2:.1f} MB"
