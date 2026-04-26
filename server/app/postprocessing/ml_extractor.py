"""
ML-based field extractor using spaCy Named Entity Recognition (NER).

Integrates with the extraction pipeline as an intermediate strategy between
explicit regex patterns and plain alias/label matching.  When spaCy is
available it uses contextual, entity-aware extraction; when it is absent it
returns ``None`` so the caller falls through to the next strategy.

Public API
----------
ml_extract_field(text, spec) -> Optional[str]
    Extract a single field using NER.  Returns ``None`` if spaCy is not
    installed or no confident match is found.

load_model(model_name)
    Pre-load a spaCy model.  Optional — the module auto-loads on first call.

is_available() -> bool
    Return ``True`` if spaCy is installed and a model could be loaded.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional, Tuple

# ── Optional spaCy dependency ─────────────────────────────────────────────────

try:
    import spacy
    from spacy.language import Language
    _SPACY_AVAILABLE = True
except ImportError:
    spacy = None  # type: ignore[assignment]
    Language = None  # type: ignore[assignment,misc]
    _SPACY_AVAILABLE = False

# ── Module-level model cache ──────────────────────────────────────────────────

_DEFAULT_MODEL = "en_core_web_sm"
_nlp: Optional[Any] = None          # spacy.Language, typed as Any to avoid import error
_model_load_error: Optional[str] = None

# ── Entity-type → field keyword mapping ──────────────────────────────────────

# Each entry maps a spaCy entity label to a list of lowercase keywords that
# commonly appear in field names or aliases for that kind of entity.
_ENTITY_HINTS: Dict[str, List[str]] = {
    "DATE":     ["date", "dob", "born", "issued", "expiry", "expiration",
                 "period", "year", "anniversary", "since", "until", "from", "to"],
    "TIME":     ["time", "hour", "at"],
    "MONEY":    ["amount", "total", "price", "cost", "fee", "balance",
                 "payment", "due", "paid", "charge", "invoice", "sum"],
    "PERCENT":  ["rate", "percent", "%", "tax", "discount", "vat", "gst"],
    "PERSON":   ["name", "person", "patient", "employee", "vendor", "client",
                 "customer", "author", "payee", "payer", "claimant", "insured",
                 "provider", "recipient", "signatory"],
    "ORG":      ["company", "organization", "org", "employer", "provider",
                 "insurer", "bank", "institution", "business", "firm"],
    "GPE":      ["city", "country", "state", "nation", "province"],
    "LOC":      ["address", "location", "city", "region", "street",
                 "suburb", "zip", "postcode", "po box"],
    "CARDINAL": ["number", "count", "quantity", "id", "reference", "ref",
                 "invoice", "order", "policy", "account", "serial"],
    "ORDINAL":  ["number", "floor", "level", "grade"],
    "NORP":     ["nationality", "citizenship"],
    "PRODUCT":  ["product", "item", "description", "goods", "service"],
}

# Reverse map: for quick lookup of which entity labels match a keyword
_KEYWORD_TO_ENTITY: Dict[str, List[str]] = {}
for _ent_label, _keywords in _ENTITY_HINTS.items():
    for _kw in _keywords:
        _KEYWORD_TO_ENTITY.setdefault(_kw, []).append(_ent_label)

# Character window around a found alias to search for a matching entity
_CONTEXT_WINDOW_CHARS = 300


# ── Public helpers ────────────────────────────────────────────────────────────

def is_available() -> bool:
    """Return ``True`` if spaCy is installed and a model is ready."""
    _ensure_model_loaded()
    return _nlp is not None


def load_model(model_name: str = _DEFAULT_MODEL) -> bool:
    """
    Explicitly (pre-)load the given spaCy model.

    Args:
        model_name: spaCy model name, e.g. ``"en_core_web_sm"``.

    Returns:
        ``True`` if the model loaded successfully.
    """
    global _nlp, _model_load_error
    if not _SPACY_AVAILABLE:
        _model_load_error = "spaCy is not installed."
        return False
    try:
        _nlp = spacy.load(model_name)
        _model_load_error = None
        return True
    except OSError as exc:
        _model_load_error = (
            f"Could not load spaCy model '{model_name}': {exc}. "
            f"Run: python -m spacy download {model_name}"
        )
        return False


# ── Core extraction ───────────────────────────────────────────────────────────

def ml_extract_field(text: str, spec: dict) -> Optional[str]:
    """
    Use spaCy NER to extract one field described by *spec* from *text*.

    Algorithm
    ---------
    1. Determine the expected spaCy entity label(s) for this field by
       checking the optional ``"entity_type"`` hint in *spec*, then falling
       back to keyword-based inference from the field's name/aliases.
    2. Run NER on the full text (model result is cached per unique text via
       the module-level ``_nlp`` object's internal pipe).
    3. For every alias of the field, locate its position in the text and
       collect spaCy entities within ``_CONTEXT_WINDOW_CHARS`` characters.
    4. Return the entity text whose label best matches the expected types,
       preferring the closest entity.  Fall back to any entity in the window
       if no type-filtered match is found.
    5. If no alias is found in the text, try assigning an unmatched entity
       from the global entity pool based purely on type compatibility.

    Args:
        text: Normalised OCR text.
        spec: Field specification dict from the schema (may contain
              ``"aliases"``, ``"entity_type"``, ``"name"``).

    Returns:
        Extracted string value or ``None``.
    """
    _ensure_model_loaded()
    if _nlp is None:
        return None

    doc = _nlp(text)
    entities: List[Tuple[str, str, int, int]] = [
        (ent.text, ent.label_, ent.start_char, ent.end_char)
        for ent in doc.ents
    ]
    if not entities:
        return None

    expected_labels = _infer_expected_labels(spec)
    aliases: List[str] = spec.get("aliases", [])

    # ── Strategy A: alias-proximity + entity type matching ────────────────────
    for alias in aliases:
        value = _find_entity_near_alias(text, alias, entities, expected_labels)
        if value is not None:
            return value

    # ── Strategy B: global pool — pick best unmatched entity by type ─────────
    if expected_labels:
        for ent_text, ent_label, *_ in entities:
            if ent_label in expected_labels:
                return ent_text.strip()

    return None


# ── Private helpers ───────────────────────────────────────────────────────────

def _ensure_model_loaded() -> None:
    """Load the default spaCy model on first call (lazy init)."""
    global _nlp, _model_load_error
    if _nlp is not None or _model_load_error or not _SPACY_AVAILABLE:
        return
    load_model(_DEFAULT_MODEL)


def _infer_expected_labels(spec: dict) -> List[str]:
    """
    Determine which spaCy entity labels are appropriate for this field.

    Checks (in order):
    1. Explicit ``"entity_type"`` key in the spec (e.g. ``"DATE"``).
    2. Keyword matching against field name and aliases.

    Returns an empty list when no hint can be inferred (accept any entity).
    """
    # 1. Explicit override in schema
    explicit = spec.get("entity_type", "")
    if explicit:
        return [explicit.upper()]

    # 2. Keyword inference
    tokens: List[str] = []
    field_name: str = spec.get("name", "")
    if field_name:
        tokens.extend(re.split(r"[\s_\-]+", field_name.lower()))
    for alias in spec.get("aliases", []):
        tokens.extend(re.split(r"[\s_\-]+", alias.lower()))

    labels: List[str] = []
    seen: set = set()
    for token in tokens:
        for label in _KEYWORD_TO_ENTITY.get(token, []):
            if label not in seen:
                labels.append(label)
                seen.add(label)
    return labels


def _find_entity_near_alias(
    text: str,
    alias: str,
    entities: List[Tuple[str, str, int, int]],
    preferred_labels: List[str],
) -> Optional[str]:
    """
    Scan for *alias* in *text* and return the nearest entity within the
    context window, prioritising entities whose label is in *preferred_labels*.

    Args:
        text:             Full normalised OCR text.
        alias:            Alias string to locate.
        entities:         Pre-computed list of (text, label, start, end) tuples.
        preferred_labels: Preferred spaCy entity label(s); empty = accept any.

    Returns:
        Best matching entity text, or ``None``.
    """
    # Find all positions of this alias (case-insensitive)
    alias_lower = alias.lower()
    text_lower = text.lower()
    pos = 0
    alias_positions: List[int] = []
    while True:
        idx = text_lower.find(alias_lower, pos)
        if idx == -1:
            break
        alias_positions.append(idx)
        pos = idx + 1

    if not alias_positions:
        return None

    best_text: Optional[str] = None
    best_distance = float("inf")
    best_is_preferred = False

    for alias_pos in alias_positions:
        alias_end = alias_pos + len(alias)
        window_start = max(0, alias_end)
        window_end = alias_end + _CONTEXT_WINDOW_CHARS

        for ent_text, ent_label, ent_start, ent_end in entities:
            if ent_start < window_start or ent_start > window_end:
                continue
            distance = ent_start - alias_end
            is_preferred = ent_label in preferred_labels if preferred_labels else True

            # Prefer typed match; among same type prefer closer
            if is_preferred and not best_is_preferred:
                best_text = ent_text
                best_distance = distance
                best_is_preferred = True
            elif is_preferred == best_is_preferred and distance < best_distance:
                best_text = ent_text
                best_distance = distance

    return best_text.strip() if best_text else None
