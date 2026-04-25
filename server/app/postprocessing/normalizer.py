"""
Text normalization for OCR post-processing.

Public API
----------
normalize_text(raw_text: str) -> str
"""

import re
import unicodedata
from collections import Counter
from typing import List


def normalize_text(raw_text: str) -> str:
    """
    Normalize raw OCR text through a sequence of cleaning steps:

    1. Unicode NFKC normalization (collapses ligatures, half-width chars, etc.)
    2. Line-ending standardization (CRLF / CR → LF)
    3. Context-aware 0 ↔ O substitution correction
    4. Repeated header/footer removal (lines appearing 3+ times)
    5. Horizontal-whitespace collapse (tabs / multiple spaces → single space)
    6. Excessive blank-line collapse (3+ consecutive newlines → 2)

    Args:
        raw_text: The raw string returned by an OCR engine.

    Returns:
        Cleaned, normalized text ready for classification and field extraction.
    """
    if not raw_text:
        return ""

    text = unicodedata.normalize("NFKC", raw_text)
    text = text.replace("\r\n", "\n").replace("\r", "\n")
    text = _fix_zero_oh(text)
    text = _remove_repeated_patterns(text)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


# ── Private helpers ────────────────────────────────────────────────────────────

def _fix_zero_oh(text: str) -> str:
    """
    Context-aware 0 ↔ O character correction.

    Rules:
    - ``O`` surrounded by digits       → replaced with ``0``  (e.g. "1O2" → "102")
    - ``0`` between two uppercase letters → replaced with ``O``  (e.g. "G0D" → "GOD")

    Only unambiguous contexts are corrected to avoid corrupting data.
    """
    # digit O digit  →  digit 0 digit
    text = re.sub(r"(?<=\d)O(?=\d)", "0", text)
    # UPPER 0 UPPER  →  UPPER O UPPER
    text = re.sub(r"(?<=[A-Z])0(?=[A-Z])", "O", text)
    return text


def _remove_repeated_patterns(text: str, min_repeats: int = 3) -> str:
    """
    Remove lines that appear *min_repeats* or more times across the document.

    These are typically page headers, footers, or watermarks that the OCR
    engine emits once per page.

    Args:
        text:        Normalized text (LF line endings).
        min_repeats: Minimum occurrence count before a line is stripped.

    Returns:
        Text with repeated boilerplate lines removed.
    """
    lines = text.split("\n")
    stripped = [ln.strip() for ln in lines]
    counts: Counter = Counter(s for s in stripped if s)
    repeated = {line for line, count in counts.items() if count >= min_repeats}
    filtered = [ln for ln, s in zip(lines, stripped) if s not in repeated]
    return "\n".join(filtered)
