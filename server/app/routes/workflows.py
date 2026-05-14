from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from pydantic import BaseModel, field_validator

from ..database import (
    db_delete_workflow,
    db_get_execution,
    db_get_workflow,
    db_insert_workflow,
    db_list_executions,
    db_list_workflows,
    db_update_workflow,
    db_insert_execution,
    db_update_execution,
    db_insert_notification,
    db_list_notifications,
)
from ..workflows import execute_workflow, resume_execution
from ..tenants import require_tenant_id

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/workflows", tags=["Workflows"])

try:
    from ..metrics import workflow_execution_total as _wf_counter
except Exception:
    _wf_counter = None  # type: ignore[assignment]


def _record_wf_execution(workflow_name: str, status: str) -> None:
    """Best-effort record of a workflow execution outcome to Prometheus."""
    if _wf_counter is not None:
        try:
            _wf_counter.labels(workflow_name=workflow_name or "unknown", status=status).inc()
        except Exception:
            pass


class WorkflowCreate(BaseModel):
    name:          str
    document_type: str = ""
    definition:    Dict[str, Any] = {}
    is_active:     bool = True

    @field_validator("name")
    @classmethod
    def _name_not_empty(cls, v):
        if not v.strip():
            raise ValueError("name must not be empty")
        return v


class WorkflowUpdate(BaseModel):
    name:          Optional[str] = None
    document_type: Optional[str] = None
    definition:    Optional[Dict[str, Any]] = None
    is_active:     Optional[bool] = None


class ExecuteRequest(BaseModel):
    workflow_id: Optional[str] = None
    definition:  Optional[Dict[str, Any]] = None
    data:        Dict[str, Any] = {}
    username:    Optional[str] = None   # for notification creation


class ResumeRequest(BaseModel):
    data: Dict[str, Any] = {}


@router.get("")
def list_workflows(
    request: Request,
    document_type: Optional[str] = Query(None),
    active_only:   bool          = Query(False),
    tenant_id: str = Depends(require_tenant_id),
):
    return db_list_workflows(document_type=document_type, active_only=active_only, tenant_id=tenant_id)


@router.post("")
def create_workflow(
    request: Request,
    body: WorkflowCreate,
    tenant_id: str = Depends(require_tenant_id),
):
    wf_id = db_insert_workflow(
        name=body.name,
        document_type=body.document_type,
        definition=body.definition,
        is_active=body.is_active,
        tenant_id=tenant_id,
    )
    wf = db_get_workflow(wf_id, tenant_id)
    return wf


@router.get("/{workflow_id}")
def get_workflow(
    request: Request,
    workflow_id: str,
    tenant_id: str = Depends(require_tenant_id),
):
    wf = db_get_workflow(workflow_id, tenant_id)
    if not wf:
        raise HTTPException(status_code=404, detail="Workflow not found")
    return wf


@router.put("/{workflow_id}")
def update_workflow(
    request: Request,
    workflow_id: str,
    body: WorkflowUpdate,
    tenant_id: str = Depends(require_tenant_id),
):
    wf = db_get_workflow(workflow_id, tenant_id)
    if not wf:
        raise HTTPException(status_code=404, detail="Workflow not found")
    changes = body.model_dump(exclude_none=True)
    if changes:
        db_update_workflow(workflow_id, tenant_id, **changes)
    return db_get_workflow(workflow_id, tenant_id)


@router.delete("/{workflow_id}")
def delete_workflow(
    request: Request,
    workflow_id: str,
    tenant_id: str = Depends(require_tenant_id),
):
    if not db_delete_workflow(workflow_id, tenant_id):
        raise HTTPException(status_code=404, detail="Workflow not found")
    return {"deleted": True}


@router.post("/execute")
def run_workflow(
    request: Request,
    body: ExecuteRequest,
    tenant_id: str = Depends(require_tenant_id),
):
    if body.workflow_id:
        try:
            result = execute_workflow(body.workflow_id, body.data)
        except ValueError as exc:
            raise HTTPException(status_code=404, detail=str(exc))
        except RuntimeError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
        # Persist notification if caller supplied username
        wf = db_get_workflow(body.workflow_id, tenant_id)
        wf_name = wf["name"] if wf else body.workflow_id
        verdict = result.get("final_result") or result.get("status") or "completed"
        exec_status = "completed" if verdict in ("approved", "completed") else "failed"
        _record_wf_execution(wf_name, exec_status)
        if body.username:
            notif_type = "success" if exec_status == "completed" else "error"
            ex_id = result.get("execution_id") or result.get("id")
            try:
                db_insert_notification(
                    username=body.username,
                    title=f'Workflow "{wf_name}" executed',
                    message=f"Result: {verdict}",
                    notif_type=notif_type,
                    link_type="workflow_execution",
                    link_id=f"{body.workflow_id}:{ex_id}" if ex_id else body.workflow_id,
                    tenant_id=tenant_id,
                )
            except Exception:
                pass
        return result

    if body.definition:
        import uuid as _uuid
        from ..database import _now
        inline_id = "_inline_" + _uuid.uuid4().hex
        ex_id = db_insert_execution(inline_id, body.data)
        db_update_execution(ex_id, status="running")
        try:
            from ..workflows.engine import _run
            fake_wf = {
                "id":            inline_id,
                "name":          "inline",
                "document_type": "",
                "definition":    body.definition,
                "is_active":     True,
            }
            result = _run(fake_wf, body.data, ex_id)
        except Exception as exc:
            db_update_execution(ex_id, status="failed", error=str(exc))
            _record_wf_execution("inline", "failed")
            raise HTTPException(status_code=400, detail=str(exc))
        _record_wf_execution("inline", "completed")
        return result

    raise HTTPException(status_code=422, detail="Provide either workflow_id or definition")


@router.post("/executions/{execution_id}/resume")
def resume_wf_execution(
    request: Request,
    execution_id: str,
    body: ResumeRequest,
    tenant_id: str = Depends(require_tenant_id),
):
    ex = db_get_execution(execution_id, tenant_id)
    if not ex:
        raise HTTPException(status_code=404, detail="Execution not found")
    try:
        result = resume_execution(execution_id, body.data or None)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    except RuntimeError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return result


@router.get("/{workflow_id}/executions")
def list_wf_executions(
    request: Request,
    workflow_id: str,
    tenant_id: str = Depends(require_tenant_id),
):
    wf = db_get_workflow(workflow_id, tenant_id)
    if not wf:
        raise HTTPException(status_code=404, detail="Workflow not found")
    return db_list_executions(workflow_id, tenant_id)


@router.get("/executions/{execution_id}")
def get_wf_execution(
    request: Request,
    execution_id: str,
    tenant_id: str = Depends(require_tenant_id),
):
    ex = db_get_execution(execution_id, tenant_id)
    if not ex:
        raise HTTPException(status_code=404, detail="Execution not found")
    return ex


@router.post("/seed/freddie-mac", status_code=201)
def seed_freddie_mac_workflow(
    request: Request,
    tenant_id: str = Depends(require_tenant_id),
):
    """
    Seed the Freddie Mac / FHLMC Underwriting Pipeline workflow.

    Evaluates all 10 mortgage document types in sequence using ALL active
    rules for each type.  Hard-stop rejects exit immediately; flags and
    manual-review decisions escalate to a human underwriter node; clean
    approvals proceed to automatic approval.

    Idempotent — returns the existing workflow if already seeded.
    """
    existing = db_list_workflows(tenant_id=tenant_id)
    if any(w["name"] == "Freddie Mac Underwriting Pipeline" for w in existing):
        wf = next(w for w in existing if w["name"] == "Freddie Mac Underwriting Pipeline")
        return {"created": False, "workflow": wf}

    DOC_SEQUENCE = [
        ("1003",           "Loan Application (1003)",       260,  60),
        ("1004",           "Appraisal Report (1004)",       260, 200),
        ("1005",           "Verification of Employment",    260, 340),
        ("1006",           "Verification of Deposit",       260, 480),
        ("W-2",            "W-2 Income Verification",       260, 620),
        ("Pay Stub",       "Pay Stub Review",               260, 760),
        ("Bank Statement", "Bank Statement Review",         260, 900),
        ("1040",           "Tax Return (1040)",             260,1040),
        ("4506-C",         "IRS Transcript (4506-C)",       260,1180),
        ("1008",           "Loan Transmittal (1008)",       260,1320),
    ]

    nodes = []
    edges = []

    for i, (doc_type, label, x, y) in enumerate(DOC_SEQUENCE):
        node_id = f"eval_{doc_type.lower().replace(' ', '_').replace('-', '_')}"
        nodes.append({
            "id":            node_id,
            "type":          "doc_type_eval",
            "document_type": doc_type,
            "label":         label,
            "position":      {"x": x, "y": y},
        })

        is_last = (i == len(DOC_SEQUENCE) - 1)
        next_id = f"eval_{DOC_SEQUENCE[i + 1][0].lower().replace(' ', '_').replace('-', '_')}" if not is_last else None

        edges.append({"from": node_id, "condition": "reject", "to": "hard_decline"})

        if is_last:
            edges.append({"from": node_id, "condition": "approve",  "to": "auto_approve"})
            edges.append({"from": node_id, "condition": "no_match", "to": "underwriter_review"})
            edges.append({"from": node_id, "condition": "flag",          "to": "underwriter_review"})
            edges.append({"from": node_id, "condition": "manual_review", "to": "underwriter_review"})
        else:
            edges.append({"from": node_id, "condition": "approve",       "to": next_id})
            edges.append({"from": node_id, "condition": "no_match",      "to": "underwriter_review"})
            edges.append({"from": node_id, "condition": "flag",          "to": next_id})
            edges.append({"from": node_id, "condition": "manual_review", "to": next_id})

    nodes += [
        {
            "id":       "underwriter_review",
            "type":     "human",
            "label":    "Underwriter Manual Review",
            "position": {"x": 620, "y": 700},
        },
        {
            "id":     "auto_approve",
            "type":   "action",
            "label":  "Record: System Approved",
            "action": {"type": "set_field", "field": "uw_decision", "value": "approved"},
            "position": {"x": -140, "y": 700},
        },
        {
            "id":     "hard_decline",
            "type":   "action",
            "label":  "Record: Hard Decline",
            "action": {"type": "set_field", "field": "uw_decision", "value": "declined"},
            "position": {"x": 980, "y": 700},
        },
        {
            "id":     "uw_approved",
            "type":   "action",
            "label":  "Record: UW Approved",
            "action": {"type": "set_field", "field": "uw_decision", "value": "approved_after_review"},
            "position": {"x": 620, "y": 900},
        },
        {
            "id":     "uw_declined",
            "type":   "action",
            "label":  "Record: UW Declined",
            "action": {"type": "set_field", "field": "uw_decision", "value": "declined_after_review"},
            "position": {"x": 980, "y": 900},
        },
        {"id": "end_approved",         "type": "end", "label": "Loan Approved",           "result": "approved",                "position": {"x": -140, "y": 1060}},
        {"id": "end_approved_uw",      "type": "end", "label": "Approved After Review",   "result": "approved_after_review",   "position": {"x":  620, "y": 1060}},
        {"id": "end_declined",         "type": "end", "label": "Loan Declined",           "result": "declined",                "position": {"x":  980, "y": 1060}},
    ]

    edges += [
        {"from": "auto_approve",       "to": "end_approved"},
        {"from": "hard_decline",       "to": "end_declined"},
        {"from": "underwriter_review", "condition": "approved", "to": "uw_approved"},
        {"from": "underwriter_review", "condition": "rejected", "to": "uw_declined"},
        {"from": "uw_approved",        "to": "end_approved_uw"},
        {"from": "uw_declined",        "to": "end_declined"},
    ]

    first_node_id = f"eval_{DOC_SEQUENCE[0][0].lower().replace(' ', '_').replace('-', '_')}"
    definition = {"start_node": first_node_id, "nodes": nodes, "edges": edges}

    wf_id = db_insert_workflow(
        name="Freddie Mac Underwriting Pipeline",
        document_type="1003",
        definition=definition,
        is_active=True,
        tenant_id=tenant_id,
    )
    wf = db_get_workflow(wf_id, tenant_id)
    return {"created": True, "workflow": wf}


@router.post("/seed/fannie-mae", status_code=201)
def seed_fannie_mae_workflow(
    request: Request,
    tenant_id: str = Depends(require_tenant_id),
):
    """
    Seed the Fannie Mae / FNMA Underwriting Pipeline workflow.

    Identical 10-stage pipeline to Freddie Mac, branded for FNMA / DU.
    Uses ALL active rules for each document type.  Idempotent.
    """
    existing = db_list_workflows(tenant_id=tenant_id)
    if any(w["name"] == "Fannie Mae Underwriting Pipeline" for w in existing):
        wf = next(w for w in existing if w["name"] == "Fannie Mae Underwriting Pipeline")
        return {"created": False, "workflow": wf}

    DOC_SEQUENCE = [
        ("1003",           "Loan Application (1003)",       260,  60),
        ("1004",           "Appraisal Report (1004)",       260, 200),
        ("1005",           "Verification of Employment",    260, 340),
        ("1006",           "Verification of Deposit",       260, 480),
        ("W-2",            "W-2 Income Verification",       260, 620),
        ("Pay Stub",       "Pay Stub Review",               260, 760),
        ("Bank Statement", "Bank Statement Review",         260, 900),
        ("1040",           "Tax Return (1040)",             260,1040),
        ("4506-C",         "IRS Transcript (4506-C)",       260,1180),
        ("1008",           "Loan Transmittal (1008)",       260,1320),
    ]

    nodes = []
    edges = []

    for i, (doc_type, label, x, y) in enumerate(DOC_SEQUENCE):
        node_id = f"fnma_{doc_type.lower().replace(' ', '_').replace('-', '_')}"
        nodes.append({
            "id":            node_id,
            "type":          "doc_type_eval",
            "document_type": doc_type,
            "label":         label,
            "position":      {"x": x, "y": y},
        })

        is_last = (i == len(DOC_SEQUENCE) - 1)
        next_id = f"fnma_{DOC_SEQUENCE[i + 1][0].lower().replace(' ', '_').replace('-', '_')}" if not is_last else None

        edges.append({"from": node_id, "condition": "reject", "to": "fnma_hard_decline"})

        if is_last:
            edges.append({"from": node_id, "condition": "approve",       "to": "fnma_auto_approve"})
            edges.append({"from": node_id, "condition": "no_match",      "to": "fnma_uw_review"})
            edges.append({"from": node_id, "condition": "flag",          "to": "fnma_uw_review"})
            edges.append({"from": node_id, "condition": "manual_review", "to": "fnma_uw_review"})
        else:
            edges.append({"from": node_id, "condition": "approve",       "to": next_id})
            edges.append({"from": node_id, "condition": "no_match",      "to": "fnma_uw_review"})
            edges.append({"from": node_id, "condition": "flag",          "to": next_id})
            edges.append({"from": node_id, "condition": "manual_review", "to": next_id})

    nodes += [
        {"id": "fnma_uw_review",    "type": "human",  "label": "DU/Underwriter Review",         "position": {"x":  620, "y": 700}},
        {"id": "fnma_auto_approve", "type": "action", "label": "Record: DU Approve/Eligible",
         "action": {"type": "set_field", "field": "uw_decision", "value": "approved"},         "position": {"x": -140, "y": 700}},
        {"id": "fnma_hard_decline", "type": "action", "label": "Record: DU Ineligible",
         "action": {"type": "set_field", "field": "uw_decision", "value": "declined"},         "position": {"x":  980, "y": 700}},
        {"id": "fnma_uw_approved",  "type": "action", "label": "Record: UW Approved",
         "action": {"type": "set_field", "field": "uw_decision", "value": "approved_after_review"}, "position": {"x": 620, "y": 900}},
        {"id": "fnma_uw_declined",  "type": "action", "label": "Record: UW Declined",
         "action": {"type": "set_field", "field": "uw_decision", "value": "declined_after_review"}, "position": {"x": 980, "y": 900}},
        {"id": "fnma_end_approved",    "type": "end", "label": "Loan Approved",         "result": "approved",                "position": {"x": -140, "y": 1060}},
        {"id": "fnma_end_approved_uw", "type": "end", "label": "Approved After Review", "result": "approved_after_review",   "position": {"x":  620, "y": 1060}},
        {"id": "fnma_end_declined",    "type": "end", "label": "Loan Declined",         "result": "declined",                "position": {"x":  980, "y": 1060}},
    ]

    edges += [
        {"from": "fnma_auto_approve", "to": "fnma_end_approved"},
        {"from": "fnma_hard_decline", "to": "fnma_end_declined"},
        {"from": "fnma_uw_review", "condition": "approved", "to": "fnma_uw_approved"},
        {"from": "fnma_uw_review", "condition": "rejected", "to": "fnma_uw_declined"},
        {"from": "fnma_uw_approved", "to": "fnma_end_approved_uw"},
        {"from": "fnma_uw_declined", "to": "fnma_end_declined"},
    ]

    first_node_id = f"fnma_{DOC_SEQUENCE[0][0].lower().replace(' ', '_').replace('-', '_')}"
    definition = {"start_node": first_node_id, "nodes": nodes, "edges": edges}

    wf_id = db_insert_workflow(
        name="Fannie Mae Underwriting Pipeline",
        document_type="1003",
        definition=definition,
        is_active=True,
        tenant_id=tenant_id,
    )
    wf = db_get_workflow(wf_id, tenant_id)
    return {"created": True, "workflow": wf}


@router.post("/seed/demo", status_code=201)
def seed_demo_workflow(
    request: Request,
    tenant_id: str = Depends(require_tenant_id),
):
    """
    Create a sample multi-step document evaluation workflow using active rules.
    Idempotent — skips creation if a workflow named 'Demo Document Evaluation' exists.
    """
    from ..database import db_get_rules

    existing = db_list_workflows(tenant_id=tenant_id)
    if any(w["name"] == "Demo Document Evaluation" for w in existing):
        wf = next(w for w in existing if w["name"] == "Demo Document Evaluation")
        return {"created": False, "workflow": wf}

    active_rules = db_get_rules(active_only=True, tenant_id=tenant_id)

    nodes = []
    edges = []

    if active_rules:
        rule1 = active_rules[0]
        rule2 = active_rules[1] if len(active_rules) > 1 else None

        nodes = [
            {
                "id": "check_primary",
                "type": "rule",
                "label": f"Check: {rule1['name']}",
                "rule_id": rule1["id"],
                "position": {"x": 260, "y": 60},
            },
        ]
        if rule2:
            nodes.append({
                "id": "check_secondary",
                "type": "rule",
                "label": f"Check: {rule2['name']}",
                "rule_id": rule2["id"],
                "position": {"x": 260, "y": 200},
            })
            edges += [
                {"from": "check_primary",   "condition": "approve",  "to": "check_secondary"},
                {"from": "check_primary",   "condition": "no_match", "to": "log_reject"},
                {"from": "check_primary",   "condition": "reject",   "to": "log_reject"},
                {"from": "check_secondary", "condition": "approve",  "to": "human_review"},
                {"from": "check_secondary", "condition": "no_match", "to": "log_reject"},
                {"from": "check_secondary", "condition": "reject",   "to": "log_reject"},
            ]
        else:
            edges += [
                {"from": "check_primary", "condition": "approve",  "to": "human_review"},
                {"from": "check_primary", "condition": "no_match", "to": "log_reject"},
                {"from": "check_primary", "condition": "reject",   "to": "log_reject"},
            ]
    else:
        nodes = [
            {
                "id": "income_check",
                "type": "decision",
                "label": "Income ≥ 50,000",
                "condition": {"all": [{"field": "annual_income", "operator": "greater_than", "value": 50000}]},
                "position": {"x": 260, "y": 60},
            },
        ]
        edges = [
            {"from": "income_check", "condition": "true",  "to": "human_review"},
            {"from": "income_check", "condition": "false", "to": "log_reject"},
        ]

    nodes += [
        {
            "id": "human_review",
            "type": "human",
            "label": "Awaiting Human Review",
            "position": {"x": 80, "y": 360},
        },
        {
            "id": "log_approve",
            "type": "action",
            "label": "Flag: Approved",
            "action": {"type": "set_field", "field": "decision", "value": "approved"},
            "position": {"x": 80, "y": 500},
        },
        {
            "id": "log_reject",
            "type": "action",
            "label": "Flag: Rejected",
            "action": {"type": "set_field", "field": "decision", "value": "rejected"},
            "position": {"x": 440, "y": 360},
        },
        {
            "id": "end_approved",
            "type": "end",
            "label": "Approved",
            "result": "approved",
            "position": {"x": 80, "y": 640},
        },
        {
            "id": "end_rejected",
            "type": "end",
            "label": "Rejected",
            "result": "rejected",
            "position": {"x": 440, "y": 500},
        },
    ]

    edges += [
        {"from": "human_review", "condition": "approved", "to": "log_approve"},
        {"from": "human_review", "condition": "rejected", "to": "log_reject"},
        {"from": "log_approve",  "to": "end_approved"},
        {"from": "log_reject",   "to": "end_rejected"},
    ]

    first_node = nodes[0]["id"]
    definition = {"start_node": first_node, "nodes": nodes, "edges": edges}

    doc_type = active_rules[0]["document_type"] if active_rules else ""
    wf_id = db_insert_workflow(
        name="Demo Document Evaluation",
        document_type=doc_type,
        definition=definition,
        is_active=True,
        tenant_id=tenant_id,
    )
    wf = db_get_workflow(wf_id, tenant_id)
    return {"created": True, "workflow": wf}


# ─── Resume Evaluation Pipeline ──────────────────────────────────────────────

_HAS_SKILLS = {
    "any": [
        {"field": "programming_languages", "operator": ">", "value": ""},
        {"field": "skills",                "operator": ">", "value": ""},
        {"field": "frameworks_and_tools",  "operator": ">", "value": ""},
    ]
}
_ADV_EDU = {
    "any": [
        {"field": "education_level", "operator": "contains", "value": "master"},
        {"field": "education_level", "operator": "contains", "value": "phd"},
        {"field": "education_level", "operator": "contains", "value": "doctorate"},
        {"field": "education_level", "operator": "contains", "value": "doctor"},
        {"field": "education_level", "operator": "contains", "value": "mba"},
        {"field": "degree",          "operator": "contains", "value": "master"},
        {"field": "degree",          "operator": "contains", "value": "phd"},
        {"field": "degree",          "operator": "contains", "value": "m.s"},
        {"field": "degree",          "operator": "contains", "value": "m.tech"},
        {"field": "degree",          "operator": "contains", "value": "mba"},
    ]
}
_HAS_DEGREE = {
    "any": [
        {"field": "education_level", "operator": "contains", "value": "bachelor"},
        {"field": "education_level", "operator": "contains", "value": "master"},
        {"field": "education_level", "operator": "contains", "value": "phd"},
        {"field": "education_level", "operator": "contains", "value": "graduate"},
        {"field": "education_level", "operator": "contains", "value": "degree"},
        {"field": "education_level", "operator": "contains", "value": "engineer"},
        {"field": "degree",          "operator": "contains", "value": "bachelor"},
        {"field": "degree",          "operator": "contains", "value": "b.s"},
        {"field": "degree",          "operator": "contains", "value": "b.e"},
        {"field": "degree",          "operator": "contains", "value": "b.tech"},
        {"field": "degree",          "operator": "contains", "value": "master"},
        {"field": "degree",          "operator": "contains", "value": "m.s"},
        {"field": "degree",          "operator": "contains", "value": "m.tech"},
        {"field": "degree",          "operator": "contains", "value": "mba"},
        {"field": "degree",          "operator": "contains", "value": "phd"},
    ]
}
_HAS_ANY_EDU = {
    "any": [
        {"field": "education_level", "operator": ">", "value": ""},
        {"field": "degree",          "operator": ">", "value": ""},
        {"field": "university",      "operator": ">", "value": ""},
    ]
}
_HAS_CERTS = {
    "all": [{"field": "certifications", "operator": ">", "value": ""}]
}


@router.post("/seed/resume", status_code=201)
def seed_resume_workflow(
    request: Request,
    tenant_id: str = Depends(require_tenant_id),
):
    """
    Seed the Resume Evaluation Pipeline and upsert the 'resume' schema.

    Decision tree grades resumes as:
      Strong Candidate   → approved
      Qualified          → approved_after_review
      Needs Review       → manual_review
      Entry Level        → flag
      Insufficient Data  → pending

    Idempotent — returns the existing workflow if already seeded.
    """
    import json as _json
    from ..routes.postprocess import _RESUME_SCHEMA
    from ..database import db_upsert_schema

    db_upsert_schema("resume", _json.dumps(_RESUME_SCHEMA, indent=2, ensure_ascii=False), tenant_id)

    existing = db_list_workflows(tenant_id=tenant_id)
    if any(w["name"] == "Resume Evaluation Pipeline" for w in existing):
        wf = next(w for w in existing if w["name"] == "Resume Evaluation Pipeline")
        return {"created": False, "workflow": wf}

    nodes = [
        # Gate 1: Senior (5+ years)?
        {
            "id": "exp_senior_gate", "type": "decision",
            "label": "5+ Years Experience?",
            "condition": {"all": [{"field": "years_of_experience", "operator": ">=", "value": 5}]},
            "position": {"x": 260, "y": 60},
        },
        # Gate 2: Mid-level (2+ years)?
        {
            "id": "exp_mid_gate", "type": "decision",
            "label": "2+ Years Experience?",
            "condition": {"all": [{"field": "years_of_experience", "operator": ">=", "value": 2}]},
            "position": {"x": 260, "y": 220},
        },
        # Senior: Advanced degree?
        {
            "id": "senior_advedu", "type": "decision",
            "label": "Advanced Degree (Masters / PhD / MBA)?",
            "condition": _ADV_EDU,
            "position": {"x": 640, "y": 220},
        },
        # Senior + AdvEdu: technical skills?
        {
            "id": "senior_advedu_skills", "type": "decision",
            "label": "Technical Skills Listed?",
            "condition": _HAS_SKILLS,
            "position": {"x": 880, "y": 380},
        },
        # Senior + AdvEdu + Skills: certifications?
        {
            "id": "senior_cert_gate", "type": "decision",
            "label": "Professional Certifications?",
            "condition": _HAS_CERTS,
            "position": {"x": 880, "y": 540},
        },
        # Senior + basic/no edu: technical skills?
        {
            "id": "senior_noedu_skills", "type": "decision",
            "label": "Technical Skills Listed?",
            "condition": _HAS_SKILLS,
            "position": {"x": 640, "y": 380},
        },
        # Mid: Bachelors+?
        {
            "id": "mid_degree_gate", "type": "decision",
            "label": "Bachelors Degree or Higher?",
            "condition": _HAS_DEGREE,
            "position": {"x": 260, "y": 380},
        },
        # Mid + Degree: skills?
        {
            "id": "mid_degree_skills", "type": "decision",
            "label": "Technical Skills Listed?",
            "condition": _HAS_SKILLS,
            "position": {"x": 400, "y": 540},
        },
        # Mid + No Degree: skills?
        {
            "id": "mid_nodegree_skills", "type": "decision",
            "label": "Technical Skills Listed?",
            "condition": _HAS_SKILLS,
            "position": {"x": 100, "y": 540},
        },
        # Entry: any education?
        {
            "id": "entry_edu_gate", "type": "decision",
            "label": "Any Education Listed?",
            "condition": _HAS_ANY_EDU,
            "position": {"x": -100, "y": 380},
        },
        # Entry + Edu: skills?
        {
            "id": "entry_skills_gate", "type": "decision",
            "label": "Technical Skills Listed?",
            "condition": _HAS_SKILLS,
            "position": {"x": -100, "y": 540},
        },
        # Action nodes
        {
            "id": "act_strong", "type": "action",
            "label": "Grade: Strong Candidate",
            "action": {"type": "set_field", "field": "evaluation_grade", "value": "strong_candidate"},
            "position": {"x": 880, "y": 700},
        },
        {
            "id": "act_qualified", "type": "action",
            "label": "Grade: Qualified",
            "action": {"type": "set_field", "field": "evaluation_grade", "value": "qualified"},
            "position": {"x": 540, "y": 700},
        },
        {
            "id": "act_review", "type": "action",
            "label": "Grade: Needs Review",
            "action": {"type": "set_field", "field": "evaluation_grade", "value": "needs_review"},
            "position": {"x": 200, "y": 700},
        },
        {
            "id": "act_entry", "type": "action",
            "label": "Grade: Entry Level",
            "action": {"type": "set_field", "field": "evaluation_grade", "value": "entry_level"},
            "position": {"x": -100, "y": 700},
        },
        {
            "id": "act_no_data", "type": "action",
            "label": "Grade: Insufficient Data",
            "action": {"type": "set_field", "field": "evaluation_grade", "value": "insufficient_data"},
            "position": {"x": -380, "y": 540},
        },
        # End nodes
        {"id": "end_strong",   "type": "end", "label": "Strong Candidate",              "result": "approved",              "position": {"x":  880, "y": 860}},
        {"id": "end_qualified","type": "end", "label": "Qualified Candidate",            "result": "approved_after_review", "position": {"x":  540, "y": 860}},
        {"id": "end_review",   "type": "end", "label": "Needs Further Evaluation",       "result": "manual_review",         "position": {"x":  200, "y": 860}},
        {"id": "end_entry",    "type": "end", "label": "Entry Level / Limited Match",    "result": "flag",                  "position": {"x": -100, "y": 860}},
        {"id": "end_no_data",  "type": "end", "label": "Insufficient Data to Evaluate",  "result": "pending",               "position": {"x": -380, "y": 700}},
    ]

    edges = [
        # exp_senior_gate
        {"from": "exp_senior_gate",      "condition": "true",  "to": "senior_advedu"},
        {"from": "exp_senior_gate",      "condition": "false", "to": "exp_mid_gate"},
        # exp_mid_gate
        {"from": "exp_mid_gate",         "condition": "true",  "to": "mid_degree_gate"},
        {"from": "exp_mid_gate",         "condition": "false", "to": "entry_edu_gate"},
        # senior_advedu
        {"from": "senior_advedu",        "condition": "true",  "to": "senior_advedu_skills"},
        {"from": "senior_advedu",        "condition": "false", "to": "senior_noedu_skills"},
        # senior_advedu_skills
        {"from": "senior_advedu_skills", "condition": "true",  "to": "senior_cert_gate"},
        {"from": "senior_advedu_skills", "condition": "false", "to": "act_qualified"},
        # senior_cert_gate
        {"from": "senior_cert_gate",     "condition": "true",  "to": "act_strong"},
        {"from": "senior_cert_gate",     "condition": "false", "to": "act_qualified"},
        # senior_noedu_skills
        {"from": "senior_noedu_skills",  "condition": "true",  "to": "act_qualified"},
        {"from": "senior_noedu_skills",  "condition": "false", "to": "act_review"},
        # mid_degree_gate
        {"from": "mid_degree_gate",      "condition": "true",  "to": "mid_degree_skills"},
        {"from": "mid_degree_gate",      "condition": "false", "to": "mid_nodegree_skills"},
        # mid_degree_skills
        {"from": "mid_degree_skills",    "condition": "true",  "to": "act_qualified"},
        {"from": "mid_degree_skills",    "condition": "false", "to": "act_review"},
        # mid_nodegree_skills
        {"from": "mid_nodegree_skills",  "condition": "true",  "to": "act_review"},
        {"from": "mid_nodegree_skills",  "condition": "false", "to": "act_entry"},
        # entry_edu_gate
        {"from": "entry_edu_gate",       "condition": "true",  "to": "entry_skills_gate"},
        {"from": "entry_edu_gate",       "condition": "false", "to": "act_no_data"},
        # entry_skills_gate
        {"from": "entry_skills_gate",    "condition": "true",  "to": "act_review"},
        {"from": "entry_skills_gate",    "condition": "false", "to": "act_entry"},
        # Actions → Ends
        {"from": "act_strong",           "to": "end_strong"},
        {"from": "act_qualified",        "to": "end_qualified"},
        {"from": "act_review",           "to": "end_review"},
        {"from": "act_entry",            "to": "end_entry"},
        {"from": "act_no_data",          "to": "end_no_data"},
    ]

    definition = {"start_node": "exp_senior_gate", "nodes": nodes, "edges": edges}

    wf_id = db_insert_workflow(
        name="Resume Evaluation Pipeline",
        document_type="resume",
        definition=definition,
        is_active=True,
        tenant_id=tenant_id,
    )
    wf = db_get_workflow(wf_id, tenant_id)
    return {"created": True, "workflow": wf}
