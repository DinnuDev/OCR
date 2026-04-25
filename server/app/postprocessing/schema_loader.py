"""
Schema registry — discovers, loads, and caches schemas from the schemas/ folder.

Public API
----------
SchemaLoader.load(doc_type)       -> dict
SchemaLoader.load_all()           -> dict[str, dict]
SchemaLoader.available_types()    -> list[str]
SchemaLoader.reload()             -> None
"""

import json
from pathlib import Path
from threading import Lock
from typing import Dict, List, Optional


class SchemaLoader:
    """
    Folder-based schema registry.

    Scans *schema_dir* for ``*.json`` files on first access and caches them
    in memory.  Call :meth:`reload` to invalidate the cache (e.g. after
    dropping a new schema file into the folder at runtime).

    Each JSON file must have a top-level ``"document_type"`` key whose value
    matches the file stem by convention (not enforced — the value in the file
    is authoritative).

    Args:
        schema_dir: Directory that contains the ``*.json`` schema files.
                    Defaults to ``<project-root>/schemas/``.
    """

    def __init__(self, schema_dir: Optional[Path] = None) -> None:
        if schema_dir is None:
            # server/schemas relative to this file (server/app/postprocessing/)
            schema_dir = Path(__file__).parent.parent.parent / "schemas"
        self._dir = Path(schema_dir)
        self._cache: Dict[str, dict] = {}
        self._lock = Lock()
        self._loaded = False

    # ── Public interface ───────────────────────────────────────────────────────

    def load(self, doc_type: str) -> dict:
        """
        Return the schema for *doc_type*.

        Args:
            doc_type: The ``document_type`` string (e.g. ``"invoice"``).

        Returns:
            The parsed schema dictionary.

        Raises:
            KeyError: If no schema is registered for *doc_type*.
        """
        self._ensure_loaded()
        if doc_type not in self._cache:
            raise KeyError(
                f"No schema found for document type '{doc_type}'. "
                f"Available: {self.available_types()}"
            )
        return self._cache[doc_type]

    def load_all(self) -> Dict[str, dict]:
        """Return a shallow copy of all registered schemas keyed by document type."""
        self._ensure_loaded()
        return dict(self._cache)

    def available_types(self) -> List[str]:
        """Return the list of registered document type names."""
        self._ensure_loaded()
        return list(self._cache.keys())

    def reload(self) -> None:
        """Invalidate the in-memory cache and re-scan the schema directory."""
        with self._lock:
            self._cache.clear()
            self._loaded = False
        self._ensure_loaded()

    # ── Private helpers ────────────────────────────────────────────────────────

    def _ensure_loaded(self) -> None:
        """Load schemas from disk if the cache is empty."""
        if self._loaded:
            return
        with self._lock:
            if self._loaded:
                return
            self._load_from_disk()
            self._loaded = True

    def _load_from_disk(self) -> None:
        """
        Scan the schema directory and parse every ``*.json`` file.

        - The ``document_type`` key in the JSON is used as the registry key.
        - Files that cannot be parsed are skipped with a warning, so a single
          malformed schema does not break the entire registry.
        """
        if not self._dir.exists():
            print(f"[SchemaLoader] Warning: schema directory not found: {self._dir}")
            return

        for path in sorted(self._dir.glob("*.json")):
            try:
                schema = json.loads(path.read_text(encoding="utf-8"))
                doc_type = schema.get("document_type")
                if not doc_type:
                    print(f"[SchemaLoader] Skipping {path.name}: missing 'document_type'")
                    continue
                if "fields" not in schema or not isinstance(schema["fields"], dict):
                    print(f"[SchemaLoader] Skipping {path.name}: missing or invalid 'fields'")
                    continue
                self._cache[doc_type] = schema
                print(f"[SchemaLoader] Loaded schema '{doc_type}' from {path.name}")
            except (json.JSONDecodeError, OSError) as exc:
                print(f"[SchemaLoader] Error loading {path.name}: {exc}")
