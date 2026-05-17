"""
Underwriting decision engine routes.

Endpoints
─────────
POST /underwriting/evaluate         Run full UW pipeline on a document
GET  /underwriting/appetite-rules   List active appetite rules
POST /underwriting/appetite-rules   Create a new appetite rule
PATCH /underwriting/appetite-rules/{rule_id}  Enable/disable a rule
DELETE /underwriting/appetite-rules/{rule_id} Remove an appetite rule
GET  /underwriting/decisions/{doc_id}  Retrieve a stored decision
"""
from __future__ import annotations

import json
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request

from ..audit_log import db_insert_audit_log
from ..database import db_get_rules, db_insert_rule, db_update_rule, db_delete_rule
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

_UW_DOC_TYPE = "underwriting"


# ── DB ↔ AppetiteRule helpers ─────────────────────────────────────────────────

def _rule_to_db(rule: AppetiteRule) -> dict:
    """Serialize an AppetiteRule to columns for the rules table."""
    return {
        "name": rule.id,          # use the friendly id as the name
        "document_type": _UW_DOC_TYPE,
        "conditions": {
            "appetite_id":       rule.id,
            "description":       rule.description,
            "condition_field":   rule.condition_field,
            "operator":          rule.operator,
            "threshold":         rule.threshold,
            "line_of_business":  rule.line_of_business,
        },
        "actions": {
            "decision_override": rule.decision_override,
            "score_penalty":     rule.score_penalty,
            "reason_code":       rule.reason_code,
        },
        "priority": 100,
        "is_active": rule.is_active,
    }


def _db_to_rule(db_row: dict) -> AppetiteRule:
    """Deserialize a rules table row to an AppetiteRule."""
    c = db_row.get("conditions") or {}
    a = db_row.get("actions") or {}
    override_raw = a.get("decision_override")
    override: Optional[Decision] = None
    if override_raw:
        try:
            override = Decision(override_raw)
        except ValueError:
            override = None
    return AppetiteRule(
        id=c.get("appetite_id", db_row["id"]),
        description=c.get("description", db_row.get("name", "")),
        line_of_business=c.get("line_of_business", "*"),
        condition_field=c.get("condition_field", ""),
        operator=c.get("operator", "eq"),
        threshold=c.get("threshold", ""),
        decision_override=override,
        score_penalty=float(a.get("score_penalty", 0.0)),
        reason_code=a.get("reason_code", ""),
        is_active=bool(db_row.get("is_active", True)),
    )


def _tenant_rules(tenant_id: str) -> List[AppetiteRule]:
    """Load appetite rules for a tenant, seeding defaults if the table is empty."""
    rows = db_get_rules(document_type=_UW_DOC_TYPE, tenant_id=tenant_id)
    if not rows:
        # Seed defaults on first access
        for default in DEFAULT_RULES:
            d = _rule_to_db(default)
            db_insert_rule(
                name=d["name"],
                document_type=d["document_type"],
                conditions=d["conditions"],
                actions=d["actions"],
                priority=d["priority"],
                is_active=d["is_active"],
                tenant_id=tenant_id,
            )
        rows = db_get_rules(document_type=_UW_DOC_TYPE, tenant_id=tenant_id)
    return [_db_to_rule(r) for r in rows]


def _find_db_id(appetite_id: str, tenant_id: str) -> Optional[str]:
    """Return the DB row id for an AppetiteRule given its friendly appetite_id."""
    rows = db_get_rules(document_type=_UW_DOC_TYPE, tenant_id=tenant_id)
    for row in rows:
        c = row.get("conditions") or {}
        if c.get("appetite_id") == appetite_id:
            return row["id"]
    return None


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
    result = await run_underwriting(req, rules=_tenant_rules(tenant_id))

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
    existing = _find_db_id(rule.id, tenant_id)
    if existing:
        raise HTTPException(status_code=409, detail=f"Rule '{rule.id}' already exists.")
    d = _rule_to_db(rule)
    db_insert_rule(
        name=d["name"],
        document_type=d["document_type"],
        conditions=d["conditions"],
        actions=d["actions"],
        priority=d["priority"],
        is_active=d["is_active"],
        tenant_id=tenant_id,
    )
    return rule


@router.patch("/appetite-rules/{rule_id}", response_model=AppetiteRule)
async def toggle_appetite_rule(
    rule_id: str,
    request: Request,
    tenant_id: str = Depends(require_tenant_id),
):
    """Toggle a rule's is_active flag."""
    db_id = _find_db_id(rule_id, tenant_id)
    if not db_id:
        raise HTTPException(status_code=404, detail=f"Rule '{rule_id}' not found.")
    # Load current state
    rules = _tenant_rules(tenant_id)
    current = next((r for r in rules if r.id == rule_id), None)
    if not current:
        raise HTTPException(status_code=404, detail=f"Rule '{rule_id}' not found.")
    new_active = not current.is_active
    db_update_rule(db_id, tenant_id, is_active=new_active)
    current.is_active = new_active
    return current


@router.delete("/appetite-rules/{rule_id}", status_code=204)
async def delete_appetite_rule(
    rule_id: str,
    request: Request,
    tenant_id: str = Depends(require_tenant_id),
):
    """Remove an appetite rule."""
    db_id = _find_db_id(rule_id, tenant_id)
    if not db_id:
        raise HTTPException(status_code=404, detail=f"Rule '{rule_id}' not found.")
    db_delete_rule(db_id, tenant_id)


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
