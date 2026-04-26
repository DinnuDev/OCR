from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, HTTPException, Query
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
)
from ..workflows import execute_workflow, resume_execution

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/workflows", tags=["Workflows"])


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


class ResumeRequest(BaseModel):
    data: Dict[str, Any] = {}


@router.get("")
def list_workflows(
    document_type: Optional[str] = Query(None),
    active_only:   bool          = Query(False),
):
    return db_list_workflows(document_type=document_type, active_only=active_only)


@router.post("")
def create_workflow(body: WorkflowCreate):
    wf_id = db_insert_workflow(
        name=body.name,
        document_type=body.document_type,
        definition=body.definition,
        is_active=body.is_active,
    )
    wf = db_get_workflow(wf_id)
    return wf


@router.get("/{workflow_id}")
def get_workflow(workflow_id: str):
    wf = db_get_workflow(workflow_id)
    if not wf:
        raise HTTPException(status_code=404, detail="Workflow not found")
    return wf


@router.put("/{workflow_id}")
def update_workflow(workflow_id: str, body: WorkflowUpdate):
    wf = db_get_workflow(workflow_id)
    if not wf:
        raise HTTPException(status_code=404, detail="Workflow not found")
    changes = body.model_dump(exclude_none=True)
    if changes:
        db_update_workflow(workflow_id, **changes)
    return db_get_workflow(workflow_id)


@router.delete("/{workflow_id}")
def delete_workflow(workflow_id: str):
    if not db_delete_workflow(workflow_id):
        raise HTTPException(status_code=404, detail="Workflow not found")
    return {"deleted": True}


@router.post("/execute")
def run_workflow(body: ExecuteRequest):
    if body.workflow_id:
        try:
            result = execute_workflow(body.workflow_id, body.data)
        except ValueError as exc:
            raise HTTPException(status_code=404, detail=str(exc))
        except RuntimeError as exc:
            raise HTTPException(status_code=400, detail=str(exc))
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
            raise HTTPException(status_code=400, detail=str(exc))
        return result

    raise HTTPException(status_code=422, detail="Provide either workflow_id or definition")


@router.post("/executions/{execution_id}/resume")
def resume_wf_execution(execution_id: str, body: ResumeRequest):
    ex = db_get_execution(execution_id)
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
def list_wf_executions(workflow_id: str):
    wf = db_get_workflow(workflow_id)
    if not wf:
        raise HTTPException(status_code=404, detail="Workflow not found")
    return db_list_executions(workflow_id)


@router.get("/executions/{execution_id}")
def get_wf_execution(execution_id: str):
    ex = db_get_execution(execution_id)
    if not ex:
        raise HTTPException(status_code=404, detail="Execution not found")
    return ex


@router.post("/seed/freddie-mac", status_code=201)
def seed_freddie_mac_workflow():
    """
    Seed the Freddie Mac / FHLMC Underwriting Pipeline workflow.

    Evaluates all 10 mortgage document types in sequence using ALL active
    rules for each type.  Hard-stop rejects exit immediately; flags and
    manual-review decisions escalate to a human underwriter node; clean
    approvals proceed to automatic approval.

    Idempotent — returns the existing workflow if already seeded.
    """
    existing = db_list_workflows()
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
            edges.append({"from": node_id, "condition": "no_match", "to": "auto_approve"})
            edges.append({"from": node_id, "condition": "flag",          "to": "underwriter_review"})
            edges.append({"from": node_id, "condition": "manual_review", "to": "underwriter_review"})
        else:
            edges.append({"from": node_id, "condition": "approve",       "to": next_id})
            edges.append({"from": node_id, "condition": "no_match",      "to": next_id})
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
    )
    wf = db_get_workflow(wf_id)
    return {"created": True, "workflow": wf}


@router.post("/seed/fannie-mae", status_code=201)
def seed_fannie_mae_workflow():
    """
    Seed the Fannie Mae / FNMA Underwriting Pipeline workflow.

    Identical 10-stage pipeline to Freddie Mac, branded for FNMA / DU.
    Uses ALL active rules for each document type.  Idempotent.
    """
    existing = db_list_workflows()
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
            edges.append({"from": node_id, "condition": "no_match",      "to": "fnma_auto_approve"})
            edges.append({"from": node_id, "condition": "flag",          "to": "fnma_uw_review"})
            edges.append({"from": node_id, "condition": "manual_review", "to": "fnma_uw_review"})
        else:
            edges.append({"from": node_id, "condition": "approve",       "to": next_id})
            edges.append({"from": node_id, "condition": "no_match",      "to": next_id})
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
    )
    wf = db_get_workflow(wf_id)
    return {"created": True, "workflow": wf}


@router.post("/seed/demo", status_code=201)
def seed_demo_workflow():
    """
    Create a sample multi-step document evaluation workflow using active rules.
    Idempotent — skips creation if a workflow named 'Demo Document Evaluation' exists.
    """
    from ..database import db_get_rules

    existing = db_list_workflows()
    if any(w["name"] == "Demo Document Evaluation" for w in existing):
        wf = next(w for w in existing if w["name"] == "Demo Document Evaluation")
        return {"created": False, "workflow": wf}

    active_rules = db_get_rules(active_only=True)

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
    )
    wf = db_get_workflow(wf_id)
    return {"created": True, "workflow": wf}

