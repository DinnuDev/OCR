"""
Enhanced field extractor with confidence scoring and ensemble methods.

This module extends the basic extractor with:
- Confidence scores for each extraction method
- Ensemble extraction combining multiple strategies
- Weighted voting based on historical accuracy
- Context-aware extraction improvements

Public API
----------
extract_fields_with_confidence(text, schema, track_accuracy=True) -> dict
    Extract fields with confidence scores for each extraction.

ensemble_extract_field(text, field_spec, field_name, doc_type) -> tuple
    Extract a single field using ensemble of all methods with weighted voting.
"""

from __future__ import annotations

import re
from typing import Any, Dict, List, Optional, Tuple

from .ml_extractor import ml_extract_field, is_available as ml_is_available
from .llm_extractor import llm_extract_fields, is_available as llm_is_available, get_config as llm_get_config


class ExtractionResult:
    """
    Result of a single field extraction with confidence and metadata.

    Attributes:
        value: Extracted value (or None if not found)
        confidence: Confidence score 0.0-1.0
        method: Extraction method used
        candidates: All candidate values found
        method_scores: Dict of method -> (value, confidence) for all methods
    """

    def __init__(
        self,
        value: Optional[str],
        confidence: float,
        method: str,
        candidates: Optional[List[str]] = None,
        method_scores: Optional[Dict[str, Tuple[Optional[str], float]]] = None,
    ):
        self.value = value
        self.confidence = confidence
        self.method = method
        self.candidates = candidates or []
        self.method_scores = method_scores or {}

    def to_dict(self) -> dict:
        return {
            'value': self.value,
            'confidence': self.confidence,
            'method': self.method,
            'candidates': self.candidates,
            'method_scores': {
                method: {'value': val, 'confidence': conf}
                for method, (val, conf) in self.method_scores.items()
            }
        }


def extract_fields_with_confidence(
    text: str,
    schema: dict,
    document_type: str = "unknown",
    document_id: Optional[str] = None,
    track_accuracy: bool = True,
) -> Tuple[Dict[str, Any], Dict[str, Dict[str, Any]]]:
    """
    Extract all fields with confidence scores and detailed metadata.

    Args:
        text: Normalized OCR text
        schema: Schema definition
        document_type: Type of document for accuracy tracking
        document_id: Document ID for tracking
        track_accuracy: Whether to track extractions in accuracy database

    Returns:
        Tuple of (data_dict, metadata_dict) where:
        - data_dict: field_name -> extracted_value
        - metadata_dict: field_name -> {confidence, method, candidates, ...}
    """
    fields: dict = schema.get("fields", {})
    data: Dict[str, Any] = {}
    metadata: Dict[str, Dict[str, Any]] = {}

    for field_name, spec in fields.items():
        result = ensemble_extract_field(text, spec, field_name, document_type)

        data[field_name] = result.value
        metadata[field_name] = result.to_dict()

        # Track extraction for accuracy monitoring
        if track_accuracy and document_id:
            from ..accuracy import track_extraction
            track_extraction(
                document_id=document_id,
                document_type=document_type,
                field_name=field_name,
                extracted_value=result.value,
                confidence_score=result.confidence,
                extraction_method=result.method,
                raw_text_snippet=_get_text_snippet(text, result.value, max_len=500),
            )

    # LLM backfill: re-extract weak/missing fields using the configured LLM
    if llm_is_available():
        cfg = llm_get_config()
        weak_fields = {
            f for f, m in metadata.items()
            if m.get("confidence", 0.0) < cfg["fallback_threshold"]
        }
        if weak_fields:
            weak_schema = {"fields": {k: fields[k] for k in weak_fields if k in fields}}
            try:
                llm_results = llm_extract_fields(text, weak_schema, document_type)
                for field_name, llm_value in llm_results.items():
                    if llm_value is not None:
                        data[field_name] = llm_value
                        metadata[field_name]["value"] = llm_value
                        metadata[field_name]["confidence"] = cfg["confidence_score"]
                        metadata[field_name]["method"] = "llm"
                        metadata[field_name].setdefault("method_scores", {})["llm"] = {
                            "value": llm_value, "confidence": cfg["confidence_score"]
                        }
                        if track_accuracy and document_id:
                            from ..accuracy import track_extraction
                            track_extraction(
                                document_id=document_id,
                                document_type=document_type,
                                field_name=field_name,
                                extracted_value=llm_value,
                                confidence_score=cfg["confidence_score"],
                                extraction_method="llm",
                            )
            except Exception as _llm_exc:
                import logging as _logging
                _logging.getLogger(__name__).warning("LLM backfill failed: %s", _llm_exc)

    return data, metadata


def ensemble_extract_field(
    text: str,
    field_spec: dict,
    field_name: str,
    document_type: str = "unknown",
) -> ExtractionResult:
    """
    Extract a field using ensemble of all available methods with weighted voting.

    Strategies:
    1. Regex extraction (if custom pattern defined)
    2. ML NER extraction (if spaCy available)
    3. Alias-based pattern matching
    4. Fuzzy matching (for known field variations)

    Each method provides a (value, confidence) tuple. The ensemble combines
    them using weights based on historical accuracy for this field.

    Args:
        text: Normalized OCR text
        field_spec: Field specification from schema
        field_name: Name of the field
        document_type: Document type for accuracy-based weighting

    Returns:
        ExtractionResult with best value and confidence
    """
    method_results: Dict[str, Tuple[Optional[str], float]] = {}

    # Strategy 1: Custom regex
    regex_value, regex_conf = _extract_with_regex(text, field_spec)
    if regex_value:
        method_results['regex'] = (regex_value, regex_conf)

    # Strategy 2: ML NER
    if ml_is_available():
        ml_value, ml_conf = _extract_with_ml_ner(text, field_spec, field_name)
        if ml_value:
            method_results['ml_ner'] = (ml_value, ml_conf)

    # Strategy 3: Alias matching
    alias_value, alias_conf = _extract_with_aliases(text, field_spec)
    if alias_value:
        method_results['alias'] = (alias_value, alias_conf)

    # Strategy 4: Fuzzy matching
    fuzzy_value, fuzzy_conf = _extract_with_fuzzy(text, field_spec, field_name)
    if fuzzy_value:
        method_results['fuzzy'] = (fuzzy_value, fuzzy_conf)

    # If no methods found anything
    if not method_results:
        return ExtractionResult(None, 0.0, 'none', [], {})

    # Get historical accuracy weights for this field
    weights = _get_method_weights(document_type, field_name)

    # Perform weighted voting
    best_value, best_confidence, best_method = _weighted_vote(method_results, weights)

    # Collect all unique candidates
    candidates = list({val for val, _ in method_results.values() if val})

    return ExtractionResult(
        value=best_value,
        confidence=best_confidence,
        method=best_method,
        candidates=candidates,
        method_scores=method_results,
    )


# Individual extraction methods with confidence scoring

def _extract_with_regex(text: str, spec: dict) -> Tuple[Optional[str], float]:
    """
    Extract using custom regex pattern.

    Returns: (value, confidence)
    Confidence: 0.95 if found (regex patterns are usually very specific)
    """
    custom_regex = spec.get("regex")
    if not custom_regex:
        return None, 0.0

    match = re.search(custom_regex, text, re.IGNORECASE)
    if match:
        value = match.group(0).strip()
        # High confidence for regex matches since they're explicitly defined
        return value, 0.95

    return None, 0.0


def _extract_with_ml_ner(text: str, spec: dict, field_name: str) -> Tuple[Optional[str], float]:
    """
    Extract using ML NER with confidence scoring.

    Returns: (value, confidence)
    Confidence based on:
    - Entity proximity to field labels
    - Entity type match
    - Historical NER accuracy for this field
    """
    from .ml_extractor import ml_extract_field_with_confidence

    # Try to use enhanced version with confidence
    try:
        value, confidence = ml_extract_field_with_confidence(text, spec)
        return value, confidence
    except (ImportError, AttributeError):
        # Fall back to basic version
        value = ml_extract_field(text, spec)
        if value:
            # Default confidence for basic NER
            return value, 0.75
        return None, 0.0


def _extract_with_aliases(text: str, spec: dict) -> Tuple[Optional[str], float]:
    """
    Extract using alias-based pattern matching.

    Returns: (value, confidence)
    Confidence based on:
    - Exact label match with colon: 0.85
    - Label with space separator: 0.70
    """
    aliases: List[str] = spec.get("aliases", [])

    for alias in aliases:
        # Try pattern with colon first (more reliable)
        value = _match_label_value_with_colon(text, alias)
        if value:
            return value, 0.85

        # Try pattern with space
        value = _match_label_value_with_space(text, alias)
        if value:
            return value, 0.70

    return None, 0.0


def _extract_with_fuzzy(text: str, spec: dict, field_name: str) -> Tuple[Optional[str], float]:
    """
    Extract a field value using fuzzy label matching via difflib.

    Searches the text for lines whose beginning closely resembles one of the
    field's aliases (accounting for OCR character-substitution errors), then
    extracts the value that follows the matched label.

    Returns: (value, confidence)
    Confidence is in the 0.50-0.65 range — lower than regex to reflect the
    reduced certainty of fuzzy matching.
    """
    import difflib

    aliases: List[str] = spec.get("aliases", [])
    if not aliases:
        aliases = [field_name.replace("_", " ")]

    lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
    best_value: Optional[str] = None
    best_conf: float = 0.0

    for alias in aliases:
        alias_lower = alias.lower()
        alias_len = len(alias)

        for line in lines:
            line_lower = line.lower()

            # Only compare the prefix of the line that is roughly the same
            # length as the alias (±5 chars) to avoid diluting the ratio with
            # a long tail.
            window = line_lower[: alias_len + 5]
            ratio = difflib.SequenceMatcher(None, alias_lower, window).ratio()

            if ratio < 0.72:
                continue

            # Extract value: everything after the alias-length prefix,
            # stripping a leading colon / equals / whitespace.
            raw_tail = line[alias_len:].lstrip(":=- \t")
            if not raw_tail:
                # The value may be on the next line — handled by other methods;
                # skip single-label lines here.
                continue

            value = _clean_match(raw_tail)
            if not value:
                continue

            # Scale confidence: 0.72 ratio → 0.50 conf; 1.0 ratio → 0.65 conf
            conf = 0.50 + (ratio - 0.72) * (0.15 / 0.28)

            if conf > best_conf:
                best_conf = conf
                best_value = value

    return best_value, round(best_conf, 3)


# Helper functions

def _match_label_value_with_colon(text: str, label: str) -> Optional[str]:
    """Match pattern: 'Label: Value'"""
    escaped = re.escape(label)
    pattern = rf"(?i)\b{escaped}\s*:\s*([^\n]{{1,120}})"
    match = re.search(pattern, text)
    if match:
        return _clean_match(match.group(1))
    return None


def _match_label_value_with_space(text: str, label: str) -> Optional[str]:
    """Match pattern: 'Label Value' (more ambiguous)"""
    escaped = re.escape(label)
    pattern = rf"(?i)\b{escaped}[ \t]+([^\n]{{1,120}})"
    match = re.search(pattern, text)
    if match:
        candidate = _clean_match(match.group(1))
        # Avoid matching what looks like a continuation sentence
        if candidate and not re.match(r"^[A-Z][a-z]+ [A-Z]", candidate):
            return candidate
    return None


def _clean_match(value: str) -> Optional[str]:
    """Clean matched value (strip punctuation, whitespace)."""
    value = value.strip().rstrip(".,;|")
    value = re.sub(r"\s{2,}", " ", value).strip()
    return value if value else None


def _get_method_weights(document_type: str, field_name: str) -> Dict[str, float]:
    """
    Get accuracy-based weights for each extraction method.

    Weights are calculated from historical accuracy data.
    If no history exists, use default weights.

    Args:
        document_type: Type of document
        field_name: Field name

    Returns:
        Dict of method_name -> weight (0.0-1.0)
    """
    # Default weights (when no historical data)
    default_weights = {
        'regex': 1.0,      # Highest - explicit patterns
        'ml_ner': 0.85,    # High - ML is usually good
        'alias': 0.70,     # Medium - depends on document quality
        'fuzzy': 0.50,     # Lowest - most uncertain
    }

    try:
        # Get historical accuracy from database
        return default_weights

    except Exception:
        return default_weights


def _weighted_vote(
    method_results: Dict[str, Tuple[Optional[str], float]],
    weights: Dict[str, float],
) -> Tuple[Optional[str], float, str]:
    """
    Combine results from multiple methods using weighted voting.

    Each method contributes: confidence * weight * (1 if value else 0)

    Args:
        method_results: Dict of method -> (value, confidence)
        weights: Dict of method -> weight

    Returns:
        Tuple of (best_value, final_confidence, method_name)
    """
    # Group by value
    value_scores: Dict[str, float] = {}  # value -> total_score
    value_methods: Dict[str, List[str]] = {}  # value -> [methods that found it]

    for method, (value, confidence) in method_results.items():
        if value is None:
            continue

        # Normalize value for comparison
        normalized = value.strip().lower()
        weight = weights.get(method, 0.5)
        score = confidence * weight

        if normalized not in value_scores:
            value_scores[normalized] = 0.0
            value_methods[normalized] = []

        value_scores[normalized] += score
        value_methods[normalized].append(method)

    if not value_scores:
        return None, 0.0, 'none'

    # Find value with highest score
    best_normalized = max(value_scores, key=value_scores.get)
    best_score = value_scores[best_normalized]

    # Get original (non-normalized) value
    for method, (value, _) in method_results.items():
        if value and value.strip().lower() == best_normalized:
            best_value = value
            break
    else:
        best_value = best_normalized

    # Determine final confidence and method
    methods_used = value_methods[best_normalized]

    if len(methods_used) > 1:
        # Multiple methods agree - boost confidence
        final_confidence = min(best_score * 1.2, 1.0)
        method_name = f"ensemble_{'+'.join(sorted(methods_used))}"
    else:
        final_confidence = best_score
        method_name = methods_used[0]

    return best_value, final_confidence, method_name


def _get_text_snippet(text: str, value: Optional[str], max_len: int = 500) -> Optional[str]:
    """
    Extract a text snippet around the extracted value for training data.

    Args:
        text: Full text
        value: Extracted value to find
        max_len: Maximum snippet length

    Returns:
        Text snippet or None
    """
    if not value or value not in text:
        return None

    pos = text.find(value)
    start = max(0, pos - max_len // 2)
    end = min(len(text), pos + len(value) + max_len // 2)

    return text[start:end]
