"""
Document metadata persistence and shared utility helpers.
"""
from pathlib import Path

from fastapi import HTTPException

from .config import METADATA_FILE, RESULT_DIR
from .crypto import decrypt_json, encrypt_json


def load_documents() -> dict:
    """Load all document metadata from the encrypted JSON store."""
    if METADATA_FILE.exists():
        try:
            return decrypt_json(METADATA_FILE.read_bytes())
        except Exception:
            print("[WARN] Could not decrypt documents metadata — starting with empty store.")
            return {}
    return {}


def save_documents(documents: dict) -> None:
    """Persist document metadata to the encrypted JSON store."""
    METADATA_FILE.write_bytes(encrypt_json(documents))


def get_doc_or_404(documents: dict, doc_id: str) -> dict:
    """Return the document dict or raise a 404 HTTPException."""
    if doc_id not in documents:
        raise HTTPException(status_code=404, detail="Document not found")
    return documents[doc_id]


def result_path(doc_id: str) -> Path:
    """Return the path where the OCR result text for a document is stored."""
    return RESULT_DIR / f"{doc_id}.txt"


def format_file_size(size_bytes: int) -> str:
    """Convert a byte count to a human-readable size string."""
    if size_bytes < 1024:
        return f"{size_bytes} B"
    if size_bytes < 1024 ** 2:
        return f"{size_bytes / 1024:.1f} KB"
    return f"{size_bytes / 1024 ** 2:.1f} MB"
