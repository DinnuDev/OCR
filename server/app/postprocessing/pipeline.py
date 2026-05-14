"""
OCR post-processing pipeline — orchestrates all stages into one call.

Public API
----------
OCRProcessor()
    .process(raw_text, document_type=None) -> ProcessResult
    .reload_schemas()
"""

from typing import Any, Dict, List, Optional

from .classifier import classify_document, register_keywords
from .cleaner import clean_data
from .extractor import extract_fields, extract_fields_with_candidates
from .normalizer import normalize_text
from .schema_loader import SchemaLoader
from .validator import Validator

try:
    from ..metrics import extraction_confidence_score as _conf_metric
except Exception:
    _conf_metric = None  # type: ignore[assignment]

_rule_engine_instance = None

def _get_rule_engine():
    global _rule_engine_instance
    if _rule_engine_instance is None:
        from ..rules import RuleEngine
        _rule_engine_instance = RuleEngine()
    return _rule_engine_instance

class ProcessResult:
    """
    Immutable result of one pipeline run.

    Attributes:
        document_type: Detected (or forced) document type, or ``"unknown"``.
        data:          Cleaned, typed field dict.  ``None`` values indicate
                       fields not found in the text.
        valid:         ``True`` if *data* passes all schema constraints.
        errors:        List of validation error messages (empty when valid).
        confidence:    Optional dict of field_name -> confidence metadata.
    """

    __slots__ = ("document_type", "data", "candidates", "valid", "errors", "rule_result", "confidence")

    def __init__(
        self,
        document_type: str,
        data: Dict[str, Any],
        valid: bool,
        errors: List[str],
        candidates: Optional[Dict[str, List[str]]] = None,
        rule_result: Optional[Dict[str, Any]] = None,
        confidence: Optional[Dict[str, Any]] = None,
    ) -> None:
        self.document_type = document_type
        self.data = data
        self.candidates: Dict[str, List[str]] = candidates if candidates is not None else {}
        self.valid = valid
        self.errors = errors
        self.rule_result: Optional[Dict[str, Any]] = rule_result
        self.confidence: Dict[str, Any] = confidence if confidence is not None else {}

    def to_dict(self) -> dict:
        d = {
            "document_type": self.document_type,
            "data": self.data,
            "candidates": self.candidates,
            "valid": self.valid,
            "errors": self.errors,
        }
        if self.rule_result is not None:
            d["rule_result"] = self.rule_result
        if self.confidence:
            d["confidence"] = self.confidence
        return d

class OCRProcessor:
    """
    Full pipeline: normalize -> classify -> extract -> clean -> validate.

    Schema-driven: schemas are loaded from the database.  Save a new schema
    via the API and call :meth:`reload_schemas` to make it available.
    """

    def __init__(self) -> None:
        self._loader = SchemaLoader()
        self._validator = Validator()
        self._current_doc_id: Optional[str] = None  # For accuracy tracking
        self._use_ml_extraction: bool = True  # Enable ML extraction by default
        
        self._sync_classifier_keywords()

    

    def process(
        self, raw_text: str, document_type: Optional[str] = None, document_id: Optional[str] = None
    ) -> ProcessResult:
        """
        Run the full post-processing pipeline on *raw_text*.

        Args:
            raw_text:      Raw OCR output string.
            document_type: If supplied, skip classification and use this type
                           directly.  Must match a registered schema type.
            document_id:   Optional document ID for accuracy tracking.

        Returns:
            :class:`ProcessResult` with the extracted, cleaned, and validated
            data.
        """
        # Store document ID for tracking
        self._current_doc_id = document_id
        
        normalized = normalize_text(raw_text)

        
        if document_type:
            doc_type = document_type
        else:
            available = self._loader.available_types()
            doc_type = classify_document(normalized, available)

        
        if doc_type != "unknown":
            try:
                schema = self._loader.load(doc_type)
                return self._run_pipeline(normalized, doc_type, schema)
            except KeyError:
                doc_type = "unknown"

        
        if doc_type == "unknown":
            return self._try_all_schemas(normalized)

        
        return ProcessResult("unknown", {}, False, ["No matching schema found."])

    def reload_schemas(self) -> None:
        """Reload schemas from disk and resync the classifier keyword registry."""
        self._loader.reload()
        self._sync_classifier_keywords()

    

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
        # Use ML-enhanced extraction if enabled, fallback to basic extraction
        confidence_metadata = {}
        raw_candidates = {}
        
        if self._use_ml_extraction:
            try:
                from .enhanced_extractor import extract_fields_with_confidence
                raw_fields, confidence_metadata = extract_fields_with_confidence(
                    text=text,
                    schema=schema,
                    document_type=doc_type,
                    document_id=self._current_doc_id,
                    track_accuracy=True,
                )
                # Extract candidates from metadata
                raw_candidates = {
                    field_name: meta.get('candidates', [])
                    for field_name, meta in confidence_metadata.items()
                }
            except Exception as e:
                # Fallback to basic extraction if ML extraction fails
                import logging
                logging.getLogger(__name__).warning(f"ML extraction failed, using basic: {e}")
                raw_fields, raw_candidates = extract_fields_with_candidates(text, schema)
        else:
            # Use basic extraction
            raw_fields, raw_candidates = extract_fields_with_candidates(text, schema)
        
        cleaned = clean_data(raw_fields, schema)
        valid, errors = self._validator.validate(cleaned, schema)

        # Record average extraction confidence to Prometheus
        if _conf_metric is not None and confidence_metadata:
            try:
                scores = [
                    m["score"]
                    for m in confidence_metadata.values()
                    if isinstance(m, dict) and "score" in m
                ]
                if scores:
                    _conf_metric.labels(document_type=doc_type or "unknown").observe(
                        sum(scores) / len(scores)
                    )
            except Exception:
                pass

        
        rule_result: Optional[Dict[str, Any]] = None
        try:
            from ..rules import RuleEngine, resolve_conflicts
            from ..database import db_get_rules
            raw_rules = db_get_rules(document_type=doc_type, active_only=True)
            if raw_rules:
                engine = _get_rule_engine()
                eval_out = engine.evaluate(doc_type, cleaned, raw_rules, mode="ALL_MATCH")
                matched = [r for r in eval_out["matched_rules"] if r.get("matched")]
                conflict = resolve_conflicts(matched, strategy="PRIORITY_BASED")
                rule_result = {
                    "decision":           conflict.get("decision"),
                    "winning_rule":       conflict.get("winning_rule"),
                    "matched_rule_count": len(matched),
                    "conflict_resolution": conflict,
                    "evaluation_trace":   eval_out["matched_rules"],
                }
        except Exception as _re_exc:  
            import logging as _log
            _log.getLogger(__name__).warning("Rule engine skipped: %s", _re_exc)

        return ProcessResult(
            doc_type, cleaned, valid, errors,
            candidates=raw_candidates,
            rule_result=rule_result,
            confidence=confidence_metadata,
        )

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
