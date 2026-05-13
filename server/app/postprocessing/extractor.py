"""
Field extractor — regex + ML NER + alias-label matching against normalized OCR text.

Extraction strategies (tried in order per field):
  1. Custom ``regex`` defined in the field spec.
  2. User-trained regex from custom_patterns.json (document_type → field → pattern).
  3. ML Named Entity Recognition via spaCy (``ml_extractor``).
  4. Alias/label-value pattern matching.

Public API
----------
extract_fields(text, schema) -> dict
"""

import json
import re
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from .ml_extractor import ml_extract_field, is_available as ml_is_available

# ── custom patterns loader ─────────────────────────────────────────────────

_CUSTOM_PATTERNS_PATH = Path(__file__).parent.parent.parent / "data" / "custom_patterns.json"
_custom_patterns_cache: Optional[Dict[str, Any]] = None
_custom_patterns_mtime: float = 0.0


def _load_custom_patterns() -> Dict[str, Any]:
    """Load custom regex patterns from disk, refreshing when the file changes."""
    global _custom_patterns_cache, _custom_patterns_mtime
    try:
        if _CUSTOM_PATTERNS_PATH.exists():
            mtime = _CUSTOM_PATTERNS_PATH.stat().st_mtime
            if _custom_patterns_cache is None or mtime != _custom_patterns_mtime:
                _custom_patterns_cache = json.loads(_CUSTOM_PATTERNS_PATH.read_text())
                _custom_patterns_mtime = mtime
    except Exception:
        pass
    return _custom_patterns_cache or {}


def extract_fields(text: str, schema: dict, document_type: str = "unknown") -> Dict[str, Any]:
    """
    Extract all fields defined in *schema* from *text*.

    For every field the extractor tries, in order:
    1. Custom ``regex`` pattern (if defined in the field spec).
    2. User-trained regex from custom_patterns.json for this document_type.
    3. ML NER (spaCy).
    4. Label–value patterns.

    The first successful match is used.  If nothing is found the field is
    set to ``None``.

    Args:
        text:          Normalized OCR text.
        schema:        Parsed schema dictionary (must contain a ``"fields"`` mapping).
        document_type: Document type for custom pattern lookup.

    Returns:
        Dictionary mapping field names to their extracted raw string values
        (or ``None`` if not found).
    """
    fields: dict = schema.get("fields", {})
    result: Dict[str, Any] = {}
    custom_type_patterns = _load_custom_patterns().get(document_type, {})

    for field_name, spec in fields.items():
        value = _extract_single(text, spec, field_name, custom_type_patterns)
        result[field_name] = value

    return result

def _extract_single(text: str, spec: dict, field_name: str = "", custom_type_patterns: Optional[Dict] = None) -> Optional[str]:
    """
    Try all extraction strategies for one field spec and return the first hit.

    Args:
        text:                Normalized OCR text.
        spec:                Field specification dict from the schema.
        field_name:          Field name, used for custom pattern lookup.
        custom_type_patterns: Per-type patterns from custom_patterns.json.

    Returns:
        Matched raw string value, or ``None``.
    """
    # 1. Schema-level custom regex
    custom_regex = spec.get("regex")
    if custom_regex:
        match = re.search(custom_regex, text, re.IGNORECASE)
        if match:
            return match.group(0).strip()

    # 2. User-trained regex from custom_patterns.json
    if custom_type_patterns and field_name:
        trained_pattern = custom_type_patterns.get(field_name)
        if trained_pattern:
            try:
                match = re.search(trained_pattern, text, re.IGNORECASE)
                if match:
                    return match.group(0).strip()
            except re.error:
                pass  # Ignore malformed patterns

    # 3. ML NER
    ml_value = ml_extract_field(text, spec)
    if ml_value is not None:
        return ml_value

    # 4. Alias / label-value matching
    aliases: List[str] = spec.get("aliases", [])
    for alias in aliases:
        value = _match_label_value(text, alias)
        if value is not None:
            return value

    return None

def _match_label_value(text: str, label: str) -> Optional[str]:
    """
    Search for ``<label>: <value>`` or ``<label> <value>`` in *text*.

    The value capture group stops at a newline or a run of 3+ spaces so
    that adjacent fields on the same line are not accidentally absorbed.

    Args:
        text:  Normalized OCR text.
        label: The alias to search for (case-insensitive).

    Returns:
        Captured value string (stripped), or ``None``.
    """
    escaped = re.escape(label)

    
    pattern_a = rf"(?i)\b{escaped}\s*:\s*([^\n]{{1,120}})"
    m = re.search(pattern_a, text)
    if m:
        return _clean_match(m.group(1))

    
    pattern_b = rf"(?i)\b{escaped}[ \t]+([^\n]{{1,120}})"
    m = re.search(pattern_b, text)
    if m:
        candidate = _clean_match(m.group(1))
        
        if candidate and not re.match(r"^[A-Z][a-z]+ [A-Z]", candidate):
            return candidate

    return None

def _clean_match(value: str) -> Optional[str]:
    """
    Strip trailing punctuation, excess whitespace, and common OCR noise from a
    matched value.

    Returns ``None`` if the cleaned value is empty.
    """
    
    value = value.strip().rstrip(".,;|")
    
    value = re.sub(r"\s{2,}", " ", value).strip()
    return value if value else None

def extract_fields_with_candidates(
    text: str, schema: dict
) -> Tuple[Dict[str, Any], Dict[str, List[str]]]:
    """
    Like :func:`extract_fields` but also collects *every* candidate value found
    for each field across all extraction strategies (no early return on first
    match).

    Args:
        text:   Normalized OCR text.
        schema: Parsed schema dictionary.

    Returns:
        Tuple of:

        - ``data``       — best-match dict (same structure as
          :func:`extract_fields`; first unique candidate, or ``None``).
        - ``candidates`` — mapping of field name → ordered list of unique raw
          candidate strings (may be empty).
    """
    fields: dict = schema.get("fields", {})
    data: Dict[str, Any] = {}
    candidates: Dict[str, List[str]] = {}

    for field_name, spec in fields.items():
        raw_cands = _collect_all_candidates(text, spec)
        
        seen: set = set()
        unique: List[str] = []
        for c in raw_cands:
            key = c.strip().lower()
            if key and key not in seen:
                seen.add(key)
                unique.append(c.strip())
        candidates[field_name] = unique
        data[field_name] = unique[0] if unique else None

    return data, candidates

def _collect_all_candidates(text: str, spec: dict) -> List[str]:
    """
    Run every extraction strategy and collect *all* matches — no early return.

    Args:
        text: Normalized OCR text.
        spec: Field specification dict from the schema.

    Returns:
        List of raw matched strings (may contain duplicates before dedup).
    """
    found: List[str] = []

    
    custom_regex = spec.get("regex")
    if custom_regex:
        for m in re.finditer(custom_regex, text, re.IGNORECASE):
            val = m.group(0).strip()
            if val:
                found.append(val)

    
    ml_val = ml_extract_field(text, spec)
    if ml_val:
        found.append(ml_val)

    
    aliases: List[str] = spec.get("aliases", [])
    for alias in aliases:
        val = _match_label_value(text, alias)
        if val is not None:
            found.append(val)

    return found
