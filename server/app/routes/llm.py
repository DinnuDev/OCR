"""
LLM configuration and extraction routes.

All endpoints require authentication (enforced by the global _require_auth
dependency in main.py).  Mutating endpoints (PUT config, POST extract)
additionally require the "admin" role.

Endpoints
---------
GET  /api/llm/config          Return current LLM settings (API key masked)
PUT  /api/llm/config          Save LLM settings (encrypts API key)
POST /api/llm/test            Test the configured LLM connection
GET  /api/llm/models          List available Ollama models
POST /api/llm/extract/{doc_id} Re-run LLM extraction on a stored document
"""

from __future__ import annotations

import datetime
from typing import Optional

import jwt as pyjwt
from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel

from ..auth import get_jwt_secret
from ..database import db_get_user_rbac, get_db
from ..crypto import encrypt_text

router = APIRouter(prefix="/llm", tags=["LLM"])


# ── Auth helpers ──────────────────────────────────────────────────────────────

def _get_calling_user(request: Request) -> dict:
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing bearer token.")
    raw = auth[len("Bearer "):].strip()
    try:
        payload = pyjwt.decode(raw, get_jwt_secret(), algorithms=["HS256"])
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid or expired token.")
    if payload.get("type") != "access":
        raise HTTPException(status_code=401, detail="Expected access token.")
    user = db_get_user_rbac(payload["sub"])
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    if not user.get("is_active", True):
        raise HTTPException(status_code=403, detail="Account is deactivated.")
    return user


def _require_admin(request: Request) -> dict:
    user = _get_calling_user(request)
    if "admin" not in user.get("roles", []):
        raise HTTPException(status_code=403, detail="Admin access required.")
    return user


# ── Pydantic models ───────────────────────────────────────────────────────────

class LLMConfigUpdate(BaseModel):
    provider: str = "none"
    ollama_base_url: str = "http://localhost:11434"
    ollama_model: str = "llama3.2"
    anthropic_model: str = "claude-3-5-haiku-20241022"
    anthropic_api_key: Optional[str] = None  # None means "keep existing"
    fallback_threshold: float = 0.5
    confidence_score: float = 0.8
    timeout_seconds: int = 30
    max_tokens: int = 2048
    ocr_language: str = "eng"


# ── Endpoints ─────────────────────────────────────────────────────────────────

@router.get("/config")
async def get_llm_config(request: Request):
    """Return current LLM settings.  API key is masked as '••••••'."""
    _get_calling_user(request)  # any authenticated user can read
    with get_db() as conn:
        row = conn.execute(
            "SELECT provider, ollama_base_url, ollama_model, anthropic_model, "
            "anthropic_api_key_enc, fallback_threshold, confidence_score, "
            "timeout_seconds, max_tokens, updated_at, updated_by, ocr_language "
            "FROM llm_settings WHERE id=1"
        ).fetchone()
    if row is None:
        raise HTTPException(status_code=500, detail="llm_settings table not initialised.")
    api_key_saved = bool(row[4])
    return {
        "provider":           row[0],
        "ollama_base_url":    row[1],
        "ollama_model":       row[2],
        "anthropic_model":    row[3],
        "anthropic_api_key":  "\u2022\u2022\u2022\u2022\u2022\u2022 saved" if api_key_saved else "",
        "api_key_saved":      api_key_saved,
        "fallback_threshold": row[5],
        "confidence_score":   row[6],
        "timeout_seconds":    row[7],
        "max_tokens":         row[8],
        "updated_at":         row[9],
        "updated_by":         row[10],
        "ocr_language":       row[11] if row[11] else "eng",
    }


@router.put("/config")
async def update_llm_config(body: LLMConfigUpdate, request: Request):
    """Save LLM settings.  Encrypts the API key before storing."""
    user = _require_admin(request)

    # Validate provider value
    if body.provider not in ("none", "ollama", "claude"):
        raise HTTPException(status_code=422, detail="provider must be 'none', 'ollama', or 'claude'.")

    with get_db() as conn:
        # Determine encrypted API key
        if body.anthropic_api_key is not None and body.anthropic_api_key.strip():
            api_key_enc = encrypt_text(body.anthropic_api_key.strip())
        else:
            # Keep existing value if caller sent None / empty
            existing = conn.execute(
                "SELECT anthropic_api_key_enc FROM llm_settings WHERE id=1"
            ).fetchone()
            api_key_enc = existing[0] if existing else ""

        conn.execute(
            """
            UPDATE llm_settings SET
                provider              = ?,
                ollama_base_url       = ?,
                ollama_model          = ?,
                anthropic_model       = ?,
                anthropic_api_key_enc = ?,
                fallback_threshold    = ?,
                confidence_score      = ?,
                timeout_seconds       = ?,
                max_tokens            = ?,
                updated_at            = ?,
                updated_by            = ?,
                ocr_language          = ?
            WHERE id = 1
            """,
            (
                body.provider,
                body.ollama_base_url.rstrip("/"),
                body.ollama_model,
                body.anthropic_model,
                api_key_enc,
                body.fallback_threshold,
                body.confidence_score,
                body.timeout_seconds,
                body.max_tokens,
                datetime.datetime.now(datetime.timezone.utc).isoformat(),
                user.get("username", "unknown"),
                body.ocr_language or "eng",
            ),
        )

    # Bust the in-process config cache so the next extraction picks up new values
    from ..postprocessing.llm_extractor import invalidate_config_cache
    invalidate_config_cache()

    return {"ok": True}


@router.post("/test")
async def test_llm_connection(request: Request):
    """Test the configured LLM connection.  Returns latency and model name."""
    _require_admin(request)
    from ..postprocessing.llm_extractor import test_connection
    result = test_connection()
    if not result.get("ok"):
        raise HTTPException(status_code=502, detail=result.get("error", "Connection failed"))
    return result


@router.get("/models")
async def list_ollama_models_endpoint(
    request: Request,
    base_url: Optional[str] = Query(default=None, description="Override Ollama base URL (e.g. unsaved form value)"),
):
    """Return list of model names available in the configured Ollama instance.

    Pass ?base_url= to probe a specific URL without saving it first.
    """
    _get_calling_user(request)
    from ..postprocessing.llm_extractor import list_ollama_models as _list_models, get_config
    # Without an explicit base_url, require the DB provider to be "ollama"
    if not base_url:
        cfg = get_config()
        if cfg["provider"] != "ollama":
            return {"models": []}
    try:
        models = _list_models(base_url=base_url or None)
        return {"models": models}
    except Exception as exc:
        raise HTTPException(status_code=502, detail=str(exc))


@router.post("/extract/{doc_id}")
async def reextract_with_llm(doc_id: str, request: Request):
    """Re-run LLM extraction on a stored document and update its results."""
    _require_admin(request)

    from ..postprocessing.llm_extractor import llm_extract_fields, is_available
    if not is_available():
        raise HTTPException(status_code=400, detail="No LLM provider configured.")

    # Load document text and schema from the database
    with get_db() as conn:
        doc = conn.execute(
            "SELECT document_type, extracted_text, schema_id FROM documents WHERE id = ?",
            (doc_id,),
        ).fetchone()
        if doc is None:
            raise HTTPException(status_code=404, detail="Document not found.")
        document_type = doc[0] or "unknown"
        text = doc[1] or ""
        schema_id = doc[2]

        schema: dict = {}
        if schema_id:
            schema_row = conn.execute(
                "SELECT schema_data FROM schemas WHERE id = ?", (schema_id,)
            ).fetchone()
            if schema_row:
                import json
                try:
                    schema = json.loads(schema_row[0]) if schema_row[0] else {}
                except Exception:
                    schema = {}

    if not text:
        raise HTTPException(status_code=422, detail="Document has no extracted text to process.")

    results = llm_extract_fields(text, schema, document_type)
    return {"doc_id": doc_id, "extracted": results, "field_count": len(results)}
