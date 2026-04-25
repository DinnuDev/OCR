"""
Data cleaner — coerces raw extracted strings into typed Python values.

Public API
----------
clean_data(data, schema) -> dict
"""

import re
from typing import Any, Dict, List, Optional, Union


# ── Public interface ───────────────────────────────────────────────────────────

def clean_data(data: Dict[str, Any], schema: dict) -> Dict[str, Any]:
    """
    Coerce each field in *data* to the type declared in *schema*.

    Unsupported or unknown types are left as-is (raw string).
    Fields with a ``None`` value are left as ``None``.

    Args:
        data:   Raw field dict produced by :mod:`extractor`.
        schema: Parsed schema dictionary.

    Returns:
        New dict with the same keys but typed values.
    """
    fields: dict = schema.get("fields", {})
    cleaned: Dict[str, Any] = {}

    for field_name, raw_value in data.items():
        if raw_value is None:
            cleaned[field_name] = None
            continue

        spec = fields.get(field_name, {})
        field_type = spec.get("type", "string")
        date_formats: List[str] = spec.get("date_formats", [])

        if field_type == "date":
            cleaned[field_name] = _parse_date(raw_value, date_formats)
        elif field_type == "number":
            cleaned[field_name] = _parse_number(raw_value)
        else:
            cleaned[field_name] = _clean_string(raw_value)

    return cleaned


# ── Private helpers ────────────────────────────────────────────────────────────

_DEFAULT_DATE_FORMATS = [
    "%d/%m/%Y",
    "%m/%d/%Y",
    "%Y-%m-%d",
    "%d-%m-%Y",
    "%d %B %Y",
    "%d %b %Y",
    "%B %d, %Y",
    "%b %d, %Y",
    "%d.%m.%Y",
    "%Y/%m/%d",
]


def _parse_date(raw: str, extra_formats: List[str]) -> Optional[str]:
    """
    Parse a raw date string and return ISO 8601 ``"YYYY-MM-DD"`` format.

    Tries *extra_formats* first (schema-specific), then the built-in defaults.

    Args:
        raw:           The raw date string from OCR.
        extra_formats: Additional strptime format strings from the schema.

    Returns:
        ``"YYYY-MM-DD"`` string, or ``None`` if all formats fail.
    """
    from datetime import datetime

    clean = raw.strip()
    for fmt in extra_formats + _DEFAULT_DATE_FORMATS:
        try:
            return datetime.strptime(clean, fmt).strftime("%Y-%m-%d")
        except ValueError:
            continue
    return None


def _parse_number(raw: str) -> Optional[Union[int, float]]:
    """
    Parse a raw currency / numeric string into a Python number.

    Handles:
    - Currency symbols (₹ $ £ € ¥)
    - Thousands separators (commas, spaces)
    - Indian lakh notation: ``1,23,456`` → ``123456``
    - Negative numbers

    Args:
        raw: The raw numeric string from OCR.

    Returns:
        ``int`` if the value has no fractional part, ``float`` otherwise,
        or ``None`` if parsing fails.
    """
    # Remove currency symbols and whitespace
    clean = re.sub(r"[^\d.,\-]", "", raw.strip())

    # Handle Indian lakh notation (e.g. "1,23,456" or "12,34,567.50")
    # Detect: groups of 2 digits after the first group
    if re.match(r"^\d{1,2}(?:,\d{2})+(?:,\d{3})?(?:\.\d+)?$", clean):
        clean = clean.replace(",", "")
    else:
        # Standard thousands: remove commas only when grouped in 3s
        clean = re.sub(r"(?<=\d),(?=\d{3}(?:[,.]|$))", "", clean)

    try:
        num = float(clean)
        return int(num) if num == int(num) else num
    except (ValueError, TypeError):
        return None


def _clean_string(raw: str) -> str:
    """
    Normalise a plain string value: collapse internal whitespace and strip
    leading/trailing whitespace.

    Args:
        raw: Raw string from OCR extraction.

    Returns:
        Cleaned string.
    """
    return re.sub(r"\s+", " ", raw).strip()
