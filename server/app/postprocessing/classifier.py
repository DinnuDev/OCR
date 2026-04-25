"""
Document-type classifier — keyword scoring against registered hint sets.

Public API
----------
classify_document(text, schema_types) -> str
register_keywords(doc_type, keywords)  -> None
"""

from typing import Dict, List, Optional

# Default keyword hints per document type.
# These are intentionally distinct phrases that strongly signal each type.
# The OCRProcessor can call register_keywords() to extend this registry
# for newly added schemas.
_KEYWORD_HINTS: Dict[str, List[str]] = {
    "invoice": [
        "invoice",
        "inv no",
        "bill to",
        "amount due",
        "tax invoice",
        "purchase order",
        "payable",
    ],
    "receipt": [
        "receipt",
        "payment received",
        "paid",
        "change due",
        "transaction",
        "cashier",
        "cash back",
    ],
    "form": [
        "form",
        "applicant",
        "signature",
        "declaration",
        "date of birth",
        "dob",
        "tick",
        "check box",
    ],
}


def classify_document(text: str, schema_types: Optional[List[str]] = None) -> str:
    """
    Classify a document by scoring keyword hits in the normalized text.

    For each candidate document type, every registered keyword that appears
    in the lowercased text contributes +1 to that type's score.  The type
    with the highest score is returned.  Ties are broken by the order of
    *schema_types* (or the internal hint dictionary order).

    Args:
        text:         Normalized OCR text.
        schema_types: Restrict classification to these registered types.
                      If *None*, all registered types are considered.

    Returns:
        The best-matching ``document_type`` string, or ``"unknown"`` when
        no keywords match at all.
    """
    lower_text = text.lower()
    types_to_check: List[str] = (
        schema_types if schema_types is not None else list(_KEYWORD_HINTS.keys())
    )

    scores: Dict[str, int] = {}
    for doc_type in types_to_check:
        hints = _KEYWORD_HINTS.get(doc_type, [])
        scores[doc_type] = sum(1 for kw in hints if kw in lower_text)

    if not scores or max(scores.values()) == 0:
        return "unknown"

    return max(scores, key=lambda k: scores[k])


def register_keywords(doc_type: str, keywords: List[str]) -> None:
    """
    Register (or replace) keyword hints for a document type.

    Useful for dynamically adding classification support for new schema types
    discovered at runtime.

    Args:
        doc_type: The ``document_type`` string used in the schema.
        keywords: List of keyword/phrase strings (case-insensitive).
    """
    _KEYWORD_HINTS[doc_type] = [kw.lower() for kw in keywords]
