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

import os
import logging
import re
from typing import Any, Dict, List, Optional, Tuple

try:
    import spacy
    from spacy.language import Language
    _SPACY_AVAILABLE = True
except ImportError:
    spacy = None  
    Language = None  
    _SPACY_AVAILABLE = False

_DEFAULT_MODEL = "en_core_web_sm"
_nlp: Optional[Any] = None          
_model_load_error: Optional[str] = None
_loaded_model_name: Optional[str] = None
logger = logging.getLogger(__name__)


def _model_candidates() -> List[str]:
    """Return preferred spaCy model names in order.

    Override order with SPACY_MODEL_CANDIDATES, e.g.
    "en_core_web_trf,en_core_web_lg,en_core_web_md,en_core_web_sm".
    """
    configured = os.environ.get(
        "SPACY_MODEL_CANDIDATES",
        "en_core_web_trf,en_core_web_lg,en_core_web_md,en_core_web_sm",
    )
    return [m.strip() for m in configured.split(",") if m.strip()]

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

_KEYWORD_TO_ENTITY: Dict[str, List[str]] = {}
for _ent_label, _keywords in _ENTITY_HINTS.items():
    for _kw in _keywords:
        _KEYWORD_TO_ENTITY.setdefault(_kw, []).append(_ent_label)

_CONTEXT_WINDOW_CHARS = 300

def is_available() -> bool:
    """Return ``True`` if spaCy is installed and a model is ready."""
    _ensure_model_loaded()
    return _nlp is not None

def load_model(model_name: Optional[str] = None) -> bool:
    """
    Explicitly (pre-)load a spaCy model.

    Args:
        model_name: Optional explicit spaCy model name.
                    If omitted, tries candidates in priority order.

    Returns:
        ``True`` if the model loaded successfully.
    """
    global _nlp, _model_load_error, _loaded_model_name
    if not _SPACY_AVAILABLE:
        _model_load_error = "spaCy is not installed."
        return False

    candidates = [model_name] if model_name else _model_candidates()

    last_exc: Optional[Exception] = None
    for candidate in candidates:
        try:
            _nlp = spacy.load(candidate)
            _loaded_model_name = candidate
            _model_load_error = None
            logger.info("Loaded spaCy model: %s", candidate)
            return True
        except OSError as exc:
            last_exc = exc
            continue

    _loaded_model_name = None
    attempted = ", ".join(candidates)
    _model_load_error = (
        f"Could not load any spaCy model from: {attempted}. "
        f"Last error: {last_exc}. "
        "Install one model, e.g.: python -m spacy download en_core_web_trf"
    )
    return False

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

    
    for alias in aliases:
        value = _find_entity_near_alias(text, alias, entities, expected_labels)
        if value is not None:
            return value

    
    if expected_labels:
        for ent_text, ent_label, *_ in entities:
            if ent_label in expected_labels:
                return ent_text.strip()

    return None

def _ensure_model_loaded() -> None:
    """Load the default spaCy model on first call (lazy init)."""
    global _nlp, _model_load_error
    if _nlp is not None or _model_load_error or not _SPACY_AVAILABLE:
        return
    load_model()

def _infer_expected_labels(spec: dict) -> List[str]:
    """
    Determine which spaCy entity labels are appropriate for this field.

    Checks (in order):
    1. Explicit ``"entity_type"`` key in the spec (e.g. ``"DATE"``).
    2. Keyword matching against field name and aliases.

    Returns an empty list when no hint can be inferred (accept any entity).
    """
    
    explicit = spec.get("entity_type", "")
    if explicit:
        return [explicit.upper()]

    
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

            
            if is_preferred and not best_is_preferred:
                best_text = ent_text
                best_distance = distance
                best_is_preferred = True
            elif is_preferred == best_is_preferred and distance < best_distance:
                best_text = ent_text
                best_distance = distance

    return best_text.strip() if best_text else None


def ml_extract_field_with_confidence(text: str, spec: dict) -> Tuple[Optional[str], float]:
    """
    Extract a field using ML NER with confidence scoring.
    
    Confidence is calculated based on:
    - Entity type match with expected labels (0.3 weight)
    - Proximity to field aliases (0.4 weight)
    - Number of aliases that match (0.3 weight)
    
    Args:
        text: Normalized OCR text
        spec: Field specification dict
    
    Returns:
        Tuple of (extracted_value, confidence_score)
        confidence_score is between 0.0 and 1.0
    """
    _ensure_model_loaded()
    if _nlp is None:
        return None, 0.0

    doc = _nlp(text)
    entities: List[Tuple[str, str, int, int]] = [
        (ent.text, ent.label_, ent.start_char, ent.end_char)
        for ent in doc.ents
    ]
    if not entities:
        return None, 0.0

    expected_labels = _infer_expected_labels(spec)
    aliases: List[str] = spec.get("aliases", [])

    best_value: Optional[str] = None
    best_confidence = 0.0
    alias_matches = 0

    # Try to find entity near each alias
    for alias in aliases:
        value = _find_entity_near_alias(text, alias, entities, expected_labels)
        if value is not None:
            alias_matches += 1
            if best_value is None:
                best_value = value

    # If we found a value, calculate confidence
    if best_value:
        # Component 1: Type match score (30%)
        type_score = 0.0
        if expected_labels:
            for ent_text, ent_label, *_ in entities:
                if ent_text.strip() == best_value.strip():
                    type_score = 1.0 if ent_label in expected_labels else 0.5
                    break
        else:
            type_score = 0.7  # No expected type means we accept any entity
        
        # Component 2: Proximity score (40%)
        proximity_score = 0.8  # High since we found it near an alias
        
        # Component 3: Alias coverage score (30%)
        alias_score = min(alias_matches / max(len(aliases), 1), 1.0)
        
        # Weighted combination
        confidence = (type_score * 0.3) + (proximity_score * 0.4) + (alias_score * 0.3)
        best_confidence = min(confidence, 1.0)
        
        return best_value, best_confidence

    # Fallback: find any entity of the right type
    if expected_labels:
        for ent_text, ent_label, *_ in entities:
            if ent_label in expected_labels:
                # Lower confidence since no alias match
                return ent_text.strip(), 0.45

    return None, 0.0
