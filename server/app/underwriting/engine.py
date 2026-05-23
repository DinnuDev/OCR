"""
Underwriting orchestrator.

Flow:
  1. Score risk from extracted document fields.
  2. Evaluate appetite rules (may force DECLINE or REFER).
  3. Run bureau lookups (async, optional).
  4. Bureau hits with positive results force REFER.
  5. Score-based decision:
       0–39  → APPROVE
       40–64 → REFER
       65–100 → DECLINE
  6. Compute indicative premium (simplified rate-on-line).
"""
from __future__ import annotations

from typing import List, Optional

from .bureau import run_all_bureau_lookups
from .models import (
    BureauHit,
    Decision,
    UnderwritingRequest,
    UnderwritingResponse,
)
from .rules import evaluate_appetite_rules
from .scoring import calculate_risk_score


# ── Premium indication ─────────────────────────────────────────────────────────

def _estimate_premium(tiv: float, risk_score: float) -> Optional[float]:
    """Very rough rate-on-line indication.  Not actuarially sound.

    Base rate: 0.50% of TIV.  Risk loading: up to 2× for score 100.
    Returns None if TIV is zero or unknown.
    """
    if tiv <= 0:
        return None
    base_rate = 0.005
    loading = 1.0 + (risk_score / 100.0)
    return round(tiv * base_rate * loading, 2)


def _score_to_provisional_decision(score: float) -> Decision:
    if score < 40:
        return Decision.APPROVE
    if score < 65:
        return Decision.REFER
    return Decision.DECLINE


# ── Main entry point ──────────────────────────────────────────────────────────

async def run_underwriting(
    req: UnderwritingRequest,
    rules: Optional[List] = None,
) -> UnderwritingResponse:
    """Execute the full underwriting pipeline and return a decision.

    *rules* is an optional list of AppetiteRule objects to use instead of the
    module-level DEFAULT_RULES (passed by the route handler to apply
    tenant-specific rules loaded from the database).
    """
    fields = req.extracted_fields

    # 1. Risk score
    risk_score, risk_factors = calculate_risk_score(fields)

    # 2. Appetite rules (use tenant-specific rules when provided)
    rule_decision, penalty, reason_codes = (
        evaluate_appetite_rules(fields, rules=rules, line_of_business=req.line_of_business)
        if req.appetite_rules_enabled
        else (None, 0.0, [])
    )

    # Apply penalty from soft rules to score
    adjusted_score = min(risk_score + penalty, 100.0)

    # 3. Bureau lookups
    bureau_hits: List[BureauHit] = []
    if req.bureau_lookups:
        bureau_hits = await run_all_bureau_lookups(req.applicant_name, fields)

    # 4. Bureau escalation — any positive hit → at least REFER
    bureau_decision: Optional[Decision] = None
    for hit in bureau_hits:
        if hit.hit:
            bureau_decision = Decision.REFER
            reason_codes.append(f"BUREAU_HIT_{hit.source.upper()}")

    # 5. Final decision: hard rule override > bureau escalation > score-based
    _priority = {Decision.DECLINE: 2, Decision.REFER: 1, Decision.APPROVE: 0}
    score_decision = _score_to_provisional_decision(adjusted_score)

    candidates = [d for d in [rule_decision, bureau_decision, score_decision] if d is not None]
    final_decision = max(candidates, key=lambda d: _priority[d])

    # 6. Premium indication
    try:
        tiv_str = str(fields.get("insured_value") or fields.get("tiv") or "0")
        tiv = float(tiv_str.replace(",", "").replace("$", "").strip())
    except (ValueError, TypeError):
        tiv = 0.0
    premium = _estimate_premium(tiv, adjusted_score)

    # Conditions for REFER decisions
    conditions: list[str] = []
    if final_decision == Decision.REFER:
        conditions = [
            "Senior underwriter review required",
            "Additional documentation may be requested",
        ]
        if tiv > 10_000_000:
            conditions.append("Engineering inspection required for accounts over $10M TIV")

    notes = f"Risk score: {adjusted_score:.1f}/100 (pre-penalty: {risk_score:.1f})"
    if penalty > 0:
        notes += f" | Score penalty applied: +{penalty:.1f}"

    return UnderwritingResponse(
        document_id=req.document_id,
        decision=final_decision,
        reason_codes=list(dict.fromkeys(reason_codes)),  # deduplicate, preserve order
        risk_score=adjusted_score,
        risk_factors=risk_factors,
        bureau_hits=bureau_hits,
        conditions=conditions,
        premium_indication=premium,
        notes=notes,
    )
