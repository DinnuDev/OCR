"""
Document metadata persistence and shared utility helpers.
"""
import json
from pathlib import Path

from fastapi import HTTPException

from .config import METADATA_FILE, RESULT_DIR


def load_documents() -> dict:
    """Load all document metadata from the JSON store."""
    if METADATA_FILE.exists():
        with open(METADATA_FILE, "r") as f:
            return json.load(f)
    return {}


def save_documents(documents: dict) -> None:
    """Persist document metadata to the JSON store."""
    with open(METADATA_FILE, "w") as f:
        json.dump(documents, f, indent=2)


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
