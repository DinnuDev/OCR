"""
Validator — checks required fields, regex patterns, and JSON Schema constraints.

Public API
----------
Validator.validate(data, schema) -> (bool, list[str])
"""

import re
from typing import Any, Dict, List, Tuple


class Validator:
    """
    Two-layer validator:

    1. **Required-field check** — any field with ``"required": true`` must be
       non-null and non-empty.
    2. **Pattern check** — if a field spec contains ``"pattern"``, the cleaned
       value must fully match it.
    3. **JSON Schema validation** — if the ``jsonschema`` library is available,
       the data is also validated against a generated JSON Schema.  If the
       library is absent the first two checks still run (graceful degradation).
    """

    # ── Public interface ───────────────────────────────────────────────────────

    def validate(
        self, data: Dict[str, Any], schema: dict
    ) -> Tuple[bool, List[str]]:
        """
        Validate *data* against *schema*.

        Args:
            data:   Cleaned field dict from :mod:`cleaner`.
            schema: Parsed schema dictionary.

        Returns:
            A ``(valid, errors)`` tuple where *valid* is ``True`` only when
            *errors* is empty.
        """
        errors: List[str] = []
        fields: dict = schema.get("fields", {})

        # Layer 1: required + pattern
        for field_name, spec in fields.items():
            value = data.get(field_name)
            errors.extend(self._validate_field(field_name, value, spec))

        # Layer 2: jsonschema (optional dependency)
        if not errors:
            errors.extend(self._jsonschema_validate(data, schema))

        return (len(errors) == 0, errors)

    # ── Private helpers ────────────────────────────────────────────────────────

    def _validate_field(
        self, name: str, value: Any, spec: dict
    ) -> List[str]:
        """
        Check a single field for required-ness and regex pattern compliance.

        Args:
            name:  Field name (for error messages).
            value: Cleaned value (may be ``None``).
            spec:  Field specification dict from the schema.

        Returns:
            List of error strings (empty if the field is valid).
        """
        field_errors: List[str] = []

        required = spec.get("required", False)
        if required and (value is None or str(value).strip() == ""):
            field_errors.append(f"Required field '{name}' is missing or empty.")
            # No point doing a pattern check on a missing value
            return field_errors

        pattern = spec.get("pattern")
        if pattern and value is not None:
            str_value = str(value).strip()
            if not re.fullmatch(pattern, str_value):
                field_errors.append(
                    f"Field '{name}' value '{str_value}' does not match "
                    f"expected pattern '{pattern}'."
                )

        return field_errors

    def _jsonschema_validate(
        self, data: Dict[str, Any], schema: dict
    ) -> List[str]:
        """
        Validate *data* against a JSON Schema derived from *schema*.

        Falls back silently if the ``jsonschema`` package is not installed.

        Args:
            data:   Cleaned data dict.
            schema: OCR schema dict.

        Returns:
            List of JSON Schema validation error messages.
        """
        try:
            import jsonschema  # type: ignore
        except ImportError:
            return []

        json_schema = self._build_json_schema(schema)
        errors: List[str] = []
        try:
            validator = jsonschema.Draft7Validator(json_schema)
            for error in validator.iter_errors(data):
                errors.append(error.message)
        except Exception as exc:
            errors.append(f"JSON Schema validation error: {exc}")

        return errors

    @staticmethod
    def _build_json_schema(schema: dict) -> dict:
        """
        Convert the OCR schema into a JSON Schema object.

        Type mapping:
        - ``"string"`` → ``["string", "null"]``
        - ``"number"`` → ``["number", "integer", "null"]``
        - ``"date"``   → ``["string", "null"]``  (already normalised to ISO)
        - anything else → ``{}`` (no type constraint)

        Args:
            schema: OCR schema dict.

        Returns:
            JSON Schema dict compatible with ``jsonschema.Draft7Validator``.
        """
        _type_map = {
            "string": ["string", "null"],
            "number": ["number", "integer", "null"],
            "date": ["string", "null"],
        }

        properties: Dict[str, Any] = {}
        required_fields: List[str] = []

        for field_name, spec in schema.get("fields", {}).items():
            ocr_type = spec.get("type", "string")
            prop: Dict[str, Any] = {}

            json_type = _type_map.get(ocr_type)
            if json_type:
                prop["type"] = json_type

            # Re-apply pattern constraint at JSON Schema level as well
            pattern = spec.get("pattern")
            if pattern:
                prop["pattern"] = pattern

            properties[field_name] = prop

            if spec.get("required", False):
                required_fields.append(field_name)

        json_schema: Dict[str, Any] = {
            "type": "object",
            "properties": properties,
            "additionalProperties": True,
        }
        if required_fields:
            json_schema["required"] = required_fields

        return json_schema
