"""
Risk scoring — converts extracted document fields into a numeric risk score (0–100).

Each factor contributes a weighted score.  Factors are additive; the final
score is clamped to [0, 100].  A score of 0 is ideal; 100 is maximum risk.

Scoring bands:
  0–39   → low risk   → candidate for APPROVE
  40–64  → medium     → candidate for REFER
  65–100 → high risk  → candidate for DECLINE (subject to appetite rules)
"""
from __future__ import annotations

from typing import Any, Dict, List, Tuple

from .models import RiskFactor


# ── Field extractors ──────────────────────────────────────────────────────────

def _get(fields: Dict[str, Any], *keys: str, default: Any = None) -> Any:
    """Return the first matching key (case-insensitive) or default."""
    lower = {k.lower(): v for k, v in fields.items()}
    for key in keys:
        if key.lower() in lower:
            return lower[key.lower()]
    return default


def _to_float(val: Any, default: float = 0.0) -> float:
    try:
        return float(str(val).replace(",", "").replace("$", "").strip())
    except (ValueError, TypeError):
        return default


# ── Individual factor scorers ─────────────────────────────────────────────────

def _score_insured_value(fields: Dict[str, Any]) -> RiskFactor:
    val = _to_float(_get(fields, "insured_value", "total_insured_value", "tiv", "coverage_amount"))
    if val <= 0:
        return RiskFactor(name="insured_value", value=val, weight=0.20, score=30,
                          note="Unknown insured value — moderate default")
    if val < 500_000:
        score = 10.0
    elif val < 2_000_000:
        score = 25.0
    elif val < 10_000_000:
        score = 45.0
    elif val < 50_000_000:
        score = 65.0
    else:
        score = 85.0
    return RiskFactor(name="insured_value", value=val, weight=0.20, score=score)


def _score_loss_history(fields: Dict[str, Any]) -> RiskFactor:
    losses = _get(fields, "prior_losses", "loss_count", "claims_count")
    count = _to_float(losses, default=-1)
    if count < 0:
        return RiskFactor(name="loss_history", value="unknown", weight=0.25, score=40,
                          note="No loss history available")
    if count == 0:
        score = 5.0
    elif count <= 1:
        score = 35.0
    elif count <= 3:
        score = 60.0
    else:
        score = 85.0
    return RiskFactor(name="loss_history", value=int(count), weight=0.25, score=score)


def _score_construction_type(fields: Dict[str, Any]) -> RiskFactor:
    ctype = str(_get(fields, "construction_type", "construction", default="") or "").lower()
    mapping = {
        "fire resistive": 5.0,
        "modified fire resistive": 15.0,
        "masonry non-combustible": 20.0,
        "non-combustible": 25.0,
        "joisted masonry": 45.0,
        "frame": 70.0,
        "wood frame": 75.0,
    }
    for k, s in mapping.items():
        if k in ctype:
            return RiskFactor(name="construction_type", value=ctype, weight=0.15, score=s)
    return RiskFactor(name="construction_type", value=ctype or "unknown", weight=0.15, score=35,
                      note="Construction type not recognised — default applied")


def _score_year_built(fields: Dict[str, Any]) -> RiskFactor:
    year = _to_float(_get(fields, "year_built", "construction_year", "built_year"), default=0)
    if year <= 0:
        return RiskFactor(name="year_built", value="unknown", weight=0.10, score=40)
    age = 2026 - int(year)
    if age < 10:
        score = 5.0
    elif age < 25:
        score = 20.0
    elif age < 50:
        score = 40.0
    elif age < 75:
        score = 60.0
    else:
        score = 80.0
    return RiskFactor(name="year_built", value=int(year), weight=0.10, score=score)


def _score_occupancy(fields: Dict[str, Any]) -> RiskFactor:
    occ = str(_get(fields, "occupancy", "occupancy_type", "use", default="") or "").lower()
    high_risk = ["manufacturing", "warehouse", "chemical", "petroleum", "auto repair",
                 "restaurant", "nightclub", "bar", "cannabis"]
    low_risk  = ["office", "retail", "residential", "apartment", "hotel", "school"]
    for h in high_risk:
        if h in occ:
            return RiskFactor(name="occupancy", value=occ, weight=0.15, score=70)
    for l in low_risk:
        if l in occ:
            return RiskFactor(name="occupancy", value=occ, weight=0.15, score=20)
    return RiskFactor(name="occupancy", value=occ or "unknown", weight=0.15, score=40)


def _score_protection_class(fields: Dict[str, Any]) -> RiskFactor:
    pc = _to_float(_get(fields, "protection_class", "ppc", "fire_protection_class"), default=0)
    if pc <= 0:
        return RiskFactor(name="protection_class", value="unknown", weight=0.15, score=40)
    if pc <= 3:
        score = 10.0
    elif pc <= 6:
        score = 30.0
    elif pc <= 8:
        score = 55.0
    else:
        score = 75.0
    return RiskFactor(name="protection_class", value=int(pc), weight=0.15, score=score)


# ── Composite scorer ──────────────────────────────────────────────────────────

_FACTOR_SCORERS = [
    _score_insured_value,
    _score_loss_history,
    _score_construction_type,
    _score_year_built,
    _score_occupancy,
    _score_protection_class,
]


def calculate_risk_score(extracted_fields: Dict[str, Any]) -> Tuple[float, List[RiskFactor]]:
    """Return (composite_score_0_to_100, [RiskFactor, ...]).

    Each factor's contribution = factor.score * factor.weight.
    Total weight across all factors should sum to ~1.0 for the scale to hold.
    """
    factors = [scorer(extracted_fields) for scorer in _FACTOR_SCORERS]
    total_weight = sum(f.weight for f in factors)
    if total_weight == 0:
        return 50.0, factors
    weighted = sum(f.score * f.weight for f in factors) / total_weight
    return round(min(max(weighted, 0.0), 100.0), 1), factors
