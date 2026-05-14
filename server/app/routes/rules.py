"""
Rule management routes.

Endpoints
---------
GET    /rules                          List rules (filtered by doc_type / active)
POST   /rules                          Create a rule
GET    /rules/{rule_id}                Get a single rule
PUT    /rules/{rule_id}                Update a rule (bumps version, invalidates cache)
DELETE /rules/{rule_id}                Hard-delete a rule
PATCH  /rules/{rule_id}/toggle         Toggle is_active
DELETE /rules/doctype/{doc_type}       Soft-delete all rules for a doc type → recycle bin
GET    /rules/bin                      List soft-deleted rules (recycle bin)
POST   /rules/bin/{doc_type}/restore   Restore a doc type from recycle bin
DELETE /rules/bin/{doc_type}           Permanently purge a doc type from recycle bin
POST   /rules/test                     Test rules against extracted fields
POST   /rules/seed/guidelines          Seed Fannie Mae / Freddie Mac guidelines
POST   /rules/seed/1003                Seed demo rules for the 1003 mortgage form (legacy)
POST   /rules/cache/invalidate         Manually invalidate compiled-rule cache
"""
from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, field_validator

from ..database import (
    db_delete_rule,
    db_get_deleted_rules,
    db_get_rule,
    db_get_rules,
    db_insert_rule,
    db_purge_by_doctype,
    db_restore_by_doctype,
    db_soft_delete_by_doctype,
    db_update_rule,
)
from ..rules import RuleEngine, evaluate_rules, compile_rules, resolve_conflicts
from ..rules.validator import validate_conditions, validate_rule
from ..tenants import require_tenant_id

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/rules", tags=["Rules"])

_engine = RuleEngine()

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

@router.get("")
async def list_rules(
    request: Request,
    document_type: Optional[str] = Query(None),
    active_only: bool = Query(False),
    tenant_id: str = Depends(require_tenant_id),
):
    """List rules, optionally filtered by document_type and/or active status."""
    rules = db_get_rules(document_type=document_type, active_only=active_only, tenant_id=tenant_id)
    return {"rules": rules, "count": len(rules)}

@router.post("", status_code=201)
async def create_rule(
    request: Request,
    body: RuleCreate,
    tenant_id: str = Depends(require_tenant_id),
):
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
        tenant_id=tenant_id,
    )
    _engine.invalidate(body.document_type)
    rule = db_get_rule(rule_id, tenant_id)
    logger.info("Created rule %s (%s)", rule_id, body.name)
    return rule

@router.delete("/doctype/{doc_type}")
async def soft_delete_doctype(
    request: Request,
    doc_type: str,
    tenant_id: str = Depends(require_tenant_id),
):
    """Move all active rules for a document type into the recycle bin (soft-delete)."""
    count = db_soft_delete_by_doctype(doc_type, tenant_id)
    _engine.invalidate(doc_type)
    return {"doc_type": doc_type, "soft_deleted": count}

@router.get("/bin")
async def get_recycle_bin(
    request: Request,
    doc_type: Optional[str] = Query(None, alias="doc_type"),
    tenant_id: str = Depends(require_tenant_id),
):
    """Return soft-deleted rules grouped by document type."""
    rules = db_get_deleted_rules(document_type=doc_type, tenant_id=tenant_id)
    grouped: Dict[str, List[dict]] = {}
    for r in rules:
        grouped.setdefault(r["document_type"], []).append(r)
    return {"rules": rules, "count": len(rules), "by_doc_type": grouped}

@router.post("/bin/{doc_type}/restore")
async def restore_doctype(
    request: Request,
    doc_type: str,
    tenant_id: str = Depends(require_tenant_id),
):
    """Restore all soft-deleted rules for a document type from the recycle bin."""
    count = db_restore_by_doctype(doc_type, tenant_id)
    if count == 0:
        raise HTTPException(status_code=404, detail=f"No deleted rules found for '{doc_type}'")
    _engine.invalidate(doc_type)
    return {"doc_type": doc_type, "restored": count}

@router.delete("/bin/{doc_type}")
async def purge_doctype(
    request: Request,
    doc_type: str,
    tenant_id: str = Depends(require_tenant_id),
):
    """Permanently delete all soft-deleted rules for a document type from the DB."""
    count = db_purge_by_doctype(doc_type, tenant_id)
    if count == 0:
        raise HTTPException(status_code=404, detail=f"No deleted rules found for '{doc_type}'")
    return {"doc_type": doc_type, "purged": count}

@router.get("/{rule_id}")
async def get_rule(
    request: Request,
    rule_id: str,
    tenant_id: str = Depends(require_tenant_id),
):
    """Fetch a single rule by ID."""
    rule = db_get_rule(rule_id, tenant_id)
    if rule is None:
        raise HTTPException(status_code=404, detail="Rule not found")
    return rule

@router.put("/{rule_id}")
async def update_rule(
    request: Request,
    rule_id: str,
    body: RuleUpdate,
    tenant_id: str = Depends(require_tenant_id),
):
    """Update a rule.  Only supplied fields are modified; version is auto-bumped."""
    existing = db_get_rule(rule_id, tenant_id)
    if existing is None:
        raise HTTPException(status_code=404, detail="Rule not found")

    updates = {k: v for k, v in body.model_dump().items() if v is not None}
    if not updates:
        return existing  

    if "conditions" in updates:
        try:
            validate_conditions(updates["conditions"])
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc))

    db_update_rule(rule_id, tenant_id, **updates)
    _engine.invalidate(existing["document_type"])
    if "document_type" in updates:
        _engine.invalidate(updates["document_type"])

    rule = db_get_rule(rule_id, tenant_id)
    logger.info("Updated rule %s", rule_id)
    return rule

@router.delete("/{rule_id}", status_code=204)
async def delete_rule(
    request: Request,
    rule_id: str,
    tenant_id: str = Depends(require_tenant_id),
):
    """Permanently delete a rule."""
    existing = db_get_rule(rule_id, tenant_id)
    if existing is None:
        raise HTTPException(status_code=404, detail="Rule not found")
    db_delete_rule(rule_id, tenant_id)
    _engine.invalidate(existing["document_type"])
    logger.info("Deleted rule %s", rule_id)

@router.patch("/{rule_id}/toggle")
async def toggle_rule(
    request: Request,
    rule_id: str,
    tenant_id: str = Depends(require_tenant_id),
):
    """Flip the is_active flag on a rule."""
    rule = db_get_rule(rule_id, tenant_id)
    if rule is None:
        raise HTTPException(status_code=404, detail="Rule not found")
    new_state = not rule["is_active"]
    db_update_rule(rule_id, tenant_id, is_active=new_state)
    _engine.invalidate(rule["document_type"])
    return {"rule_id": rule_id, "is_active": new_state}

@router.post("/test")
async def test_rules(
    request: Request,
    body: TestRulesRequest,
    tenant_id: str = Depends(require_tenant_id),
):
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
        tenant_id=tenant_id,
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
async def invalidate_cache(
    request: Request,
    document_type: Optional[str] = Query(None),
    tenant_id: str = Depends(require_tenant_id),
):
    """Manually flush the compiled-rule cache (for all or one document type)."""
    _engine.invalidate(document_type)
    return {"invalidated": document_type or "ALL"}

import json as _json_lib
import pathlib as _pathlib

_GUIDELINES_DATA_DIR = _pathlib.Path(__file__).parent.parent.parent / "data"

def _load_guidelines_schemas() -> dict:
    """Load document-type field schemas from JSON."""
    fp = _GUIDELINES_DATA_DIR / "guidelines_schemas.json"
    return _json_lib.loads(fp.read_text(encoding="utf-8"))

def _load_guidelines_rules() -> dict:
    """Load FNMA/FHLMC underwriting rules from JSON."""
    fp = _GUIDELINES_DATA_DIR / "guidelines_rules.json"
    return _json_lib.loads(fp.read_text(encoding="utf-8"))

@router.post("/seed/guidelines", status_code=201)
async def seed_guidelines(
    request: Request,
    tenant_id: str = Depends(require_tenant_id),
):
    """
    Seed Fannie Mae / Freddie Mac guideline rules and schemas for all standard
    mortgage document types.  Reads from server/data/guidelines_schemas.json and
    server/data/guidelines_rules.json — edit those files to customise the data.

    Idempotent: rules and schemas with existing names are skipped.
    Returns a breakdown by document type.
    """
    from ..database import get_db, db_upsert_schema
    from datetime import datetime, timezone

    now = datetime.now(timezone.utc).isoformat()

    guidelines_schemas = _load_guidelines_schemas()
    guidelines_rules   = _load_guidelines_rules()

    
    for doc_type, schema_obj in guidelines_schemas.items():
        try:
            db_upsert_schema(doc_type, _json_lib.dumps(schema_obj), tenant_id)
        except Exception as exc:
            logger.warning("Could not upsert schema for %s: %s", doc_type, exc)

    
    total_created = 0
    total_skipped = 0
    by_doc_type: dict[str, dict] = {}

    for doc_type, rule_list in guidelines_rules.items():
        existing_names = {r["name"] for r in db_get_rules(document_type=doc_type, tenant_id=tenant_id)}
        created_ids = []
        skipped = 0
        for rule_def in rule_list:
            if rule_def["name"] in existing_names:
                skipped += 1
                continue
            try:
                rule_id = db_insert_rule(
                    name=rule_def["name"],
                    document_type=doc_type,
                    conditions=rule_def["conditions"],
                    actions=rule_def["actions"],
                    priority=rule_def["priority"],
                    is_active=True,
                    tenant_id=tenant_id,
                )
                created_ids.append(rule_id)
            except Exception as exc:
                logger.error(
                    "Failed to insert rule '%s' for %s: %s",
                    rule_def["name"], doc_type, exc,
                )
        _engine.invalidate(doc_type)
        total_created += len(created_ids)
        total_skipped += skipped
        by_doc_type[doc_type] = {"created": len(created_ids), "skipped": skipped}
        logger.info(
            "Seeded %d guidelines rule(s) for %s (%d skipped)",
            len(created_ids), doc_type, skipped,
        )

    return {
        "created_count": total_created,
        "skipped_count": total_skipped,
        "by_doc_type": by_doc_type,
    }

@router.post("/seed/1003", status_code=201)
async def seed_1003_demo(
    request: Request,
    tenant_id: str = Depends(require_tenant_id),
):
    """
    Legacy endpoint: seed demo rules for the 1003 form only.
    Prefer POST /rules/seed/guidelines for the complete set.
    """
    result = await seed_guidelines(request=request, tenant_id=tenant_id)
    doc_data = result.get("by_doc_type", {}).get("1003", {})
    return {
        "created_count": doc_data.get("created", 0),
        "skipped_count": doc_data.get("skipped", 0),
        "rule_ids": [],
    }

