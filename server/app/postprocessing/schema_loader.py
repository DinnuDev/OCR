"""
Schema registry — loads and caches schemas from the database.

Public API
----------
SchemaLoader.load(doc_type)       -> dict
SchemaLoader.load_all()           -> dict[str, dict]
SchemaLoader.available_types()    -> list[str]
SchemaLoader.reload()             -> None
"""

from threading import Lock
from typing import Dict, List, Optional


class SchemaLoader:
    """
    Database-backed schema registry.

    Reads all schemas from the SQLite database on first access and caches them
    in memory.  Call :meth:`reload` to invalidate the cache after a schema is
    saved or deleted via the API.
    """

    def __init__(self) -> None:
        self._cache: Dict[str, dict] = {}
        self._lock = Lock()
        self._loaded = False

    # ── Public interface ───────────────────────────────────────────────────────

    def load(self, doc_type: str) -> dict:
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
        """Invalidate the in-memory cache and reload from the database."""
        with self._lock:
            self._cache.clear()
            self._loaded = False
        self._ensure_loaded()

    # ── Private helpers ────────────────────────────────────────────────────────

    def _ensure_loaded(self) -> None:
        if self._loaded:
            return
        with self._lock:
            if self._loaded:
                return
            self._load_from_db()
            self._loaded = True

    def _load_from_db(self) -> None:
        from ..database import db_get_all_schemas
        schemas = db_get_all_schemas()
        valid = 0
        for doc_type, schema in schemas.items():
            if not schema.get("document_type"):
                schema["document_type"] = doc_type
            if "fields" not in schema or not isinstance(schema["fields"], dict):
                print(f"[SchemaLoader] Skipping '{doc_type}': missing or invalid 'fields'")
                continue
            self._cache[doc_type] = schema
            valid += 1
        if valid:
            print(f"[SchemaLoader] Loaded {valid} schema(s) from database")
