"""
Underwriting decision engine routes.

Endpoints
─────────
POST /underwriting/evaluate         Run full UW pipeline on a document
GET  /underwriting/appetite-rules   List active appetite rules
POST /underwriting/appetite-rules   Create a new appetite rule
PATCH /underwriting/appetite-rules/{rule_id}  Enable/disable a rule
GET  /underwriting/decisions/{doc_id}  Retrieve a stored decision
"""
from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request

from ..audit_log import db_insert_audit_log
from ..tenants import require_tenant_id
from ..underwriting.engine import run_underwriting
from ..underwriting.models import (
    AppetiteRule,
    Decision,
    UnderwritingRequest,
    UnderwritingResponse,
)
from ..underwriting.rules import DEFAULT_RULES

router = APIRouter(prefix="/underwriting", tags=["Underwriting"])

# ── In-process rule store (tenant-keyed).
# TODO: persist rules in the `rules` table with document_type="underwriting".
_rule_store: Dict[str, List[AppetiteRule]] = {}


def _tenant_rules(tenant_id: str) -> List[AppetiteRule]:
    if tenant_id not in _rule_store:
        _rule_store[tenant_id] = [r.model_copy() for r in DEFAULT_RULES]
    return _rule_store[tenant_id]


# ── Evaluate ──────────────────────────────────────────────────────────────────

@router.post("/evaluate", response_model=UnderwritingResponse)
async def evaluate_document(
    req: UnderwritingRequest,
    request: Request,
    tenant_id: str = Depends(require_tenant_id),
):
    """Run the underwriting decision pipeline on a document.

    Pass ``extracted_fields`` with the OCR-extracted key/value pairs.  If the
    document has already been processed by the OCR pipeline, you can retrieve
    the fields from ``GET /document/{id}`` and pass them here.
    """
    # Override rules with tenant-specific set (future: pass to engine directly)
    _tenant_rules(tenant_id)

    result = await run_underwriting(req)

    # Audit log
    try:
        db_insert_audit_log(
            action="underwriting_evaluate",
            resource=req.document_id,
            username=getattr(request.state, "username", "api"),
            details=json.dumps({
                "decision": result.decision,
                "risk_score": result.risk_score,
                "reason_codes": result.reason_codes,
            }),
        )
    except Exception:
        pass

    return result


# ── Appetite rules CRUD ───────────────────────────────────────────────────────

@router.get("/appetite-rules", response_model=List[AppetiteRule])
async def list_appetite_rules(
    request: Request,
    tenant_id: str = Depends(require_tenant_id),
):
    """Return the active appetite rules for this tenant."""
    return _tenant_rules(tenant_id)


@router.post("/appetite-rules", response_model=AppetiteRule, status_code=201)
async def create_appetite_rule(
    rule: AppetiteRule,
    request: Request,
    tenant_id: str = Depends(require_tenant_id),
):
    """Add a new appetite rule for this tenant."""
    rules = _tenant_rules(tenant_id)
    # Enforce unique ID
    if any(r.id == rule.id for r in rules):
        raise HTTPException(status_code=409, detail=f"Rule '{rule.id}' already exists.")
    rules.append(rule)
    return rule


@router.patch("/appetite-rules/{rule_id}", response_model=AppetiteRule)
async def toggle_appetite_rule(
    rule_id: str,
    request: Request,
    tenant_id: str = Depends(require_tenant_id),
):
    """Toggle a rule's is_active flag."""
    rules = _tenant_rules(tenant_id)
    for rule in rules:
        if rule.id == rule_id:
            rule.is_active = not rule.is_active
            return rule
    raise HTTPException(status_code=404, detail=f"Rule '{rule_id}' not found.")


@router.delete("/appetite-rules/{rule_id}", status_code=204)
async def delete_appetite_rule(
    rule_id: str,
    request: Request,
    tenant_id: str = Depends(require_tenant_id),
):
    """Remove an appetite rule."""
    rules = _tenant_rules(tenant_id)
    original_len = len(rules)
    _rule_store[tenant_id] = [r for r in rules if r.id != rule_id]
    if len(_rule_store[tenant_id]) == original_len:
        raise HTTPException(status_code=404, detail=f"Rule '{rule_id}' not found.")


# ── Decision lookup ───────────────────────────────────────────────────────────

@router.get("/decisions/{doc_id}")
async def get_decision_for_document(
    doc_id: str,
    request: Request,
    tenant_id: str = Depends(require_tenant_id),
):
    """Re-evaluate a document on demand.

    In a production implementation this endpoint should retrieve a stored
    decision from a persistent `underwriting_decisions` table.  For now it
    returns a prompt to call /evaluate with the document's extracted fields.
    """
    return {
        "document_id": doc_id,
        "message": (
            "To retrieve a decision, POST to /underwriting/evaluate with "
            "extracted_fields from GET /document/{id}.  Persistent decision "
            "storage will be added in a future migration."
        ),
    }
