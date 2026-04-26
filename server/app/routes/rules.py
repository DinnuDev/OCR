"""
Rule management routes.

Endpoints
---------
GET    /rules                     List rules (filtered by doc_type / active)
POST   /rules                     Create a rule
GET    /rules/{rule_id}           Get a single rule
PUT    /rules/{rule_id}           Update a rule (bumps version, invalidates cache)
DELETE /rules/{rule_id}           Delete a rule
PATCH  /rules/{rule_id}/toggle    Toggle is_active
POST   /rules/test                Test rules against extracted fields
POST   /rules/seed/1003           Seed demo rules for the 1003 mortgage form
POST   /rules/cache/invalidate    Manually invalidate compiled-rule cache
"""
from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, field_validator

from ..database import (
    db_delete_rule,
    db_get_rule,
    db_get_rules,
    db_insert_rule,
    db_update_rule,
)
from ..rules import RuleEngine, evaluate_rules, compile_rules, resolve_conflicts
from ..rules.validator import validate_conditions, validate_rule

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/rules", tags=["Rules"])

# Module-level engine instance (shared, thread-safe)
_engine = RuleEngine()


# ── Request / Response models ──────────────────────────────────────────────────

class RuleCreate(BaseModel):
    name:          str
    document_type: str
    conditions:    Dict[str, Any]
    actions:       Dict[str, Any]
    priority:      int = 100
    is_active:     bool = True

    @field_validator("conditions")
    @classmethod
    def _validate_conditions(cls, v):
        try:
            validate_conditions(v)
        except ValueError as exc:
            raise ValueError(str(exc)) from exc
        return v

    @field_validator("actions")
    @classmethod
    def _validate_actions(cls, v):
        if not v:
            raise ValueError("actions must not be empty")
        return v


class RuleUpdate(BaseModel):
    name:          Optional[str] = None
    document_type: Optional[str] = None
    conditions:    Optional[Dict[str, Any]] = None
    actions:       Optional[Dict[str, Any]] = None
    priority:      Optional[int] = None
    is_active:     Optional[bool] = None

    @field_validator("conditions")
    @classmethod
    def _validate_conditions(cls, v):
        if v is not None:
            try:
                validate_conditions(v)
            except ValueError as exc:
                raise ValueError(str(exc)) from exc
        return v


class TestRulesRequest(BaseModel):
    document_type: str
    extracted_fields: Dict[str, Any]
    mode: str = "FIRST_MATCH"
    conflict_strategy: str = "PRIORITY_BASED"


# ── Endpoints ──────────────────────────────────────────────────────────────────

@router.get("")
async def list_rules(
    document_type: Optional[str] = Query(None),
    active_only: bool = Query(False),
):
    """List rules, optionally filtered by document_type and/or active status."""
    rules = db_get_rules(document_type=document_type, active_only=active_only)
    return {"rules": rules, "count": len(rules)}


@router.post("", status_code=201)
async def create_rule(body: RuleCreate):
    """Create and persist a new rule."""
    try:
        validate_rule(body.model_dump())
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

    rule_id = db_insert_rule(
        name=body.name,
        document_type=body.document_type,
        conditions=body.conditions,
        actions=body.actions,
        priority=body.priority,
        is_active=body.is_active,
    )
    _engine.invalidate(body.document_type)
    rule = db_get_rule(rule_id)
    logger.info("Created rule %s (%s)", rule_id, body.name)
    return rule


@router.get("/{rule_id}")
async def get_rule(rule_id: str):
    """Fetch a single rule by ID."""
    rule = db_get_rule(rule_id)
    if rule is None:
        raise HTTPException(status_code=404, detail="Rule not found")
    return rule


@router.put("/{rule_id}")
async def update_rule(rule_id: str, body: RuleUpdate):
    """Update a rule.  Only supplied fields are modified; version is auto-bumped."""
    existing = db_get_rule(rule_id)
    if existing is None:
        raise HTTPException(status_code=404, detail="Rule not found")

    updates = {k: v for k, v in body.model_dump().items() if v is not None}
    if not updates:
        return existing  # nothing changed

    if "conditions" in updates:
        try:
            validate_conditions(updates["conditions"])
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc))

    db_update_rule(rule_id, **updates)
    _engine.invalidate(existing["document_type"])
    if "document_type" in updates:
        _engine.invalidate(updates["document_type"])

    rule = db_get_rule(rule_id)
    logger.info("Updated rule %s", rule_id)
    return rule


@router.delete("/{rule_id}", status_code=204)
async def delete_rule(rule_id: str):
    """Permanently delete a rule."""
    existing = db_get_rule(rule_id)
    if existing is None:
        raise HTTPException(status_code=404, detail="Rule not found")
    db_delete_rule(rule_id)
    _engine.invalidate(existing["document_type"])
    logger.info("Deleted rule %s", rule_id)


@router.patch("/{rule_id}/toggle")
async def toggle_rule(rule_id: str):
    """Flip the is_active flag on a rule."""
    rule = db_get_rule(rule_id)
    if rule is None:
        raise HTTPException(status_code=404, detail="Rule not found")
    new_state = not rule["is_active"]
    db_update_rule(rule_id, is_active=new_state)
    _engine.invalidate(rule["document_type"])
    return {"rule_id": rule_id, "is_active": new_state}


@router.post("/test")
async def test_rules(body: TestRulesRequest):
    """
    Evaluate rules for the given document type against supplied field values.

    Returns matched rules, final decision via conflict resolution, and
    full evaluation traces for every rule that ran.
    """
    if body.mode not in ("FIRST_MATCH", "ALL_MATCH"):
        raise HTTPException(
            status_code=422,
            detail=f"mode must be FIRST_MATCH or ALL_MATCH, got {body.mode!r}",
        )

    from ..rules.conflict import SUPPORTED_STRATEGIES
    if body.conflict_strategy not in SUPPORTED_STRATEGIES:
        raise HTTPException(
            status_code=422,
            detail=f"conflict_strategy must be one of {sorted(SUPPORTED_STRATEGIES)}",
        )

    raw_rules = db_get_rules(
        document_type=body.document_type,
        active_only=True,
    )

    eval_result = _engine.evaluate(
        document_type=body.document_type,
        data=body.extracted_fields,
        raw_rules=raw_rules,
        mode=body.mode,
    )

    matched = [r for r in eval_result["matched_rules"] if r.get("matched")]
    conflict = resolve_conflicts(matched, strategy=body.conflict_strategy)

    return {
        "document_type":        body.document_type,
        "mode":                 body.mode,
        "conflict_strategy":    body.conflict_strategy,
        "rules_evaluated":      len(eval_result["matched_rules"]),
        "matched_rule_count":   len(matched),
        "decision":             conflict.get("decision"),
        "winning_rule":         conflict.get("winning_rule"),
        "matched_rules":        eval_result["matched_rules"],
        "conflict_resolution":  conflict,
    }


@router.post("/cache/invalidate")
async def invalidate_cache(document_type: Optional[str] = Query(None)):
    """Manually flush the compiled-rule cache (for all or one document type)."""
    _engine.invalidate(document_type)
    return {"invalidated": document_type or "ALL"}


# ── 1003 Demo seed ─────────────────────────────────────────────────────────────

_SCHEMA_1003 = {
    "fields": {
        "borrower_name":     {"type": "string", "required": True,  "aliases": ["applicant", "borrower"]},
        "loan_amount":       {"type": "number", "required": True,  "aliases": ["loan amount", "principal"]},
        "annual_income":     {"type": "number", "required": True,  "aliases": ["income", "gross income"]},
        "credit_score":      {"type": "number", "required": True,  "aliases": ["fico", "credit score"]},
        "dti_ratio":         {"type": "number", "required": True,  "aliases": ["debt-to-income", "dti"]},
        "ltv_ratio":         {"type": "number", "required": True,  "aliases": ["loan-to-value", "ltv"]},
        "employment_status": {"type": "string", "required": True,  "aliases": ["employment", "job status"]},
        "loan_type":         {"type": "string", "required": False, "aliases": ["loan program"]},
        "property_type":     {"type": "string", "required": False, "aliases": ["property"]},
        "property_address":  {"type": "string", "required": False, "aliases": ["address"]},
    },
    "classifier_hints": ["1003", "uniform residential loan", "fannie mae", "freddie mac"],
}

_RULES_1003 = [
    {
        "name":      "Reject — Credit Score Below 580",
        "priority":  5,
        "actions":   {"decision": "reject"},
        "conditions": {"all": [{"field": "credit_score", "operator": "<", "value": "580"}]},
    },
    {
        "name":      "Reject — Unemployed Applicant",
        "priority":  6,
        "actions":   {"decision": "reject"},
        "conditions": {"all": [{"field": "employment_status", "operator": "==", "value": "unemployed"}]},
    },
    {
        "name":      "Manual Review — Fair Credit High DTI",
        "priority":  20,
        "actions":   {"decision": "manual_review"},
        "conditions": {
            "all": [
                {"field": "credit_score", "operator": "<",  "value": "660"},
                {"field": "dti_ratio",    "operator": ">",  "value": "0.43"},
            ],
        },
    },
    {
        "name":      "Flag — High LTV Conventional Loan",
        "priority":  30,
        "actions":   {"decision": "flag"},
        "conditions": {
            "all": [
                {"field": "ltv_ratio",  "operator": ">",  "value": "0.80"},
                {"field": "loan_type",  "operator": "==", "value": "conventional"},
            ],
        },
    },
    {
        "name":      "Manual Review — Jumbo Loan Low Credit",
        "priority":  40,
        "actions":   {"decision": "manual_review"},
        "conditions": {
            "all": [
                {"field": "loan_amount",  "operator": ">",  "value": "726200"},
                {"field": "credit_score", "operator": "<",  "value": "700"},
            ],
        },
    },
    {
        "name":      "Approve — Strong Application",
        "priority":  100,
        "actions":   {"decision": "approve"},
        "conditions": {
            "all": [
                {"field": "credit_score", "operator": ">=", "value": "700"},
                {"field": "dti_ratio",    "operator": "<=", "value": "0.36"},
            ],
        },
    },
]


@router.post("/seed/1003", status_code=201)
async def seed_1003_demo():
    """
    Seed demo rules for the 1003 Uniform Residential Loan Application form.

    Idempotent: rules with duplicate names are skipped.
    Also creates/updates the 1003 schema.
    """
    from ..database import db_upsert_schema  # may not exist; handled below
    from ..database import db_get_rules

    # Upsert schema
    try:
        import json as _json
        from ..database import get_db
        from datetime import datetime, timezone
        now = datetime.now(timezone.utc).isoformat()
        with get_db() as conn:
            conn.execute(
                "INSERT INTO schemas (doc_type, schema_data, updated_at) VALUES (?,?,?) "
                "ON CONFLICT(doc_type) DO UPDATE SET schema_data=excluded.schema_data, updated_at=excluded.updated_at",
                ["1003", _json.dumps(_SCHEMA_1003), now],
            )
    except Exception as exc:
        logger.warning("Could not upsert 1003 schema: %s", exc)

    # Insert missing rules
    existing_names = {r["name"] for r in db_get_rules(document_type="1003")}
    created = []
    for rule_def in _RULES_1003:
        if rule_def["name"] in existing_names:
            continue
        rule_id = db_insert_rule(
            name=rule_def["name"],
            document_type="1003",
            conditions=rule_def["conditions"],
            actions=rule_def["actions"],
            priority=rule_def["priority"],
            is_active=True,
        )
        created.append(rule_id)

    _engine.invalidate("1003")
    logger.info("Seeded %d 1003 demo rules", len(created))
    return {
        "created_count": len(created),
        "skipped_count": len(_RULES_1003) - len(created),
        "rule_ids": created,
    }
