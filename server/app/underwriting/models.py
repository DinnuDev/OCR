"""
Pydantic models for the underwriting engine.
"""
from __future__ import annotations

from enum import Enum
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class Decision(str, Enum):
    APPROVE = "approve"
    REFER   = "refer"
    DECLINE = "decline"


class BureauHit(BaseModel):
    source: str                  # e.g. "iso_claimsearch", "lexisnexis", "clue"
    hit: bool
    summary: str = ""
    raw: Optional[Dict[str, Any]] = None


class RiskFactor(BaseModel):
    name: str
    value: Any
    weight: float
    score: float                 # 0–100, higher = riskier
    note: str = ""


class UnderwritingRequest(BaseModel):
    document_id: str
    applicant_name: Optional[str] = None
    line_of_business: str = "commercial_property"
    extracted_fields: Dict[str, Any] = Field(default_factory=dict)
    # Optional overrides for testing
    bureau_lookups: bool = True
    appetite_rules_enabled: bool = True


class UnderwritingResponse(BaseModel):
    document_id: str
    decision: Decision
    reason_codes: List[str] = Field(default_factory=list)
    risk_score: float           # 0–100
    risk_factors: List[RiskFactor] = Field(default_factory=list)
    bureau_hits: List[BureauHit] = Field(default_factory=list)
    conditions: List[str] = Field(default_factory=list)  # for "refer"
    premium_indication: Optional[float] = None           # USD, None = not calculated
    notes: str = ""


class AppetiteRule(BaseModel):
    id: str
    description: str
    line_of_business: str = "*"   # "*" matches any LOB
    condition_field: str
    operator: str                 # gt, lt, eq, ne, contains, not_contains, in, not_in
    threshold: Any
    decision_override: Optional[Decision] = None  # hard stop
    score_penalty: float = 0.0
    reason_code: str = ""
    is_active: bool = True
