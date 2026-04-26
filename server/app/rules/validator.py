"""
Rule condition validator — checks structure before saving to the DB.

Public API
----------
validate_conditions(conditions) -> None          (raises ValueError on failure)
validate_rule(rule_dict)        -> None
"""
from __future__ import annotations

from typing import Any, Dict, Set

from .engine import SUPPORTED_OPERATORS

# ── Public validators ─────────────────────────────────────────────────────────

def validate_conditions(cond: Any, depth: int = 0) -> None:
    """
    Recursively validate a condition dict.

    Args:
        cond:  The condition object to validate.
        depth: Current nesting depth (for error messages).

    Raises:
        ValueError: Describing the first problem found.
    """
    if not isinstance(cond, dict):
        raise ValueError(f"Condition at depth {depth} must be a JSON object, got {type(cond).__name__}")

    if "all" in cond:
        group = cond["all"]
        if not isinstance(group, list):
            raise ValueError("'all' must be a list")
        if len(group) == 0:
            raise ValueError("'all' group must have at least one condition")
        for child in group:
            validate_conditions(child, depth + 1)
        return

    if "any" in cond:
        group = cond["any"]
        if not isinstance(group, list):
            raise ValueError("'any' must be a list")
        if len(group) == 0:
            raise ValueError("'any' group must have at least one condition")
        for child in group:
            validate_conditions(child, depth + 1)
        return

    # Leaf condition
    for key in ("field", "operator", "value"):
        if key not in cond:
            raise ValueError(f"Leaf condition missing key '{key}' at depth {depth}")

    if not isinstance(cond["field"], str) or not cond["field"].strip():
        raise ValueError(f"Leaf condition 'field' must be a non-empty string at depth {depth}")

    op = cond["operator"]
    if op not in SUPPORTED_OPERATORS:
        raise ValueError(
            f"Unsupported operator {op!r} at depth {depth}. "
            f"Supported: {sorted(SUPPORTED_OPERATORS)}"
        )


def validate_rule(rule: Dict[str, Any]) -> None:
    """
    Full rule-level validation.

    Args:
        rule: Rule dict as sent in a create/update request.

    Raises:
        ValueError: Describing the first problem found.
    """
    if not rule.get("name", "").strip():
        raise ValueError("Rule 'name' must be a non-empty string")

    if not rule.get("document_type", "").strip():
        raise ValueError("Rule 'document_type' must be a non-empty string")

    priority = rule.get("priority", None)
    if priority is not None:
        try:
            p = int(priority)
            if p < 0:
                raise ValueError("Rule 'priority' must be >= 0")
        except (TypeError, ValueError):
            raise ValueError("Rule 'priority' must be an integer")

    conditions = rule.get("conditions")
    if not conditions:
        raise ValueError("Rule must have a 'conditions' object")
    validate_conditions(conditions)

    actions = rule.get("actions")
    if not actions:
        raise ValueError("Rule must have an 'actions' object")
    if not isinstance(actions, dict):
        raise ValueError("Rule 'actions' must be a JSON object")
    if not actions:
        raise ValueError("Rule 'actions' must not be empty")
