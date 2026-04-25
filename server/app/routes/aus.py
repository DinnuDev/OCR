"""
AUS (Automated Upstream System) integration routes.

Endpoints sign payloads with HMAC-SHA256 so the receiving system can verify
authenticity.  Configure via environment variables:
  - AUS_API_KEY    — shared key used by both export (guard) and push (header)
  - HMAC_SECRET    — secret for HMAC-SHA256 payload signing
  - AUS_WEBHOOK_URL — target URL for the push endpoint
"""
import hashlib
import hmac
import json
import os
from datetime import datetime
from typing import Optional

import httpx
from fastapi import APIRouter, HTTPException
from fastapi.responses import JSONResponse

from ..storage import get_doc_or_404, load_documents, result_path
from ..crypto import decrypt_text

router = APIRouter(prefix="/documents")


# ── Shared helpers ────────────────────────────────────────────────────────────

def _build_payload(doc_id: str, doc: dict) -> dict:
    """Assemble the standard AUS export payload for a document."""
    rp = result_path(doc_id)
    ocr_preview = decrypt_text(rp.read_bytes())[:500] if rp.exists() else ""

    return {
        "document_id":     doc_id,
        "timestamp":       datetime.utcnow().isoformat() + "Z",
        "filename":        doc.get("name", ""),
        "extracted_fields": doc.get("extracted_fields", {}),
        "ocr_text_preview": ocr_preview,
        "confidence":      doc.get("ocr_confidence", 0.95),
        "document_type":   doc.get("type", "unknown"),
    }


def _sign(payload: dict) -> str:
    """Return a hex HMAC-SHA256 signature, or an empty string if no secret is set."""
    secret = os.getenv("HMAC_SECRET", "")
    if not secret:
        return ""
    serialised = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    return hmac.new(secret.encode(), serialised.encode(), hashlib.sha256).hexdigest()


# ── Routes ────────────────────────────────────────────────────────────────────

@router.get("/{doc_id}/export")
async def export_document(doc_id: str, x_api_key: Optional[str] = None):
    """
    Export a document's extracted fields as a signed JSON payload.

    Pass X-API-Key as a query parameter (or header via middleware).
    The endpoint only enforces the key when AUS_API_KEY is set.
    """
    expected_key = os.getenv("AUS_API_KEY", "")
    if expected_key and x_api_key != expected_key:
        raise HTTPException(status_code=401, detail="Invalid or missing API key")

    documents = load_documents()
    doc = get_doc_or_404(documents, doc_id)

    payload = _build_payload(doc_id, doc)
    return JSONResponse({"payload": payload, "signature": _sign(payload)})


@router.post("/{doc_id}/push-to-aus")
async def push_to_aus(doc_id: str):
    """
    Push a document's extracted data to the AUS intake endpoint.

    Requires AUS_WEBHOOK_URL to be set.  The request is signed when
    HMAC_SECRET is also present.
    """
    aus_url = os.getenv("AUS_WEBHOOK_URL", "")
    if not aus_url:
        raise HTTPException(
            status_code=400,
            detail="AUS_WEBHOOK_URL environment variable is not set",
        )

    documents = load_documents()
    doc = get_doc_or_404(documents, doc_id)

    payload = _build_payload(doc_id, doc)
    body = {"payload": payload, "signature": _sign(payload)}
    headers = {"X-API-Key": os.getenv("AUS_API_KEY", "")}

    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                f"{aus_url.rstrip('/')}/intake/ocr",
                json=body,
                headers=headers,
            )

        is_json = "application/json" in resp.headers.get("content-type", "")
        return {
            "status":       "pushed",
            "aus_status":   resp.status_code,
            "aus_response": resp.json() if is_json else resp.text,
        }
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Failed to push to AUS: {exc}")
