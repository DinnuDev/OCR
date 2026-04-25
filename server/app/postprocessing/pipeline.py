"""
OCR post-processing pipeline — orchestrates all stages into one call.

Public API
----------
OCRProcessor(schema_dir)
    .process(raw_text, document_type=None) -> ProcessResult
    .reload_schemas()
"""

from pathlib import Path
from typing import Any, Dict, List, Optional

from .classifier import classify_document, register_keywords
from .cleaner import clean_data
from .extractor import extract_fields
from .normalizer import normalize_text
from .schema_loader import SchemaLoader
from .validator import Validator


class ProcessResult:
    """
    Immutable result of one pipeline run.

    Attributes:
        document_type: Detected (or forced) document type, or ``"unknown"``.
        data:          Cleaned, typed field dict.  ``None`` values indicate
                       fields not found in the text.
        valid:         ``True`` if *data* passes all schema constraints.
        errors:        List of validation error messages (empty when valid).
    """

    __slots__ = ("document_type", "data", "valid", "errors")

    def __init__(
        self,
        document_type: str,
        data: Dict[str, Any],
        valid: bool,
        errors: List[str],
    ) -> None:
        self.document_type = document_type
        self.data = data
        self.valid = valid
        self.errors = errors

    def to_dict(self) -> dict:
        return {
            "document_type": self.document_type,
            "data": self.data,
            "valid": self.valid,
            "errors": self.errors,
        }


class OCRProcessor:
    """
    Full pipeline: normalize → classify → extract → clean → validate.

    The processor is schema-driven: no document-type logic is baked into the
    code.  Add a new ``*.json`` file to the schemas directory and call
    :meth:`reload_schemas` — the new type is immediately available.

    Args:
        schema_dir: Path to the directory containing ``*.json`` schema files.
                    Defaults to ``<project-root>/schemas/``.
    """

    def __init__(self, schema_dir: Optional[Path] = None) -> None:
        self._loader = SchemaLoader(schema_dir)
        self._validator = Validator()
        # Register classifier keywords from all loaded schemas at startup
        self._sync_classifier_keywords()

    # ── Public interface ───────────────────────────────────────────────────────

    def process(
        self, raw_text: str, document_type: Optional[str] = None
    ) -> ProcessResult:
        """
        Run the full post-processing pipeline on *raw_text*.

        Args:
            raw_text:      Raw OCR output string.
            document_type: If supplied, skip classification and use this type
                           directly.  Must match a registered schema type.

        Returns:
            :class:`ProcessResult` with the extracted, cleaned, and validated
            data.
        """
        # Stage 1: normalise
        normalized = normalize_text(raw_text)

        # Stage 2: classify (unless caller forced a type)
        if document_type:
            doc_type = document_type
        else:
            available = self._loader.available_types()
            doc_type = classify_document(normalized, available)

        # Stage 3-5: extract → clean → validate against the matched schema
        if doc_type != "unknown":
            try:
                schema = self._loader.load(doc_type)
                return self._run_pipeline(normalized, doc_type, schema)
            except KeyError:
                doc_type = "unknown"

        # Fallback: try every schema and return the best-scoring result
        if doc_type == "unknown":
            return self._try_all_schemas(normalized)

        # Should be unreachable, but satisfy the type checker
        return ProcessResult("unknown", {}, False, ["No matching schema found."])

    def reload_schemas(self) -> None:
        """Reload schemas from disk and resync the classifier keyword registry."""
        self._loader.reload()
        self._sync_classifier_keywords()

    # ── Private helpers ────────────────────────────────────────────────────────

    def _run_pipeline(
        self, text: str, doc_type: str, schema: dict
    ) -> ProcessResult:
        """
        Stages 3–5: extract, clean, and validate.

        Args:
            text:     Normalized OCR text.
            doc_type: Document type string.
            schema:   Parsed schema dict.

        Returns:
            A :class:`ProcessResult`.
        """
        raw_fields = extract_fields(text, schema)
        cleaned = clean_data(raw_fields, schema)
        valid, errors = self._validator.validate(cleaned, schema)
        return ProcessResult(doc_type, cleaned, valid, errors)

    def _try_all_schemas(self, text: str) -> ProcessResult:
        """
        When classification returns ``"unknown"``, run the pipeline against
        every registered schema and pick the result with the most non-null
        fields (tie-broken by validity).

        Args:
            text: Normalized OCR text.

        Returns:
            Best-scoring :class:`ProcessResult`, or a bare ``"unknown"`` result
            when no schemas are registered.
        """
        all_schemas = self._loader.load_all()
        if not all_schemas:
            return ProcessResult("unknown", {}, False, ["No schemas registered."])

        best: Optional[ProcessResult] = None
        best_score = -1

        for dt, schema in all_schemas.items():
            candidate = self._run_pipeline(text, dt, schema)
            non_null = sum(1 for v in candidate.data.values() if v is not None)
            score = non_null + (5 if candidate.valid else 0)
            if score > best_score:
                best_score = score
                best = candidate

        return best if best is not None else ProcessResult("unknown", {}, False, [])

    def _sync_classifier_keywords(self) -> None:
        """
        Register classifier keyword hints for every loaded schema.

        Each schema may carry a top-level ``"classifier_hints"`` list.  If
        absent the type name itself is used as a single keyword so that at
        minimum the document type token in the text triggers a match.
        """
        for doc_type, schema in self._loader.load_all().items():
            hints: List[str] = schema.get("classifier_hints", [doc_type])
            register_keywords(doc_type, hints)
