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

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel

from ..config import RESULT_DIR
from ..crypto import decrypt_text
from ..database import (
    db_delete_schema,
    db_get_all_schemas,
    db_get_document,
    db_get_ocr_blob,
    db_upsert_schema,
    db_update_document,
)
from ..postprocessing import OCRProcessor
from ..tenants import require_tenant_id

router = APIRouter(tags=["Post-processing"])

_processor: Optional[OCRProcessor] = None

def _get_processor() -> OCRProcessor:
    global _processor
    if _processor is None:
        _processor = OCRProcessor()
    return _processor


def _resolve_extraction_model(confidence: dict) -> str:
    """Return a short human-readable label for the extraction engine used.

    Priority:
    1. If any field was extracted by the LLM, use the configured provider + model.
    2. If confidence metadata is present (ML extraction ran), use 'ML + Regex'.
    3. Otherwise 'Regex'.
    """
    if confidence:
        # Check if any field used the LLM path
        llm_used = any(
            meta.get("method") == "llm"
            for meta in confidence.values()
            if isinstance(meta, dict)
        )
        if llm_used:
            try:
                from ..postprocessing.llm_extractor import get_config as _llm_cfg, provider_name as _pname
                cfg = _llm_cfg()
                provider = cfg.get("provider", "")
                if provider == "ollama":
                    return f"Ollama · {cfg.get('ollama_model', '')}"
                if provider == "claude":
                    return f"Claude · {cfg.get('anthropic_model', '')}"
            except Exception:
                return "LLM"
        return "ML + Regex"
    return "Regex"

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
    confidence: dict = {}  # ML confidence scores and metadata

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

    
    ocr_blob = db_get_ocr_blob(document_id)
    if ocr_blob:
        raw_text = decrypt_text(ocr_blob)
    else:
        result_file = RESULT_DIR / f"{document_id}.txt"
        if not result_file.exists():
            raise HTTPException(status_code=404, detail="OCR result not found for this document.")
        raw_text = decrypt_text(result_file.read_bytes())

    processor = _get_processor()
    # Pass document_id for accuracy tracking
    result = processor.process(raw_text, document_type=document_type, document_id=document_id)

    # Determine which extraction engine was used and persist it on the document.
    extraction_model = _resolve_extraction_model(result.confidence)
    try:
        db_update_document(document_id, extraction_model=extraction_model)
    except Exception:
        pass  # Non-critical — don't fail the whole request

    return result.to_dict()

@router.get("/schemas")
async def list_schemas(
    request: Request,
    tenant_id: str = Depends(require_tenant_id),
):
    """Return all registered schema types and their field definitions."""
    return db_get_all_schemas(tenant_id)

@router.put("/schemas/{doc_type}")
async def save_schema(
    request: Request,
    doc_type: str,
    schema: dict,
    tenant_id: str = Depends(require_tenant_id),
):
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

    
    db_upsert_schema(doc_type, schema_json, tenant_id)

    
    _get_processor().reload_schemas()

    return {"saved": True, "document_type": doc_type}

@router.delete("/schemas/{doc_type}")
async def delete_schema(
    request: Request,
    doc_type: str,
    tenant_id: str = Depends(require_tenant_id),
):
    """Delete the schema for *doc_type* from the database."""
    if not db_delete_schema(doc_type, tenant_id):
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


# ─── Resume schema definition ────────────────────────────────────────────────

_RESUME_SCHEMA = {
    "document_type": "resume",
    "classifier_hints": [
        "resume", "curriculum vitae", "cv", "work experience", "education",
        "professional summary", "objective", "employment history", "references",
        "portfolio", "linkedin", "skills", "certifications",
    ],
    "fields": {
        "full_name":             {"type": "string", "required": True,  "aliases": ["name", "candidate name", "applicant", "candidate"]},
        "email":                 {"type": "string", "required": False, "aliases": ["email address", "e-mail", "contact email", "mail"]},
        "phone":                 {"type": "string", "required": False, "aliases": ["phone number", "mobile", "cell", "telephone", "contact number", "contact"]},
        "location":              {"type": "string", "required": False, "aliases": ["address", "city", "state", "country", "current location", "based in", "residence"]},
        "linkedin_url":          {"type": "string", "required": False, "aliases": ["linkedin", "linkedin profile", "linkedin.com"]},
        "github_url":            {"type": "string", "required": False, "aliases": ["github", "github profile", "github.com"]},
        "portfolio_url":         {"type": "string", "required": False, "aliases": ["portfolio", "website", "personal site", "personal website"]},
        "professional_summary":  {"type": "string", "required": False, "aliases": ["summary", "objective", "profile", "about me", "professional profile", "career objective", "about"]},
        "years_of_experience":   {"type": "number", "required": False, "aliases": ["years experience", "total experience", "work experience years", "experience", "years of work", "total years"]},
        "current_title":         {"type": "string", "required": False, "aliases": ["job title", "position", "current role", "title", "designation", "role", "current position"]},
        "current_employer":      {"type": "string", "required": False, "aliases": ["company", "employer", "organization", "current company", "firm", "current employer"]},
        "num_positions":         {"type": "number", "required": False, "aliases": ["positions held", "number of jobs", "jobs count", "past positions", "total positions"]},
        "employment_gap":        {"type": "string", "required": False, "aliases": ["gap", "career break", "employment break", "gap in employment", "employment gap"]},
        "education_level":       {"type": "string", "required": False, "aliases": ["highest degree", "qualification", "degree level", "highest qualification", "academic level", "highest education"]},
        "degree":                {"type": "string", "required": False, "aliases": ["degree", "qualification", "academic degree", "bachelor", "master", "phd", "diploma", "b.s", "m.s", "b.tech", "m.tech"]},
        "university":            {"type": "string", "required": False, "aliases": ["university", "college", "institution", "school", "institute", "alma mater", "attended"]},
        "graduation_year":       {"type": "number", "required": False, "aliases": ["year of graduation", "passed out", "completed in", "graduated in", "graduation year", "year graduated"]},
        "gpa":                   {"type": "number", "required": False, "aliases": ["gpa", "cgpa", "grade point average", "grade", "percentage", "score", "academic score"]},
        "major":                 {"type": "string", "required": False, "aliases": ["field of study", "specialization", "discipline", "stream", "subject", "concentration"]},
        "certifications":        {"type": "string", "required": False, "aliases": ["certification", "certificate", "certified", "accreditation", "license", "credential", "professional certification"]},
        "skills":                {"type": "string", "required": False, "aliases": ["skills", "technical skills", "competencies", "expertise", "proficiencies", "core skills"]},
        "programming_languages": {"type": "string", "required": False, "aliases": ["languages", "coding languages", "programming", "technologies", "tech stack", "languages known", "language skills"]},
        "frameworks_and_tools":  {"type": "string", "required": False, "aliases": ["frameworks", "tools", "libraries", "platforms", "software", "stack", "technologies", "tools and technologies"]},
        "soft_skills":           {"type": "string", "required": False, "aliases": ["soft skills", "interpersonal skills", "communication", "teamwork", "leadership", "attributes"]},
        "languages_spoken":      {"type": "string", "required": False, "aliases": ["languages", "spoken languages", "fluent in", "native language", "bilingual", "multilingual"]},
        "publications":          {"type": "string", "required": False, "aliases": ["publications", "research", "papers", "articles", "journal", "conference", "published work"]},
        "awards":                {"type": "string", "required": False, "aliases": ["awards", "honors", "achievements", "recognition", "prize", "accolades", "honors and awards"]},
        "volunteer_work":        {"type": "string", "required": False, "aliases": ["volunteer", "volunteering", "community service", "non-profit", "pro bono", "community"]},
        "open_source":           {"type": "string", "required": False, "aliases": ["open source", "github contributions", "open source contributions", "oss", "open-source"]},
    },
}


@router.post("/schemas/seed/resume", status_code=201)
async def seed_resume_schema():
    """
    Upsert the canonical Resume schema with all extractable data points.
    Idempotent — safe to call multiple times.
    """
    schema_json = json.dumps(_RESUME_SCHEMA, indent=2, ensure_ascii=False)
    db_upsert_schema("resume", schema_json)
    _get_processor().reload_schemas()
    return {"saved": True, "document_type": "resume"}
