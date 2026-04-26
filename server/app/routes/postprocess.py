"""
Post-processing routes.

Endpoints
---------
POST /postprocess              Process raw OCR text directly.
POST /postprocess/{doc_id}     Process a stored document's OCR result.
GET  /schemas                  List available schema types and their fields.
PUT  /schemas/{doc_type}       Create or update a schema (stored in DB).
DELETE /schemas/{doc_type}     Delete a schema from the DB.
POST /schemas/reload           Reload the in-memory processor cache from DB.
"""

import json
import re
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from ..config import RESULT_DIR
from ..crypto import decrypt_text
from ..database import (
    db_delete_schema,
    db_get_all_schemas,
    db_get_document,
    db_get_ocr_blob,
    db_upsert_schema,
)
from ..postprocessing import OCRProcessor
from ..storage import get_doc_or_404, load_documents

router = APIRouter(tags=["Post-processing"])

# Singleton processor — initialised once on first request
_processor: Optional[OCRProcessor] = None


def _get_processor() -> OCRProcessor:
    global _processor
    if _processor is None:
        _processor = OCRProcessor()
    return _processor


# ── Request / Response models ──────────────────────────────────────────────────

class ProcessTextRequest(BaseModel):
    text: str
    document_type: Optional[str] = None


class ProcessResult(BaseModel):
    document_type: str
    data: dict
    candidates: dict = {}
    valid: bool
    errors: list
    rule_result: Optional[dict] = None


# ── Endpoints ──────────────────────────────────────────────────────────────────

@router.post("/postprocess", response_model=ProcessResult)
async def postprocess_text(req: ProcessTextRequest):
    """Run the post-processing pipeline on the supplied raw OCR text."""
    processor = _get_processor()
    result = processor.process(req.text, document_type=req.document_type)
    return result.to_dict()


@router.post("/postprocess/{document_id}", response_model=ProcessResult)
async def postprocess_document(
    document_id: str, document_type: Optional[str] = None
):
    """Run the post-processing pipeline on a stored document's OCR result."""
    doc = db_get_document(document_id)
    if doc is None:
        raise HTTPException(status_code=404, detail="Document not found")

    if doc.get("status") != "completed":
        raise HTTPException(
            status_code=400,
            detail=f"Document OCR is not completed (status: {doc.get('status')}).",
        )

    # Try DB first (new path), then fall back to legacy result file
    ocr_blob = db_get_ocr_blob(document_id)
    if ocr_blob:
        raw_text = decrypt_text(ocr_blob)
    else:
        result_file = RESULT_DIR / f"{document_id}.txt"
        if not result_file.exists():
            raise HTTPException(status_code=404, detail="OCR result not found for this document.")
        raw_text = decrypt_text(result_file.read_bytes())

    processor = _get_processor()
    result = processor.process(raw_text, document_type=document_type)
    return result.to_dict()


@router.get("/schemas")
async def list_schemas():
    """Return all registered schema types and their field definitions."""
    return db_get_all_schemas()


@router.put("/schemas/{doc_type}")
async def save_schema(doc_type: str, schema: dict):
    """Create or replace the schema for *doc_type*."""
    if not re.match(r"^[a-z0-9_-]{1,64}$", doc_type):
        raise HTTPException(
            status_code=422,
            detail="document_type must be lowercase alphanumeric/underscore/hyphen, max 64 chars.",
        )

    schema["document_type"] = doc_type

    if "fields" not in schema or not isinstance(schema.get("fields"), dict):
        raise HTTPException(status_code=422, detail="Schema must contain a 'fields' object.")

    schema_json = json.dumps(schema, indent=2, ensure_ascii=False)

    # Persist in DB — this is the sole source of truth
    db_upsert_schema(doc_type, schema_json)

    # Reload the in-memory processor cache from DB
    _get_processor().reload_schemas()

    return {"saved": True, "document_type": doc_type}


@router.delete("/schemas/{doc_type}")
async def delete_schema(doc_type: str):
    """Delete the schema for *doc_type* from the database."""
    if not db_delete_schema(doc_type):
        raise HTTPException(status_code=404, detail=f"Schema '{doc_type}' not found.")
    _get_processor().reload_schemas()
    return {"deleted": True, "document_type": doc_type}


@router.post("/schemas/reload")
async def reload_schemas():
    """Reload the in-memory processor cache from the database."""
    processor = _get_processor()
    processor.reload_schemas()
    types = processor._loader.available_types()
    return {"reloaded": True, "available_types": types}
