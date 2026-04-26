"""
Conflict resolution — deterministically selects a final decision when
multiple rules match with conflicting actions.

Public API
----------
resolve_conflicts(matched_rules, strategy) -> dict
"""
from __future__ import annotations

import logging
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)

# ── Action weight table (ACTION_WEIGHTED strategy) ────────────────────────────

_DEFAULT_ACTION_WEIGHTS: Dict[str, int] = {
    "reject":        3,
    "manual_review": 2,
    "flag":          2,
    "approve":       1,
    "pass":          1,
}

SUPPORTED_STRATEGIES = {
    "PRIORITY_BASED",
    "ACTION_WEIGHTED",
    "MOST_SPECIFIC_RULE",
    "COMBINE_ACTIONS",
}


def resolve_conflicts(
    matched_rules: List[Dict[str, Any]],
    strategy: str = "PRIORITY_BASED",
) -> Dict[str, Any]:
    """
    Given a list of matched rule result dicts, pick the winning decision.

    Args:
        matched_rules: List of matched rule dicts (from ``evaluate_rules``).
                       Each must contain ``rule_id``, ``priority``,
                       ``actions``, and ``evaluation_trace``.
        strategy:      One of ``PRIORITY_BASED``, ``ACTION_WEIGHTED``,
                       ``MOST_SPECIFIC_RULE``, ``COMBINE_ACTIONS``.

    Returns:
        Dict with keys:
            ``decision``      — final action value (str) or list for COMBINE.
            ``matched_rules`` — input list.
            ``strategy``      — strategy used.
            ``explanation``   — list of explanation dicts.
    """
    only_matched = [r for r in matched_rules if r.get("matched", False)]

    if not only_matched:
        return {
            "decision":      None,
            "matched_rules": matched_rules,
            "strategy":      strategy,
            "explanation":   [{"note": "No rules matched — no decision produced."}],
        }

    if len(only_matched) == 1:
        rule = only_matched[0]
        return {
            "decision":      _primary_action(rule),
            "matched_rules": matched_rules,
            "strategy":      strategy,
            "explanation":   [{"selected_rule": rule["rule_id"], "reason": "only matching rule"}],
        }

    # Multiple matches — resolve
    if strategy == "PRIORITY_BASED":
        return _priority_based(only_matched, matched_rules)
    if strategy == "ACTION_WEIGHTED":
        return _action_weighted(only_matched, matched_rules)
    if strategy == "MOST_SPECIFIC_RULE":
        return _most_specific(only_matched, matched_rules)
    if strategy == "COMBINE_ACTIONS":
        return _combine_actions(only_matched, matched_rules)

    # Unknown strategy → fall back to priority
    logger.warning("Unknown conflict strategy %r — falling back to PRIORITY_BASED", strategy)
    return _priority_based(only_matched, matched_rules)


# ── Helpers ───────────────────────────────────────────────────────────────────

def _primary_action(rule: Dict[str, Any]) -> Optional[str]:
    """Extract the primary ``decision`` action from a rule's actions dict."""
    actions = rule.get("actions") or {}
    if isinstance(actions, dict):
        # Prefer explicit "decision" key; fall back to first value
        if "decision" in actions:
            return actions["decision"]
        first = next(iter(actions.values()), None)
        return str(first) if first is not None else None
    if isinstance(actions, str):
        return actions
    return None


def _condition_count(rule: Dict[str, Any]) -> int:
    """Count leaf conditions in the evaluation trace (specificity proxy)."""
    return len(rule.get("evaluation_trace", []))


# ── Strategy implementations ──────────────────────────────────────────────────

def _priority_based(
    matched: List[Dict[str, Any]],
    all_rules: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """Lower priority integer = more important."""
    sorted_rules = sorted(matched, key=lambda r: r.get("priority", 9999))
    winner = sorted_rules[0]
    losers = sorted_rules[1:]

    explanation = []
    for loser in losers:
        explanation.append({
            "selected_rule": winner["rule_id"],
            "rejected_rule": loser["rule_id"],
            "reason": (
                f"higher priority ({winner.get('priority')} < {loser.get('priority')})"
            ),
        })

    return {
        "decision":      _primary_action(winner),
        "matched_rules": all_rules,
        "strategy":      "PRIORITY_BASED",
        "explanation":   explanation,
        "winning_rule":  winner["rule_id"],
    }


def _action_weighted(
    matched: List[Dict[str, Any]],
    all_rules: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """Higher action weight wins."""

    def weight(rule: Dict[str, Any]) -> int:
        action = _primary_action(rule) or ""
        return _DEFAULT_ACTION_WEIGHTS.get(action.lower(), 0)

    sorted_rules = sorted(matched, key=weight, reverse=True)
    winner = sorted_rules[0]
    winner_action = _primary_action(winner) or ""
    winner_weight = weight(winner)

    explanation = []
    for loser in sorted_rules[1:]:
        loser_action = _primary_action(loser) or ""
        loser_weight = weight(loser)
        explanation.append({
            "selected_rule":   winner["rule_id"],
            "selected_action": winner_action,
            "selected_weight": winner_weight,
            "rejected_rule":   loser["rule_id"],
            "rejected_action": loser_action,
            "rejected_weight": loser_weight,
            "reason":          f"action weight {winner_weight} > {loser_weight}",
        })

    return {
        "decision":      winner_action,
        "matched_rules": all_rules,
        "strategy":      "ACTION_WEIGHTED",
        "explanation":   explanation,
        "winning_rule":  winner["rule_id"],
    }


def _most_specific(
    matched: List[Dict[str, Any]],
    all_rules: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """Rule with more conditions (longer trace) is more specific."""
    sorted_rules = sorted(matched, key=_condition_count, reverse=True)
    winner = sorted_rules[0]
    winner_count = _condition_count(winner)

    explanation = []
    for loser in sorted_rules[1:]:
        explanation.append({
            "selected_rule":       winner["rule_id"],
            "selected_conditions": winner_count,
            "rejected_rule":       loser["rule_id"],
            "rejected_conditions": _condition_count(loser),
            "reason": (
                f"more specific ({winner_count} conditions > {_condition_count(loser)})"
            ),
        })

    return {
        "decision":      _primary_action(winner),
        "matched_rules": all_rules,
        "strategy":      "MOST_SPECIFIC_RULE",
        "explanation":   explanation,
        "winning_rule":  winner["rule_id"],
    }


def _combine_actions(
    matched: List[Dict[str, Any]],
    all_rules: List[Dict[str, Any]],
) -> Dict[str, Any]:
    """Collect all distinct actions from every matched rule."""
    seen: set = set()
    combined: list = []
    for rule in matched:
        action = _primary_action(rule)
        if action and action not in seen:
            seen.add(action)
            combined.append({"rule_id": rule["rule_id"], "action": action})

    return {
        "decision":      combined,
        "matched_rules": all_rules,
        "strategy":      "COMBINE_ACTIONS",
        "explanation":   [{"note": f"Combined {len(combined)} distinct action(s)"}],
    }
