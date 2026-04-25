"""
Post-processing routes.

Endpoints
---------
POST /postprocess              Process raw OCR text directly.
POST /postprocess/{doc_id}     Process a stored document's OCR result.
GET  /schemas                  List available schema types and their fields.
POST /schemas/reload           Reload schemas from disk.
"""

from pathlib import Path
from typing import Optional

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from ..config import RESULT_DIR, SCHEMA_DIR
from ..crypto import decrypt_text
from ..postprocessing import OCRProcessor
from ..storage import get_doc_or_404, load_documents

router = APIRouter(tags=["Post-processing"])

# Singleton processor — initialised once on first request
_processor: Optional[OCRProcessor] = None


def _get_processor() -> OCRProcessor:
    global _processor
    if _processor is None:
        _processor = OCRProcessor(schema_dir=SCHEMA_DIR)
    return _processor


# ── Request / Response models ──────────────────────────────────────────────────

class ProcessTextRequest(BaseModel):
    text: str
    document_type: Optional[str] = None


class ProcessResult(BaseModel):
    document_type: str
    data: dict
    valid: bool
    errors: list


# ── Endpoints ──────────────────────────────────────────────────────────────────

@router.post("/postprocess", response_model=ProcessResult)
async def postprocess_text(req: ProcessTextRequest):
    """
    Run the post-processing pipeline on the supplied raw OCR text.

    - **text**: Raw OCR output string.
    - **document_type**: Optional type override (e.g. ``"invoice"``).
      If omitted the pipeline classifies automatically.
    """
    processor = _get_processor()
    result = processor.process(req.text, document_type=req.document_type)
    return result.to_dict()


@router.post("/postprocess/{document_id}", response_model=ProcessResult)
async def postprocess_document(
    document_id: str, document_type: Optional[str] = None
):
    """
    Run the post-processing pipeline on a stored document's OCR result.

    Loads the OCR text from ``results/<document_id>.txt``, then runs the
    full pipeline.

    - **document_id**: UUID of a document that has completed OCR.
    - **document_type**: Optional type override.
    """
    # Verify the document exists
    docs = load_documents()
    doc = get_doc_or_404(docs, document_id)

    if doc.get("status") != "completed":
        raise HTTPException(
            status_code=400,
            detail=f"Document OCR is not completed (status: {doc.get('status')}).",
        )

    result_file = RESULT_DIR / f"{document_id}.txt"
    if not result_file.exists():
        raise HTTPException(
            status_code=404,
            detail="OCR result file not found for this document.",
        )

    raw_text = decrypt_text(result_file.read_bytes())
    processor = _get_processor()
    result = processor.process(raw_text, document_type=document_type)
    return result.to_dict()


@router.get("/schemas")
async def list_schemas():
    """
    Return all registered schema types and their field definitions.

    Always reloads from disk so newly added schema files are picked up
    without requiring a server restart.
    """
    processor = _get_processor()
    processor.reload_schemas()
    return processor._loader.load_all()


@router.put("/schemas/{doc_type}")
async def save_schema(doc_type: str, schema: dict):
    """
    Create or replace the schema for *doc_type*.

    The JSON body is written to ``schemas/<doc_type>.json``.  The
    ``document_type`` field inside the body is forced to match *doc_type*.
    """
    import re

    if not re.match(r"^[a-z0-9_-]{1,64}$", doc_type):
        raise HTTPException(
            status_code=422,
            detail="document_type must be lowercase alphanumeric/underscore/hyphen, max 64 chars.",
        )

    schema["document_type"] = doc_type

    if "fields" not in schema or not isinstance(schema.get("fields"), dict):
        raise HTTPException(status_code=422, detail="Schema must contain a 'fields' object.")

    import json

    target = SCHEMA_DIR / f"{doc_type}.json"
    target.write_text(json.dumps(schema, indent=2, ensure_ascii=False), encoding="utf-8")

    # Reload so the change is picked up immediately
    _get_processor().reload_schemas()

    return {"saved": True, "document_type": doc_type}


@router.delete("/schemas/{doc_type}")
async def delete_schema(doc_type: str):
    """
    Delete the schema file for *doc_type* and reload the registry.
    """
    target = SCHEMA_DIR / f"{doc_type}.json"
    if not target.exists():
        raise HTTPException(status_code=404, detail=f"Schema '{doc_type}' not found.")

    target.unlink()
    _get_processor().reload_schemas()

    return {"deleted": True, "document_type": doc_type}


@router.post("/schemas/reload")
async def reload_schemas():
    """
    Reload all schemas from the ``schemas/`` directory on disk.

    Call this after adding or editing a schema JSON file without restarting
    the server.
    """
    processor = _get_processor()
    processor.reload_schemas()
    types = processor._loader.available_types()
    return {"reloaded": True, "available_types": types}
