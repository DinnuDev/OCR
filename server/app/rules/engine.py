"""
Rule engine — condition evaluation, rule compilation, and execution modes.

Public API
----------
compile_rules(rules) -> list[CompiledRule]
    Pre-compile a list of raw rule dicts into fast, operator-bound structures.

evaluate_rules(document_type, data, compiled_rules, mode) -> dict
    Evaluate compiled rules against extracted document data.

RuleEngine
    Stateful wrapper that owns compiled-rule caches per document_type.
"""
from __future__ import annotations

import logging
import operator
from dataclasses import dataclass, field
from typing import Any, Callable, Dict, List, Optional, Tuple

logger = logging.getLogger(__name__)

# ── Operator registry ─────────────────────────────────────────────────────────
# Pre-bound to avoid dynamic lookup on every condition evaluation.

_OP_MAP: Dict[str, Callable[[Any, Any], bool]] = {
    ">":       operator.gt,
    "<":       operator.lt,
    "==":      operator.eq,
    "!=":      operator.ne,
    ">=":      operator.ge,
    "<=":      operator.le,
    "in":      lambda a, b: a in b,
    "not_in":  lambda a, b: a not in b,
    "contains": lambda a, b: str(b).lower() in str(a).lower(),
    "starts_with": lambda a, b: str(a).lower().startswith(str(b).lower()),
    "ends_with": lambda a, b: str(a).lower().endswith(str(b).lower()),
}

SUPPORTED_OPERATORS = set(_OP_MAP.keys())


# ── Data structures ───────────────────────────────────────────────────────────

@dataclass(slots=True)
class LeafCondition:
    """A single field comparison, pre-bound for fast execution."""
    field:    str
    operator: str
    value:    Any
    op_fn:    Callable[[Any, Any], bool]   # pre-bound operator function


@dataclass(slots=True)
class GroupCondition:
    """A nested AND ('all') or OR ('any') group."""
    mode:       str                        # 'all' | 'any'
    children:   List["AnyCondition"]       # pre-compiled children


AnyCondition = LeafCondition | GroupCondition


@dataclass
class CompiledRule:
    """A rule with pre-compiled condition tree and metadata."""
    rule_id:       str
    name:          str
    document_type: str
    priority:      int
    actions:       Dict[str, Any]
    condition:     AnyCondition            # root of compiled tree
    version:       int = 0
    is_active:     bool = True
    raw_conditions: Dict = field(default_factory=dict)   # kept for metadata


# ── Compilation ───────────────────────────────────────────────────────────────

def compile_rules(rules: List[dict]) -> List[CompiledRule]:
    """
    Compile a list of raw rule dicts into :class:`CompiledRule` objects.

    Skips invalid rules (logs a warning) so one bad rule never blocks others.

    Args:
        rules: List of rule dicts as returned by ``db_get_rules()``.

    Returns:
        Sorted (by priority ASC) list of CompiledRule.
    """
    compiled: List[CompiledRule] = []
    for raw in rules:
        try:
            cr = _compile_one(raw)
            compiled.append(cr)
        except (KeyError, ValueError, TypeError) as exc:
            logger.warning("Skipping invalid rule %s: %s", raw.get("id", "?"), exc)
    compiled.sort(key=lambda r: r.priority)
    return compiled


def _compile_one(raw: dict) -> CompiledRule:
    conditions_raw: dict = raw.get("conditions") or {}
    if not conditions_raw:
        raise ValueError("Rule has no conditions")

    compiled_cond = _compile_condition(conditions_raw)

    return CompiledRule(
        rule_id=raw["id"],
        name=raw.get("name", raw["id"]),
        document_type=raw.get("document_type", ""),
        priority=int(raw.get("priority", 100)),
        actions=raw.get("actions") or {},
        condition=compiled_cond,
        version=int(raw.get("version", 0)),
        is_active=bool(raw.get("is_active", True)),
        raw_conditions=conditions_raw,
    )


def _compile_condition(cond: dict) -> AnyCondition:
    """Recursively compile a condition dict into a typed tree."""
    if "all" in cond:
        children = [_compile_condition(c) for c in cond["all"]]
        if not children:
            raise ValueError("'all' group must have at least one condition")
        return GroupCondition(mode="all", children=children)

    if "any" in cond:
        children = [_compile_condition(c) for c in cond["any"]]
        if not children:
            raise ValueError("'any' group must have at least one condition")
        return GroupCondition(mode="any", children=children)

    # Leaf condition
    required = {"field", "operator", "value"}
    missing = required - cond.keys()
    if missing:
        raise ValueError(f"Leaf condition missing keys: {missing}")

    op_str = cond["operator"]
    op_fn = _OP_MAP.get(op_str)
    if op_fn is None:
        raise ValueError(f"Unsupported operator: {op_str!r}")

    return LeafCondition(
        field=cond["field"],
        operator=op_str,
        value=cond["value"],
        op_fn=op_fn,
    )


# ── Evaluation ────────────────────────────────────────────────────────────────

def _coerce(actual: Any, expected: Any) -> Any:
    """
    Attempt type coercion so string OCR values compare correctly
    to numeric expected values.  Returns *actual* unchanged on failure.
    """
    if actual is None:
        return None
    if isinstance(expected, bool):
        if isinstance(actual, str):
            return actual.strip().lower() in ("true", "1", "yes")
        return bool(actual)
    if isinstance(expected, (int, float)) and isinstance(actual, str):
        try:
            return float(actual.replace(",", "").strip())
        except ValueError:
            return actual
    if isinstance(expected, str) and not isinstance(actual, str):
        return str(actual)
    return actual


TraceEntry = Dict[str, Any]


def _eval_condition(
    cond: AnyCondition,
    data: Dict[str, Any],
    trace: List[TraceEntry],
) -> bool:
    """
    Recursively evaluate a compiled condition tree.

    Args:
        cond:  A :class:`LeafCondition` or :class:`GroupCondition`.
        data:  Extracted field dict (may contain None values).
        trace: Mutable list to which evaluation trace entries are appended.

    Returns:
        Boolean result of this condition.
    """
    if isinstance(cond, LeafCondition):
        actual_raw = data.get(cond.field)
        actual = _coerce(actual_raw, cond.value)

        try:
            result = cond.op_fn(actual, cond.value)
        except (TypeError, ValueError):
            result = False

        trace.append({
            "field":    cond.field,
            "operator": cond.operator,
            "expected": cond.value,
            "actual":   actual_raw,
            "result":   result,
        })
        return result

    # GroupCondition
    results: List[bool] = []
    for child in cond.children:
        child_result = _eval_condition(child, data, trace)
        results.append(child_result)
        # Short-circuit AND on first False, OR on first True
        if cond.mode == "all" and not child_result:
            # Fill remaining trace entries as skipped
            break
        if cond.mode == "any" and child_result:
            break

    if cond.mode == "all":
        return all(results)
    return any(results)


def _eval_rule(
    compiled: CompiledRule,
    data: Dict[str, Any],
) -> Tuple[bool, List[TraceEntry]]:
    """Evaluate one compiled rule, returning (matched, trace)."""
    trace: List[TraceEntry] = []
    matched = _eval_condition(compiled.condition, data, trace)
    return matched, trace


# ── High-level evaluation entry point ────────────────────────────────────────

def evaluate_rules(
    document_type: str,
    data: Dict[str, Any],
    compiled_rules: List[CompiledRule],
    mode: str = "FIRST_MATCH",
) -> Dict[str, Any]:
    """
    Evaluate a pre-compiled rule list against extracted document data.

    Args:
        document_type: Document type string (used for filtering + logging).
        data:          Cleaned field dict from the OCR pipeline.
        compiled_rules: Pre-compiled rules (from :func:`compile_rules`).
        mode:          ``"FIRST_MATCH"`` or ``"ALL_MATCH"``.

    Returns:
        Dict with keys:
            ``matched_rules`` — list of per-rule result dicts.
            ``mode``          — evaluation mode used.
    """
    results: List[Dict[str, Any]] = []

    for cr in compiled_rules:
        if not cr.is_active:
            continue
        if cr.document_type and cr.document_type != document_type:
            continue

        matched, trace = _eval_rule(cr, data)

        entry: Dict[str, Any] = {
            "rule_id":          cr.rule_id,
            "name":             cr.name,
            "matched":          matched,
            "priority":         cr.priority,
            "actions":          cr.actions,
            "evaluation_trace": trace,
        }

        if matched:
            results.append(entry)
            logger.debug("Rule %s matched (doc_type=%s)", cr.rule_id, document_type)
            if mode == "FIRST_MATCH":
                break
        else:
            # Include non-matched in ALL_MATCH mode for full transparency
            if mode == "ALL_MATCH":
                results.append(entry)

    return {"matched_rules": results, "mode": mode}


# ── Stateful wrapper with per-doc-type cache ──────────────────────────────────

class RuleEngine:
    """
    Stateful rule engine that caches compiled rules per document_type.

    Thread-safe: each mutation acquires the internal lock.
    """

    def __init__(self) -> None:
        import threading
        self._cache: Dict[str, Tuple[int, List[CompiledRule]]] = {}
        # cache maps doc_type → (max_version, compiled_rules)
        self._lock = threading.Lock()

    def load_and_compile(
        self,
        document_type: str,
        raw_rules: List[dict],
    ) -> List[CompiledRule]:
        """
        Load raw rules, compile, and cache them.

        If the cache already holds the same rule versions, returns the
        cached copy without recompiling.

        Args:
            document_type: The document type key.
            raw_rules:     Raw rule dicts from the DB for this type.

        Returns:
            List of :class:`CompiledRule`.
        """
        max_ver = max((r.get("version", 0) for r in raw_rules), default=0)

        with self._lock:
            cached = self._cache.get(document_type)
            if cached and cached[0] == max_ver:
                return cached[1]

        compiled = compile_rules(raw_rules)

        with self._lock:
            self._cache[document_type] = (max_ver, compiled)

        logger.info(
            "Compiled %d rule(s) for doc_type=%r (version=%d)",
            len(compiled), document_type, max_ver,
        )
        return compiled

    def invalidate(self, document_type: Optional[str] = None) -> None:
        """
        Invalidate the compiled-rule cache.

        Args:
            document_type: If given, invalidate only that type;
                           otherwise invalidate all.
        """
        with self._lock:
            if document_type:
                self._cache.pop(document_type, None)
            else:
                self._cache.clear()
        logger.info("Cache invalidated (doc_type=%s)", document_type or "ALL")

    def evaluate(
        self,
        document_type: str,
        data: Dict[str, Any],
        raw_rules: List[dict],
        mode: str = "FIRST_MATCH",
    ) -> Dict[str, Any]:
        """
        Compile (if needed) and evaluate rules against *data*.

        Args:
            document_type: Document type string.
            data:          Extracted field dict.
            raw_rules:     Raw rules from DB (used to refresh cache if stale).
            mode:          Evaluation mode.

        Returns:
            Result dict from :func:`evaluate_rules`.
        """
        compiled = self.load_and_compile(document_type, raw_rules)
        return evaluate_rules(document_type, data, compiled, mode)
