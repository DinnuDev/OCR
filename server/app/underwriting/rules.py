"""
Appetite rule evaluator.

Rules are stored in the database (rules table, document_type='underwriting')
and can also be seeded from the DEFAULT_RULES list below.

Each rule specifies a condition on an extracted field; if the condition is met
the rule either hard-stops (decision_override) or adds a score penalty.
"""
from __future__ import annotations

import json
import operator
from typing import Any, Dict, List, Optional, Tuple

from .models import AppetiteRule, Decision


# ── Default appetite rules (seeded on first run) ─────────────────────────────

DEFAULT_RULES: List[AppetiteRule] = [
    AppetiteRule(
        id="UW-001",
        description="Decline if prior losses > 5 in last 5 years",
        condition_field="prior_losses",
        operator="gt",
        threshold=5,
        decision_override=Decision.DECLINE,
        reason_code="EXCESS_LOSSES",
    ),
    AppetiteRule(
        id="UW-002",
        description="Decline if occupancy is cannabis",
        condition_field="occupancy",
        operator="contains",
        threshold="cannabis",
        decision_override=Decision.DECLINE,
        reason_code="PROHIBITED_OCCUPANCY",
    ),
    AppetiteRule(
        id="UW-003",
        description="Decline if occupancy is petroleum/chemical",
        condition_field="occupancy",
        operator="contains",
        threshold="petroleum",
        decision_override=Decision.DECLINE,
        reason_code="PROHIBITED_OCCUPANCY",
    ),
    AppetiteRule(
        id="UW-004",
        description="Refer if TIV > $50M",
        condition_field="insured_value",
        operator="gt",
        threshold=50_000_000,
        decision_override=Decision.REFER,
        reason_code="LARGE_ACCOUNT",
    ),
    AppetiteRule(
        id="UW-005",
        description="Refer if building age > 100 years",
        condition_field="year_built",
        operator="lt",
        threshold=1926,
        decision_override=Decision.REFER,
        reason_code="AGED_STRUCTURE",
    ),
    AppetiteRule(
        id="UW-006",
        description="Refer if protection class >= 9",
        condition_field="protection_class",
        operator="gte",
        threshold=9,
        decision_override=Decision.REFER,
        reason_code="POOR_FIRE_PROTECTION",
    ),
    AppetiteRule(
        id="UW-007",
        description="Score penalty +20 for frame construction",
        condition_field="construction_type",
        operator="contains",
        threshold="frame",
        score_penalty=20.0,
        reason_code="FRAME_CONSTRUCTION",
    ),
]


# ── Operator map ─────────────────────────────────────────────────────────────

def _coerce(val: Any) -> Any:
    try:
        return float(str(val).replace(",", "").replace("$", "").strip())
    except (ValueError, TypeError):
        return str(val).lower().strip()


_OPS = {
    "gt":           lambda a, b: float(str(a).replace(",","").replace("$","").strip() or 0) > float(b),
    "gte":          lambda a, b: float(str(a).replace(",","").replace("$","").strip() or 0) >= float(b),
    "lt":           lambda a, b: float(str(a).replace(",","").replace("$","").strip() or 0) < float(b),
    "lte":          lambda a, b: float(str(a).replace(",","").replace("$","").strip() or 0) <= float(b),
    "eq":           lambda a, b: str(a).lower() == str(b).lower(),
    "ne":           lambda a, b: str(a).lower() != str(b).lower(),
    "contains":     lambda a, b: str(b).lower() in str(a).lower(),
    "not_contains": lambda a, b: str(b).lower() not in str(a).lower(),
    "in":           lambda a, b: str(a).lower() in [str(x).lower() for x in (b if isinstance(b, list) else [b])],
    "not_in":       lambda a, b: str(a).lower() not in [str(x).lower() for x in (b if isinstance(b, list) else [b])],
}


def _evaluate_rule(rule: AppetiteRule, fields: Dict[str, Any]) -> bool:
    """Return True if the rule condition is met."""
    lower_fields = {k.lower(): v for k, v in fields.items()}
    field_val = lower_fields.get(rule.condition_field.lower())
    if field_val is None:
        return False
    op_fn = _OPS.get(rule.operator)
    if op_fn is None:
        return False
    try:
        return op_fn(field_val, rule.threshold)
    except Exception:
        return False


# ── Public evaluator ──────────────────────────────────────────────────────────

def evaluate_appetite_rules(
    extracted_fields: Dict[str, Any],
    rules: Optional[List[AppetiteRule]] = None,
    line_of_business: str = "*",
) -> Tuple[Optional[Decision], float, List[str]]:
    """Evaluate rules against extracted fields.

    Returns:
        (hard_decision_or_None, score_penalty_total, [triggered_reason_codes])

    A hard_decision of DECLINE or REFER overrides the score-based decision.
    Multiple hard_decisions with different values → most restrictive wins
    (DECLINE > REFER > None).
    """
    active_rules = [
        r for r in (rules or DEFAULT_RULES)
        if r.is_active
        and (r.line_of_business in ("*", line_of_business))
    ]

    hard_decision: Optional[Decision] = None
    penalty: float = 0.0
    codes: List[str] = []

    _priority = {Decision.DECLINE: 2, Decision.REFER: 1}

    for rule in active_rules:
        if _evaluate_rule(rule, extracted_fields):
            if rule.reason_code:
                codes.append(rule.reason_code)
            penalty += rule.score_penalty
            if rule.decision_override:
                curr_p = _priority.get(hard_decision, 0)
                new_p  = _priority.get(rule.decision_override, 0)
                if new_p > curr_p:
                    hard_decision = rule.decision_override

    return hard_decision, penalty, codes
