"""
Local SQLite database — single .db file for all OCR Engine data.

Encryption (column-level only)
───────────────────────────────
  The database file itself is NOT encrypted, making it portable across machines.
  Sensitive columns (file_data, ocr_text, totp_secret, password_hash) are 
  encrypted using AES-256-GCM with the storage key for data-in-transit security.

Account binding
───────────────
  All data is protected by server/data/.storage_key which is written with
  restricted OS permissions on creation. The web interface additionally
  requires username + password + TOTP.

Portability
───────────
  The database file can be copied to other machines. The storage key is
  regenerated on first run if missing, allowing the database to be read.
  Only encrypted column data requires the original key to decrypt.

Background processing
─────────────────────
  Uploads insert a row into ocr_jobs (status='queued'). The FastAPI process
  claims and processes the job immediately via a BackgroundTask. The
  standalone worker (server/worker.py) also polls this table, processing any
  jobs that were missed while the web server was not running.
"""
from __future__ import annotations

import base64
import json
import os
import re
import sqlite3 as _std_sqlite
import threading
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional, Tuple

from .config import DATA_DIR
from .crypto import (
    decrypt_text,
    encrypt_text,
)

# Always use standard SQLite (no file-level encryption for portability)
_sqlite_impl = _std_sqlite
_SQLCIPHER = False

DB_PATH: Path = Path(os.environ["OCR_DB_PATH"]) if os.environ.get("OCR_DB_PATH") else DATA_DIR / "ocr_engine.db"

# ── PostgreSQL connection pool (activated via DATABASE_URL env var) ───────────

DATABASE_URL: str = os.environ.get("DATABASE_URL", "").strip()
_USE_POSTGRES: bool = DATABASE_URL.startswith(("postgresql://", "postgres://"))

if _USE_POSTGRES:
    try:
        import psycopg2  # type: ignore[import-not-found]
        import psycopg2.pool  # type: ignore[import-not-found]
        import psycopg2.extras  # type: ignore[import-not-found]
    except ImportError as _pg_err:
        raise ImportError(
            "DATABASE_URL points to PostgreSQL but psycopg2 is not installed. "
            "Add psycopg2-binary to requirements.txt."
        ) from _pg_err

    _pg_pool: Optional["psycopg2.pool.ThreadedConnectionPool"] = None
    _pg_pool_lock = threading.Lock()

    def _get_pg_pool():
        global _pg_pool
        if _pg_pool is None:
            with _pg_pool_lock:
                if _pg_pool is None:
                    _pg_pool = psycopg2.pool.ThreadedConnectionPool(
                        minconn=2,
                        maxconn=20,
                        dsn=DATABASE_URL,
                    )
                    print("[DB] PostgreSQL connection pool created (min=2, max=20)")
        return _pg_pool


def _normalize_sql_pg(sql: str) -> str:
    """Convert SQLite-style SQL to PostgreSQL-compatible SQL.

    Handles:
      - ``?`` positional placeholders  →  ``%s``
      - ``datetime('now')``            →  ``NOW()``
      - ``INSERT OR IGNORE INTO``      →  ``INSERT INTO … ON CONFLICT DO NOTHING``
    """
    sql = sql.replace("?", "%s")
    sql = re.sub(r"datetime\('now'\)", "NOW()", sql, flags=re.IGNORECASE)
    if re.search(r"\bINSERT\s+OR\s+IGNORE\b", sql, re.IGNORECASE):
        sql = re.sub(
            r"\bINSERT\s+OR\s+IGNORE\s+INTO\b",
            "INSERT INTO",
            sql,
            flags=re.IGNORECASE,
        )
        sql = sql.rstrip().rstrip(";").rstrip() + " ON CONFLICT DO NOTHING"
    return sql


class _PgCursorWrapper:
    """Wraps a psycopg2 DictCursor to present a sqlite3-cursor-compatible interface."""

    def __init__(self, raw_conn):
        self._cur = raw_conn.cursor(cursor_factory=psycopg2.extras.DictCursor)  # type: ignore[possibly-unbound]

    def execute(self, sql: str, params=None) -> "_PgCursorWrapper":
        self._cur.execute(
            _normalize_sql_pg(sql),
            list(params) if params is not None else None,
        )
        return self

    def executescript(self, sql: str) -> "_PgCursorWrapper":
        for stmt in (s.strip() for s in sql.split(";") if s.strip()):
            self._cur.execute(_normalize_sql_pg(stmt))
        return self

    def fetchone(self):
        return self._cur.fetchone()

    def fetchall(self):
        return self._cur.fetchall()

    @property
    def rowcount(self) -> int:
        return self._cur.rowcount

    @property
    def description(self):
        return self._cur.description


class _PgWrapper:
    """Wraps a psycopg2 connection to present a sqlite3-connection-compatible interface."""

    def __init__(self, raw_conn):
        self._conn = raw_conn
        self._cur = _PgCursorWrapper(raw_conn)

    def cursor(self) -> _PgCursorWrapper:
        return _PgCursorWrapper(self._conn)

    def execute(self, sql: str, params=None) -> "_PgWrapper":
        self._cur.execute(sql, params)
        return self

    def executescript(self, sql: str) -> "_PgWrapper":
        self._cur.executescript(sql)
        return self

    def fetchone(self):
        return self._cur.fetchone()

    def fetchall(self):
        return self._cur.fetchall()

    @property
    def rowcount(self) -> int:
        return self._cur.rowcount

    def commit(self):
        self._conn.commit()

    def rollback(self):
        self._conn.rollback()


@contextmanager
def get_db():
    """Yield a database connection; commit on success, rollback + close on error.

    Backends:
      • PostgreSQL — when ``DATABASE_URL`` env var is set to a ``postgresql://`` URL.
        Uses a ThreadedConnectionPool (min=2, max=20) so connections are reused
        across requests; safe under concurrent Uvicorn/Gunicorn workers.
      • SQLite   — default, for local development.  WAL mode allows one writer
        and many readers concurrently.
    """
    if _USE_POSTGRES:
        pool = _get_pg_pool()
        raw = pool.getconn()
        try:
            wrapper = _PgWrapper(raw)
            yield wrapper
            raw.commit()
        except Exception:
            raw.rollback()
            raise
        finally:
            pool.putconn(raw)
    else:
        conn = _sqlite_impl.connect(str(DB_PATH), check_same_thread=False, timeout=30)
        try:
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute("PRAGMA foreign_keys=ON")
            conn.row_factory = _sqlite_impl.Row  # type: ignore
            yield conn
            conn.commit()
        except Exception:
            conn.rollback()
            raise
        finally:
            try:
                conn.close()
            except Exception:
                pass

_DDL = """
CREATE TABLE IF NOT EXISTS tenants (
    id            TEXT PRIMARY KEY,
    name          TEXT NOT NULL,
    slug          TEXT NOT NULL UNIQUE,
    plan          TEXT NOT NULL DEFAULT 'free',
    is_active     INTEGER NOT NULL DEFAULT 1,
    created_at    TEXT NOT NULL,
    logo_data     TEXT NOT NULL DEFAULT '',
    primary_color TEXT NOT NULL DEFAULT '',
    app_name      TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS documents (
    id           TEXT PRIMARY KEY,
    tenant_id    TEXT NOT NULL DEFAULT 'default',
    name         TEXT NOT NULL,
    doc_type     TEXT NOT NULL DEFAULT '',
    mime_type    TEXT NOT NULL DEFAULT '',
    size_bytes   INTEGER NOT NULL DEFAULT 0,
    size_display TEXT NOT NULL DEFAULT '',
    status       TEXT NOT NULL DEFAULT 'pending',
    uploaded_at  TEXT NOT NULL,
    lang         TEXT NOT NULL DEFAULT 'eng',
    storage_key  TEXT NOT NULL DEFAULT '',
    file_data    BLOB,
    ocr_text     BLOB,
    extract_data TEXT,
    error        TEXT,
    folder_id    TEXT,
    deleted_at   TEXT
);

CREATE TABLE IF NOT EXISTS schemas (
    doc_type    TEXT NOT NULL,
    tenant_id   TEXT NOT NULL DEFAULT 'default',
    schema_data TEXT NOT NULL,
    updated_at  TEXT NOT NULL,
    PRIMARY KEY (tenant_id, doc_type)
);

CREATE TABLE IF NOT EXISTS ocr_jobs (
    id           TEXT PRIMARY KEY,
    tenant_id    TEXT NOT NULL DEFAULT 'default',
    document_id  TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    status       TEXT NOT NULL DEFAULT 'queued',
    lang         TEXT NOT NULL DEFAULT 'eng',
    created_at   TEXT NOT NULL,
    started_at   TEXT,
    completed_at TEXT,
    error        TEXT
);

CREATE TABLE IF NOT EXISTS users (
    username      TEXT PRIMARY KEY,
    tenant_id     TEXT NOT NULL DEFAULT 'default',
    password_hash TEXT NOT NULL,
    totp_secret   TEXT,
    mfa_confirmed INTEGER NOT NULL DEFAULT 0,
    preferences   TEXT NOT NULL DEFAULT '{}',
    created_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rules (
    id            TEXT PRIMARY KEY,
    tenant_id     TEXT NOT NULL DEFAULT 'default',
    name          TEXT NOT NULL,
    document_type TEXT NOT NULL,
    conditions    TEXT NOT NULL,
    actions       TEXT NOT NULL,
    priority      INTEGER NOT NULL DEFAULT 100,
    is_active     INTEGER NOT NULL DEFAULT 1,
    version       INTEGER NOT NULL DEFAULT 0,
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL,
    deleted_at    TEXT
);

CREATE INDEX IF NOT EXISTS idx_rules_doc_type ON rules(document_type);
CREATE INDEX IF NOT EXISTS idx_rules_active   ON rules(is_active);

CREATE TABLE IF NOT EXISTS workflows (
    id            TEXT PRIMARY KEY,
    tenant_id     TEXT NOT NULL DEFAULT 'default',
    name          TEXT NOT NULL,
    document_type TEXT NOT NULL DEFAULT '',
    definition    TEXT NOT NULL DEFAULT '{}',
    is_active     INTEGER NOT NULL DEFAULT 1,
    version       INTEGER NOT NULL DEFAULT 1,
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS workflow_executions (
    id              TEXT PRIMARY KEY,
    tenant_id       TEXT NOT NULL DEFAULT 'default',
    workflow_id     TEXT NOT NULL REFERENCES workflows(id) ON DELETE CASCADE,
    status          TEXT NOT NULL DEFAULT 'pending',
    current_node    TEXT,
    input_data      TEXT NOT NULL DEFAULT '{}',
    execution_trace TEXT NOT NULL DEFAULT '[]',
    final_result    TEXT,
    error           TEXT,
    created_at      TEXT NOT NULL,
    updated_at      TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_wf_doc_type    ON workflows(document_type);
CREATE INDEX IF NOT EXISTS idx_wfex_workflow  ON workflow_executions(workflow_id);
CREATE INDEX IF NOT EXISTS idx_wfex_status    ON workflow_executions(status);

CREATE TABLE IF NOT EXISTS notifications (
    id          TEXT PRIMARY KEY,
    tenant_id   TEXT NOT NULL DEFAULT 'default',
    username    TEXT NOT NULL,
    type        TEXT NOT NULL DEFAULT 'info',
    title       TEXT NOT NULL,
    message     TEXT NOT NULL DEFAULT '',
    link_type   TEXT,
    link_id     TEXT,
    is_read     INTEGER NOT NULL DEFAULT 0,
    created_at  TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_notif_user    ON notifications(username);
CREATE INDEX IF NOT EXISTS idx_notif_unread  ON notifications(username, is_read);

CREATE TABLE IF NOT EXISTS document_versions (
    id            TEXT PRIMARY KEY,
    tenant_id     TEXT NOT NULL DEFAULT 'default',
    document_id   TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
    version_num   INTEGER NOT NULL,
    created_at    TEXT NOT NULL,
    created_by    TEXT NOT NULL DEFAULT 'system',
    ocr_text      BLOB,
    extract_data  TEXT,
    change_reason TEXT NOT NULL DEFAULT 'ocr_result'
);

CREATE INDEX IF NOT EXISTS idx_docver_doc    ON document_versions(document_id);

CREATE TABLE IF NOT EXISTS document_folders (
    id         TEXT PRIMARY KEY,
    tenant_id  TEXT NOT NULL DEFAULT 'default',
    parent_id  TEXT,
    name       TEXT NOT NULL,
    color      TEXT NOT NULL DEFAULT '#1677ff',
    icon       TEXT NOT NULL DEFAULT 'folder',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    created_by TEXT NOT NULL DEFAULT 'system',
    updated_at TEXT NOT NULL,
    deleted_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_folders_parent ON document_folders(parent_id);
CREATE INDEX IF NOT EXISTS idx_folders_tenant ON document_folders(tenant_id);
"""

# PostgreSQL DDL: identical to _DDL but uses BYTEA for binary columns.
_DDL_PG: str = (
    _DDL
    .replace("    file_data    BLOB,", "    file_data    BYTEA,")
    .replace("    ocr_text     BLOB,", "    ocr_text     BYTEA,")
    .replace("    ocr_text      BLOB,", "    ocr_text      BYTEA,")
)


def _safe_add_column(sql: str) -> None:
    """Execute an ALTER TABLE ADD COLUMN, skipping duplicate-column errors.

    PostgreSQL uses ``ADD COLUMN IF NOT EXISTS`` (no transaction abort on
    duplicate).  SQLite uses a try/except because it does not support IF NOT
    EXISTS on ADD COLUMN.
    """
    if _USE_POSTGRES:
        pg_sql = re.sub(
            r"\bADD COLUMN\b",
            "ADD COLUMN IF NOT EXISTS",
            sql,
            flags=re.IGNORECASE,
        )
        with get_db() as conn:
            conn.execute(pg_sql)
    else:
        with get_db() as conn:
            try:
                conn.execute(sql)
            except Exception:
                pass  # column already exists


def _migrate_schemas_to_tenant() -> None:
    """Migrate schemas table from single-column PK to composite (tenant_id, doc_type).

    Idempotent: if tenant_id column already exists the function returns immediately.
    """
    if _USE_POSTGRES:
        _safe_add_column(
            "ALTER TABLE schemas ADD COLUMN tenant_id TEXT NOT NULL DEFAULT 'default'"
        )
        # Attempt to change the PK to (tenant_id, doc_type).  Wrapped in a
        # DO $$ block so a failure (e.g. PK already composite) is silently ignored.
        pool = _get_pg_pool()
        raw = pool.getconn()
        try:
            raw.autocommit = True
            cur = raw.cursor()
            cur.execute("""
                DO $$
                BEGIN
                    ALTER TABLE schemas DROP CONSTRAINT IF EXISTS schemas_pkey;
                    ALTER TABLE schemas ADD PRIMARY KEY (tenant_id, doc_type);
                EXCEPTION WHEN others THEN NULL;
                END $$;
            """)
        except Exception as _exc:
            print(f"[DB] Warning: schemas PK migration failed: {_exc}")
        finally:
            raw.autocommit = False
            pool.putconn(raw)
    else:
        # SQLite: recreate the table with composite PK if tenant_id is absent.
        with get_db() as conn:
            row = conn.execute(
                "SELECT COUNT(*) FROM pragma_table_info('schemas') WHERE name='tenant_id'"
            ).fetchone()
            if row[0] == 0:
                conn.executescript("""
                    CREATE TABLE schemas_v2 (
                        doc_type    TEXT NOT NULL,
                        tenant_id   TEXT NOT NULL DEFAULT 'default',
                        schema_data TEXT NOT NULL,
                        updated_at  TEXT NOT NULL,
                        PRIMARY KEY (tenant_id, doc_type)
                    );
                    INSERT OR IGNORE INTO schemas_v2
                        SELECT doc_type, 'default', schema_data, updated_at FROM schemas;
                    DROP TABLE schemas;
                    ALTER TABLE schemas_v2 RENAME TO schemas;
                """)


def init_db() -> None:
    """Create tables and migrate legacy file-based data.

    Safe to call multiple times: DDL uses IF NOT EXISTS and inserts use
    INSERT OR IGNORE / ON CONFLICT DO NOTHING so existing rows are untouched.

    Supports both SQLite (local dev) and PostgreSQL (production) transparently.
    """
    if _USE_POSTGRES:
        print(f"[DB] Using PostgreSQL with connection pool — {DATABASE_URL.split('@')[-1]}")
        ddl = _DDL_PG
    else:
        DATA_DIR.mkdir(parents=True, exist_ok=True)
        print(f"[DB] Using SQLite at {DB_PATH}")
        ddl = _DDL

    # Create core tables
    with get_db() as conn:
        conn.executescript(ddl)

    # Schema migrations — add columns introduced after initial release
    _safe_add_column("ALTER TABLE users ADD COLUMN preferences TEXT NOT NULL DEFAULT '{}'")
    _safe_add_column("ALTER TABLE rules ADD COLUMN deleted_at TEXT")

    # Ensure notifications table exists (safe on existing DBs via DDL IF NOT EXISTS)
    with get_db() as conn:
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS notifications (
                id          TEXT PRIMARY KEY,
                username    TEXT NOT NULL,
                type        TEXT NOT NULL DEFAULT 'info',
                title       TEXT NOT NULL,
                message     TEXT NOT NULL DEFAULT '',
                link_type   TEXT,
                link_id     TEXT,
                is_read     INTEGER NOT NULL DEFAULT 0,
                created_at  TEXT NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_notif_user   ON notifications(username);
            CREATE INDEX IF NOT EXISTS idx_notif_unread ON notifications(username, is_read);
        """)

    # RBAC column migrations — each in its own connection to avoid
    # aborting a PostgreSQL transaction on a duplicate-column error.
    for col_sql in [
        "ALTER TABLE users ADD COLUMN roles TEXT NOT NULL DEFAULT '[\"user\"]'",
        "ALTER TABLE users ADD COLUMN is_active INTEGER NOT NULL DEFAULT 1",
        "ALTER TABLE users ADD COLUMN permissions TEXT NOT NULL DEFAULT '[]'",
        "ALTER TABLE users ADD COLUMN first_name TEXT NOT NULL DEFAULT ''",
        "ALTER TABLE users ADD COLUMN last_name TEXT NOT NULL DEFAULT ''",
        "ALTER TABLE users ADD COLUMN email TEXT NOT NULL DEFAULT ''",
        "ALTER TABLE users ADD COLUMN phone TEXT NOT NULL DEFAULT ''",
        "ALTER TABLE users ADD COLUMN display_name TEXT NOT NULL DEFAULT ''",
        "ALTER TABLE users ADD COLUMN avatar_data TEXT NOT NULL DEFAULT ''",
        "ALTER TABLE users ADD COLUMN mfa_enabled INTEGER NOT NULL DEFAULT 1",
    ]:
        _safe_add_column(col_sql)

    # If no admin exists yet (pre-RBAC DB), promote the oldest user to admin.
    with get_db() as conn:
        admin_count = conn.execute(
            "SELECT COUNT(*) FROM users WHERE roles LIKE '%admin%'"
        ).fetchone()[0]
        if admin_count == 0:
            conn.execute(
                "UPDATE users SET roles=? WHERE username=("
                "SELECT username FROM users ORDER BY created_at ASC, username ASC LIMIT 1)",
                ['["admin","user"]'],
            )

    # System settings table (safe on existing DBs)
    with get_db() as conn:
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS system_settings (
                key   TEXT PRIMARY KEY,
                value TEXT NOT NULL DEFAULT 'null'
            );
        """)
        # Seed defaults (INSERT OR IGNORE won't overwrite existing values)
        conn.execute(
            "INSERT OR IGNORE INTO system_settings (key, value) VALUES ('mfa_enabled', 'true')"
        )

    # Document versions table — safe migration for existing DBs
    _doc_versions_ddl = """
        CREATE TABLE IF NOT EXISTS document_versions (
            id            TEXT PRIMARY KEY,
            document_id   TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
            version_num   INTEGER NOT NULL,
            created_at    TEXT NOT NULL,
            created_by    TEXT NOT NULL DEFAULT 'system',
            ocr_text      BLOB,
            extract_data  TEXT,
            change_reason TEXT NOT NULL DEFAULT 'ocr_result'
        );
        CREATE INDEX IF NOT EXISTS idx_docver_doc ON document_versions(document_id);
    """
    if _USE_POSTGRES:
        _doc_versions_ddl = _doc_versions_ddl.replace("    ocr_text      BLOB,", "    ocr_text      BYTEA,")
    with get_db() as conn:
        conn.executescript(_doc_versions_ddl)

    # ── Multi-tenancy migrations ───────────────────────────────────────────────
    # Add tenant_id column to all data tables (idempotent via _safe_add_column).
    for _tbl, _col in [
        ("documents",           "tenant_id TEXT NOT NULL DEFAULT 'default'"),
        ("users",               "tenant_id TEXT NOT NULL DEFAULT 'default'"),
        ("rules",               "tenant_id TEXT NOT NULL DEFAULT 'default'"),
        ("workflows",           "tenant_id TEXT NOT NULL DEFAULT 'default'"),
        ("workflow_executions", "tenant_id TEXT NOT NULL DEFAULT 'default'"),
        ("notifications",       "tenant_id TEXT NOT NULL DEFAULT 'default'"),
        ("document_versions",   "tenant_id TEXT NOT NULL DEFAULT 'default'"),
        ("ocr_jobs",            "tenant_id TEXT NOT NULL DEFAULT 'default'"),
    ]:
        _safe_add_column(f"ALTER TABLE {_tbl} ADD COLUMN {_col}")

    # Object storage — add storage_key column to documents (idempotent).
    _safe_add_column("ALTER TABLE documents ADD COLUMN storage_key TEXT NOT NULL DEFAULT ''")

    # Extraction model tracking — which engine produced the last extraction.
    _safe_add_column("ALTER TABLE documents ADD COLUMN extraction_model TEXT NOT NULL DEFAULT ''")

    # Folder navigation — which folder a document belongs to.
    _safe_add_column("ALTER TABLE documents ADD COLUMN folder_id TEXT")

    # Recycle bin — soft-delete timestamps.
    _safe_add_column("ALTER TABLE documents ADD COLUMN deleted_at TEXT")
    _safe_add_column("ALTER TABLE document_folders ADD COLUMN deleted_at TEXT")

    # Ensure document_folders table exists for existing DBs (safe via DDL IF NOT EXISTS).
    with get_db() as conn:
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS document_folders (
                id         TEXT PRIMARY KEY,
                tenant_id  TEXT NOT NULL DEFAULT 'default',
                parent_id  TEXT,
                name       TEXT NOT NULL,
                color      TEXT NOT NULL DEFAULT '#1677ff',
                icon       TEXT NOT NULL DEFAULT 'folder',
                sort_order INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL,
                created_by TEXT NOT NULL DEFAULT 'system',
                updated_at TEXT NOT NULL,
                deleted_at TEXT
            );
            CREATE INDEX IF NOT EXISTS idx_folders_parent ON document_folders(parent_id);
            CREATE INDEX IF NOT EXISTS idx_folders_tenant ON document_folders(tenant_id);
            CREATE INDEX IF NOT EXISTS idx_docs_folder    ON documents(folder_id);
        """)

    # Migrate schemas table to composite PK (tenant_id, doc_type).
    _migrate_schemas_to_tenant()

    # Tenant-scoped indices (safe to re-run; IF NOT EXISTS is idempotent).
    with get_db() as conn:
        conn.executescript("""
            CREATE INDEX IF NOT EXISTS idx_docs_tenant   ON documents(tenant_id);
            CREATE INDEX IF NOT EXISTS idx_rules_tenant  ON rules(tenant_id);
            CREATE INDEX IF NOT EXISTS idx_wf_tenant     ON workflows(tenant_id);
            CREATE INDEX IF NOT EXISTS idx_notif_tenant  ON notifications(tenant_id);
            CREATE INDEX IF NOT EXISTS idx_users_tenant  ON users(tenant_id);
            CREATE INDEX IF NOT EXISTS idx_wfex_tenant   ON workflow_executions(tenant_id);
            CREATE INDEX IF NOT EXISTS idx_docver_tenant ON document_versions(tenant_id);
        """)

    # LLM settings table (single-row global config, idempotent).
    with get_db() as conn:
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS llm_settings (
                id                    INTEGER PRIMARY KEY CHECK (id = 1),
                provider              TEXT    NOT NULL DEFAULT 'none',
                ollama_base_url       TEXT    NOT NULL DEFAULT 'http://localhost:11434',
                ollama_model          TEXT    NOT NULL DEFAULT 'llama3.2',
                anthropic_model       TEXT    NOT NULL DEFAULT 'claude-3-5-haiku-20241022',
                anthropic_api_key_enc TEXT    NOT NULL DEFAULT '',
                fallback_threshold    REAL    NOT NULL DEFAULT 0.5,
                confidence_score      REAL    NOT NULL DEFAULT 0.8,
                timeout_seconds       INTEGER NOT NULL DEFAULT 30,
                max_tokens            INTEGER NOT NULL DEFAULT 2048,
                updated_at            TEXT    NOT NULL DEFAULT '',
                updated_by            TEXT    NOT NULL DEFAULT '',
                ocr_language          TEXT    NOT NULL DEFAULT 'eng'
            );
            INSERT OR IGNORE INTO llm_settings (id) VALUES (1);
        """)

    # OCR language setting — migration for existing DBs created before this column was added.
    _safe_add_column("ALTER TABLE llm_settings ADD COLUMN ocr_language TEXT NOT NULL DEFAULT 'eng'")

    # Tenant branding columns — migration for existing tenant rows.
    _safe_add_column("ALTER TABLE tenants ADD COLUMN logo_data TEXT NOT NULL DEFAULT ''")
    _safe_add_column("ALTER TABLE tenants ADD COLUMN primary_color TEXT NOT NULL DEFAULT ''")
    _safe_add_column("ALTER TABLE tenants ADD COLUMN app_name TEXT NOT NULL DEFAULT ''")

    # User sessions table — tracks active JWT sessions for session management.
    with get_db() as conn:
        conn.executescript("""
            CREATE TABLE IF NOT EXISTS user_sessions (
                jti        TEXT PRIMARY KEY,
                username   TEXT NOT NULL,
                tenant_id  TEXT NOT NULL DEFAULT 'default',
                created_at TEXT NOT NULL,
                last_seen  TEXT NOT NULL,
                expires_at TEXT NOT NULL,
                ip_address TEXT NOT NULL DEFAULT '',
                user_agent TEXT NOT NULL DEFAULT '',
                is_revoked INTEGER NOT NULL DEFAULT 0
            );
            CREATE INDEX IF NOT EXISTS idx_sessions_user    ON user_sessions(username);
            CREATE INDEX IF NOT EXISTS idx_sessions_revoked ON user_sessions(is_revoked);

            CREATE TABLE IF NOT EXISTS used_invites (
                jti        TEXT PRIMARY KEY,
                used_at    TEXT NOT NULL,
                expires_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sso_states (
                state_token  TEXT PRIMARY KEY,
                nonce        TEXT NOT NULL,
                expires_at   REAL NOT NULL,
                code_verifier TEXT NOT NULL DEFAULT ''
            );
        """)

    _migrate_legacy_data()

def _migrate_legacy_data() -> None:
    """One-time import of existing JSON/file-system data into the new DB."""
    from .config import RESULT_DIR, METADATA_FILE
    from .crypto import decrypt_json

    with get_db() as conn:
        already = conn.execute("SELECT COUNT(*) FROM documents").fetchone()[0]

    need_docs = already == 0

    with get_db() as conn:
        user_count = conn.execute("SELECT COUNT(*) FROM users").fetchone()[0]
    need_users = user_count == 0

    with get_db() as conn:
        schema_count = conn.execute("SELECT COUNT(*) FROM schemas").fetchone()[0]
    need_schemas = schema_count == 0

    with get_db() as conn:
        rule_count = conn.execute("SELECT COUNT(*) FROM rules").fetchone()[0]
    need_rules = rule_count == 0

    if not (need_docs or need_users or need_schemas or need_rules):
        return

    print("[DB] Migrating legacy data …")

    with get_db() as conn:
        
        if need_docs and METADATA_FILE.exists():
            try:
                old = decrypt_json(METADATA_FILE.read_bytes())
                count = 0
                for doc_id, doc in old.items():
                    fp = Path(doc.get("file_path", ""))
                    file_data = fp.read_bytes() if fp.exists() else None

                    rp = RESULT_DIR / f"{doc_id}.txt"
                    ocr_text = rp.read_bytes() if rp.exists() else None

                    conn.execute(
                        """INSERT OR IGNORE INTO documents
                               (id, name, doc_type, mime_type, size_bytes, size_display,
                                status, uploaded_at, lang, file_data, ocr_text, error)
                               VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""",
                        [
                            doc_id,
                            doc.get("name", ""),
                            doc.get("type", ""),
                            doc.get("mime_type", ""),
                            doc.get("size_bytes", 0),
                            doc.get("size", ""),
                            doc.get("status", "pending"),
                            doc.get("uploaded_at", _now()),
                            "eng",
                            file_data,
                            ocr_text,
                            doc.get("error"),
                        ],
                    )
                    count += 1
                print(f"[DB] Migrated {count} document(s) from documents.json")
            except Exception as exc:
                print(f"[DB] Warning: document migration failed: {exc}")

        
        if need_users:
            users_file = DATA_DIR / "users.json"
            if users_file.exists():
                try:
                    old_users = decrypt_json(users_file.read_bytes())
                    count = 0
                    for uname, u in old_users.items():
                        totp_enc = _encrypt_totp(u["totp_secret"]) if u.get("totp_secret") else None
                        conn.execute(
                            """INSERT OR IGNORE INTO users
                                   (username, password_hash, totp_secret, mfa_confirmed, created_at)
                                   VALUES (?,?,?,?,?)""",
                            [
                                uname,
                                u["password_hash"],
                                totp_enc,
                                1 if u.get("mfa_confirmed") else 0,
                                _now(),
                            ],
                        )
                        count += 1
                    print(f"[DB] Migrated {count} user(s) from users.json")
                except Exception as exc:
                    print(f"[DB] Warning: user migration failed: {exc}")

        # Import schemas from guidelines_schemas.json
        if need_schemas:
            schemas_file = DATA_DIR / "guidelines_schemas.json"
            if schemas_file.exists():
                try:
                    import json as _json
                    schemas_data = _json.loads(schemas_file.read_text(encoding="utf-8"))
                    count = 0
                    for doc_type, schema in schemas_data.items():
                        conn.execute(
                            """INSERT OR IGNORE INTO schemas (doc_type, schema_data, updated_at)
                               VALUES (?, ?, ?)""",
                            [doc_type, _json.dumps(schema, ensure_ascii=False), _now()]
                        )
                        count += 1
                    print(f"[DB] Imported {count} schema(s) from guidelines_schemas.json")
                except Exception as exc:
                    print(f"[DB] Warning: schema import failed: {exc}")

        # Import rules from guidelines_rules.json
        if need_rules:
            rules_file = DATA_DIR / "guidelines_rules.json"
            if rules_file.exists():
                try:
                    import json as _json
                    import uuid as _uuid
                    rules_data = _json.loads(rules_file.read_text(encoding="utf-8"))
                    count = 0
                    for doc_type, rules_list in rules_data.items():
                        for rule in rules_list:
                            rule_id = str(_uuid.uuid4())
                            conn.execute(
                                """INSERT OR IGNORE INTO rules 
                                   (id, name, document_type, priority, conditions, actions, 
                                    is_active, version, created_at, updated_at)
                                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                                [
                                    rule_id,
                                    rule.get("name", "Imported Rule"),
                                    doc_type,
                                    rule.get("priority", 100),
                                    _json.dumps(rule.get("conditions", {}), ensure_ascii=False),
                                    _json.dumps(rule.get("actions", {}), ensure_ascii=False),
                                    1,  # is_active
                                    0,  # version
                                    _now(),
                                    _now()
                                ]
                            )
                            count += 1
                    print(f"[DB] Imported {count} rule(s) from guidelines_rules.json")
                except Exception as exc:
                    print(f"[DB] Warning: rules import failed: {exc}")

        # Import workflows from workflows.json
        workflow_count = conn.execute("SELECT COUNT(*) FROM workflows").fetchone()[0]
        need_workflows = workflow_count == 0
        
        if need_workflows:
            workflows_file = DATA_DIR / "workflows.json"
            if workflows_file.exists():
                try:
                    import json as _json
                    import uuid as _uuid
                    workflows_data = _json.loads(workflows_file.read_text(encoding="utf-8"))
                    count = 0
                    for wf_key, wf_def in workflows_data.items():
                        wf_id = str(_uuid.uuid4())
                        conn.execute(
                            """INSERT OR IGNORE INTO workflows 
                               (id, name, document_type, definition, is_active, version, created_at, updated_at)
                               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
                            [
                                wf_id,
                                wf_def.get("name", wf_key),
                                wf_def.get("document_type", ""),
                                _json.dumps(wf_def.get("definition", {}), ensure_ascii=False),
                                1,  # is_active
                                1,  # version
                                _now(),
                                _now()
                            ]
                        )
                        count += 1
                    print(f"[DB] Imported {count} workflow(s) from workflows.json")
                except Exception as exc:
                    print(f"[DB] Warning: workflows import failed: {exc}")

def _encrypt_totp(secret: str) -> str:
    """Encrypt a TOTP secret string to a base64-encoded DB value."""
    return base64.b64encode(encrypt_text(secret)).decode()

def _decrypt_totp(stored: str) -> str:
    """Decode TOTP secret from DB.

    Supports:
      - base64-encoded bytes (legacy path)
      - plaintext fallback when data is not base64/decryptable
    """
    if not stored:
        return ""
    try:
        return decrypt_text(base64.b64decode(stored))
    except Exception:
        # Keep auth operational even with mixed/legacy formats.
        return stored

def db_get_all_users() -> dict:
    """Return {username: user_dict} — compatible with legacy load_users()."""
    with get_db() as conn:
        rows = conn.execute("SELECT * FROM users").fetchall()
    result: dict = {}
    for row in rows:
        totp = _decrypt_totp(row["totp_secret"]) if row["totp_secret"] else None
        result[row["username"]] = {
            "username": row["username"],
            "password_hash": row["password_hash"],
            "totp_secret": totp,
            "mfa_confirmed": bool(row["mfa_confirmed"]),
            "mfa_enabled": bool(row["mfa_enabled"]) if "mfa_enabled" in row.keys() else True,
        }
    return result

def db_save_users(users: dict) -> None:
    """Persist all users to the DB — compatible with legacy save_users()."""
    with get_db() as conn:
        for username, u in users.items():
            totp_enc = _encrypt_totp(u["totp_secret"]) if u.get("totp_secret") else None
            conn.execute(
                """INSERT INTO users (username, password_hash, totp_secret, mfa_confirmed, created_at)
                   VALUES (?,?,?,?,?)
                   ON CONFLICT(username) DO UPDATE SET
                       password_hash = excluded.password_hash,
                       totp_secret   = excluded.totp_secret,
                       mfa_confirmed = excluded.mfa_confirmed""",
                [username, u["password_hash"], totp_enc,
                 1 if u.get("mfa_confirmed") else 0, _now()],
            )

def db_get_user_preferences(username: str) -> dict:
    """Return the stored preferences dict for a user (empty dict if none)."""
    with get_db() as conn:
        row = conn.execute("SELECT preferences FROM users WHERE username=?", [username]).fetchone()
    if not row or not row["preferences"]:
        return {}
    try:
        return json.loads(row["preferences"])
    except Exception:
        return {}

def db_set_user_preferences(username: str, prefs: dict) -> None:
    """Merge and persist user preferences."""
    import sys
    print(f"[DB] Saving preferences for {username}: {prefs}", file=sys.stderr)
    with get_db() as conn:
        conn.execute(
            "UPDATE users SET preferences=? WHERE username=?",
            [json.dumps(prefs), username],
        )
    print("[DB] Preferences saved successfully", file=sys.stderr)


# ── System Settings ───────────────────────────────────────────────────────────

def db_get_system_setting(key: str, default=None):
    """Return a single system setting value, or default if not set."""
    with get_db() as conn:
        row = conn.execute(
            "SELECT value FROM system_settings WHERE key=?", [key]
        ).fetchone()
    if not row:
        return default
    try:
        return json.loads(row["value"])
    except Exception:
        return row["value"]


def db_set_system_setting(key: str, value) -> None:
    """Upsert a system setting."""
    with get_db() as conn:
        conn.execute(
            "INSERT INTO system_settings (key, value) VALUES (?, ?)"
            " ON CONFLICT(key) DO UPDATE SET value=excluded.value",
            [key, json.dumps(value)],
        )


def db_get_all_system_settings() -> dict:
    """Return all system settings as a plain dict."""
    with get_db() as conn:
        rows = conn.execute("SELECT key, value FROM system_settings").fetchall()
    result = {}
    for row in rows:
        try:
            result[row["key"]] = json.loads(row["value"])
        except Exception:
            result[row["key"]] = row["value"]
    return result

def db_insert_document(
    doc_id: str,
    name: str,
    doc_type: str,
    mime_type: str,
    size_bytes: int,
    size_display: str,
    status: str,
    uploaded_at: str,
    lang: str,
    encrypted_file_data: Optional[bytes],
    tenant_id: str = "default",
) -> None:
    with get_db() as conn:
        conn.execute(
            """INSERT INTO documents
               (id, tenant_id, name, doc_type, mime_type, size_bytes, size_display,
                status, uploaded_at, lang, file_data)
               VALUES (?,?,?,?,?,?,?,?,?,?,?)""",
            [doc_id, tenant_id, name, doc_type, mime_type, size_bytes, size_display,
             status, uploaded_at, lang, encrypted_file_data],
        )

def db_get_document(doc_id: str, tenant_id: str = "default") -> Optional[dict]:
    with get_db() as conn:
        row = conn.execute(
            "SELECT * FROM documents WHERE id=? AND tenant_id=?",
            [doc_id, tenant_id],
        ).fetchone()
    return _row_to_doc(row) if row else None

def db_list_documents(tenant_id: str = "default", folder_id: Optional[str] = None, folder_filter: Optional[str] = None) -> list:
    """Return documents for a tenant.

    folder_filter values:
      - None / "all"         : all documents (no folder filter)
      - "unclassified"       : documents with folder_id IS NULL
      - a UUID string        : documents in that specific folder
    """
    if folder_filter == "unclassified":
        with get_db() as conn:
            rows = conn.execute(
                "SELECT * FROM documents WHERE tenant_id=? AND folder_id IS NULL AND deleted_at IS NULL ORDER BY uploaded_at DESC",
                [tenant_id],
            ).fetchall()
    elif folder_filter and folder_filter not in (None, "all"):
        with get_db() as conn:
            rows = conn.execute(
                "SELECT * FROM documents WHERE tenant_id=? AND folder_id=? AND deleted_at IS NULL ORDER BY uploaded_at DESC",
                [tenant_id, folder_filter],
            ).fetchall()
    elif folder_id is not None:
        with get_db() as conn:
            rows = conn.execute(
                "SELECT * FROM documents WHERE tenant_id=? AND folder_id=? AND deleted_at IS NULL ORDER BY uploaded_at DESC",
                [tenant_id, folder_id],
            ).fetchall()
    else:
        with get_db() as conn:
            rows = conn.execute(
                "SELECT * FROM documents WHERE tenant_id=? AND deleted_at IS NULL ORDER BY uploaded_at DESC",
                [tenant_id],
            ).fetchall()
    return [_row_to_doc(r) for r in rows]

def db_update_document(doc_id: str, tenant_id: str = "default", **fields) -> None:
    """Update arbitrary columns on a document row."""
    if not fields:
        return
    set_clause = ", ".join(f"{k}=?" for k in fields)
    values = list(fields.values()) + [doc_id, tenant_id]
    with get_db() as conn:
        conn.execute(f"UPDATE documents SET {set_clause} WHERE id=? AND tenant_id=?", values)

def db_delete_document(doc_id: str, tenant_id: str = "default") -> None:
    with get_db() as conn:
        # extraction_history has no ON DELETE CASCADE, so remove manually first.
        conn.execute("DELETE FROM extraction_history WHERE document_id=?", [doc_id])
        conn.execute("DELETE FROM documents WHERE id=? AND tenant_id=?", [doc_id, tenant_id])

def db_get_file_data(doc_id: str, tenant_id: str = "default") -> Optional[bytes]:
    """Return the encrypted file BLOB (or None if not stored)."""
    with get_db() as conn:
        row = conn.execute(
            "SELECT file_data FROM documents WHERE id=? AND tenant_id=?",
            [doc_id, tenant_id],
        ).fetchone()
    return bytes(row["file_data"]) if row and row["file_data"] else None

def db_get_ocr_blob(doc_id: str, tenant_id: str = "default") -> Optional[bytes]:
    """Return the encrypted OCR BLOB (or None)."""
    with get_db() as conn:
        row = conn.execute(
            "SELECT ocr_text FROM documents WHERE id=? AND tenant_id=?",
            [doc_id, tenant_id],
        ).fetchone()
    return bytes(row["ocr_text"]) if row and row["ocr_text"] else None

def db_insert_document_version(
    doc_id: str,
    encrypted_ocr: Optional[bytes] = None,
    extract_data: Optional[str] = None,
    created_by: str = "system",
    change_reason: str = "ocr_result",
    tenant_id: str = "default",
) -> str:
    """Append a new immutable version entry every time OCR results change.

    Returns the new version_id.
    """
    version_id = str(uuid.uuid4())
    with get_db() as conn:
        row = conn.execute(
            "SELECT COALESCE(MAX(version_num), 0) FROM document_versions WHERE document_id=?",
            [doc_id],
        ).fetchone()
        next_ver = (row[0] if row else 0) + 1
        conn.execute(
            """INSERT INTO document_versions
               (id, tenant_id, document_id, version_num, created_at, created_by,
                ocr_text, extract_data, change_reason)
               VALUES (?,?,?,?,?,?,?,?,?)""",
            [version_id, tenant_id, doc_id, next_ver, _now(),
             created_by, encrypted_ocr, extract_data, change_reason],
        )
    return version_id


def db_get_document_versions(doc_id: str, tenant_id: str = "default") -> list:
    """Return the version history for a document (newest first, without blob payload)."""
    with get_db() as conn:
        rows = conn.execute(
            "SELECT id, document_id, version_num, created_at, created_by, extract_data, change_reason "
            "FROM document_versions WHERE document_id=? AND tenant_id=? ORDER BY version_num DESC",
            [doc_id, tenant_id],
        ).fetchall()
    return [
        {
            "id":           r["id"],
            "document_id":  r["document_id"],
            "version_num":  r["version_num"],
            "created_at":   r["created_at"],
            "created_by":   r["created_by"],
            "extract_data": json.loads(r["extract_data"]) if r["extract_data"] else None,
            "change_reason":r["change_reason"],
        }
        for r in rows
    ]


def db_get_document_version(doc_id: str, version_num: int, tenant_id: str = "default") -> Optional[dict]:
    """Return one version including the decrypted OCR text."""
    with get_db() as conn:
        row = conn.execute(
            "SELECT * FROM document_versions WHERE document_id=? AND version_num=? AND tenant_id=?",
            [doc_id, version_num, tenant_id],
        ).fetchone()
    if not row:
        return None
    ocr_text_plain: Optional[str] = None
    if row["ocr_text"]:
        try:
            from .crypto import decrypt_text as _dt
            ocr_text_plain = _dt(bytes(row["ocr_text"]))
        except Exception:
            ocr_text_plain = None
    return {
        "id":           row["id"],
        "document_id":  row["document_id"],
        "version_num":  row["version_num"],
        "created_at":   row["created_at"],
        "created_by":   row["created_by"],
        "ocr_text":     ocr_text_plain,
        "extract_data": json.loads(row["extract_data"]) if row["extract_data"] else None,
        "change_reason":row["change_reason"],
    }


def db_set_ocr_result(doc_id: str, encrypted_ocr: bytes, status: str = "completed") -> None:
    with get_db() as conn:
        conn.execute(
            "UPDATE documents SET ocr_text=?, status=?, error=NULL WHERE id=?",
            [encrypted_ocr, status, doc_id],
        )
    # Append an immutable version entry so every OCR run is auditable
    db_insert_document_version(doc_id, encrypted_ocr=encrypted_ocr, change_reason="ocr_result")

def db_set_document_failed(doc_id: str, error: str) -> None:
    with get_db() as conn:
        conn.execute(
            "UPDATE documents SET status='failed', error=? WHERE id=?",
            [error, doc_id],
        )

def db_enqueue_job(doc_id: str, lang: str = "eng") -> str:
    """Add a job to the queue and return its ID."""
    job_id = str(uuid.uuid4())
    with get_db() as conn:
        conn.execute(
            "INSERT INTO ocr_jobs (id, document_id, lang, status, created_at) VALUES (?,?,?,'queued',?)",
            [job_id, doc_id, lang, _now()],
        )
    return job_id

def db_claim_next_job() -> Optional[tuple]:
    """Atomically claim the oldest queued job.

    Returns (job_id, document_id, lang) or None if the queue is empty.
    """
    with get_db() as conn:
        row = conn.execute(
            "SELECT id, document_id, lang FROM ocr_jobs WHERE status='queued' ORDER BY created_at LIMIT 1"
        ).fetchone()
        if row is None:
            return None
        job_id, doc_id, lang = row["id"], row["document_id"], row["lang"]
        conn.execute(
            "UPDATE ocr_jobs SET status='processing', started_at=? WHERE id=?",
            [_now(), job_id],
        )
    return job_id, doc_id, lang

def db_complete_job(job_id: str) -> None:
    with get_db() as conn:
        conn.execute(
            "UPDATE ocr_jobs SET status='done', completed_at=? WHERE id=?",
            [_now(), job_id],
        )

def db_fail_job(job_id: str, error: str) -> None:
    with get_db() as conn:
        conn.execute(
            "UPDATE ocr_jobs SET status='failed', completed_at=?, error=? WHERE id=?",
            [_now(), error, job_id],
        )

def db_get_all_schemas(tenant_id: str = "default") -> dict:
    """Return {doc_type: schema_dict} for all stored schemas."""
    with get_db() as conn:
        rows = conn.execute(
            "SELECT doc_type, schema_data FROM schemas WHERE tenant_id=?",
            [tenant_id],
        ).fetchall()
    result: dict = {}
    for row in rows:
        try:
            result[row["doc_type"]] = json.loads(row["schema_data"])
        except Exception:
            pass
    return result

def db_upsert_schema(doc_type: str, schema_json: str, tenant_id: str = "default") -> None:
    with get_db() as conn:
        conn.execute(
            """INSERT INTO schemas (doc_type, tenant_id, schema_data, updated_at) VALUES (?,?,?,?)
               ON CONFLICT(tenant_id, doc_type) DO UPDATE SET
                   schema_data = excluded.schema_data,
                   updated_at  = excluded.updated_at""",
            [doc_type, tenant_id, schema_json, _now()],
        )

def db_delete_schema(doc_type: str, tenant_id: str = "default") -> bool:
    with get_db() as conn:
        cur = conn.execute(
            "DELETE FROM schemas WHERE doc_type=? AND tenant_id=?",
            [doc_type, tenant_id],
        )
    return cur.rowcount > 0

def db_get_rules(
    document_type: Optional[str] = None,
    active_only: bool = False,
    tenant_id: str = "default",
) -> list:
    """Return a list of rule dicts, optionally filtered by doc_type and status.
    Only returns non-deleted rules (deleted_at IS NULL).
    """
    query = "SELECT * FROM rules WHERE deleted_at IS NULL AND tenant_id=?"
    params: list = [tenant_id]
    if document_type:
        query += " AND document_type=?"
        params.append(document_type)
    if active_only:
        query += " AND is_active=1"
    query += " ORDER BY priority ASC"
    with get_db() as conn:
        rows = conn.execute(query, params).fetchall()
    return [_row_to_rule(r) for r in rows]

def db_get_deleted_rules(
    document_type: Optional[str] = None,
    tenant_id: str = "default",
) -> list:
    """Return rules that have been soft-deleted (in the recycle bin)."""
    query = "SELECT * FROM rules WHERE deleted_at IS NOT NULL AND tenant_id=?"
    params: list = [tenant_id]
    if document_type:
        query += " AND document_type=?"
        params.append(document_type)
    query += " ORDER BY deleted_at DESC, priority ASC"
    with get_db() as conn:
        rows = conn.execute(query, params).fetchall()
    return [_row_to_rule(r) for r in rows]

def db_soft_delete_by_doctype(document_type: str, tenant_id: str = "default") -> int:
    """Move all active rules for a doc type to the recycle bin.

    Sets is_active=0 and deleted_at=now().  Returns count of affected rows.
    """
    now = _now()
    with get_db() as conn:
        cur = conn.execute(
            "UPDATE rules SET is_active=0, deleted_at=? "
            "WHERE document_type=? AND tenant_id=? AND deleted_at IS NULL",
            [now, document_type, tenant_id],
        )
    return cur.rowcount

def db_restore_by_doctype(document_type: str, tenant_id: str = "default") -> int:
    """Restore all soft-deleted rules for a doc type (clear deleted_at).

    Rules are restored as inactive so the user can re-enable them deliberately.
    Returns count of restored rows.
    """
    with get_db() as conn:
        cur = conn.execute(
            "UPDATE rules SET deleted_at=NULL "
            "WHERE document_type=? AND tenant_id=? AND deleted_at IS NOT NULL",
            [document_type, tenant_id],
        )
    return cur.rowcount

def db_purge_by_doctype(document_type: str, tenant_id: str = "default") -> int:
    """Permanently delete all soft-deleted rules for a doc type from the DB.

    Returns count of deleted rows.
    """
    with get_db() as conn:
        cur = conn.execute(
            "DELETE FROM rules WHERE document_type=? AND tenant_id=? AND deleted_at IS NOT NULL",
            [document_type, tenant_id],
        )
    return cur.rowcount

def db_get_rule(rule_id: str, tenant_id: str = "default") -> Optional[dict]:
    """Return one rule dict or None."""
    with get_db() as conn:
        row = conn.execute(
            "SELECT * FROM rules WHERE id=? AND tenant_id=?",
            [rule_id, tenant_id],
        ).fetchone()
    return _row_to_rule(row) if row else None

def db_insert_rule(
    name: str,
    document_type: str,
    conditions: dict,
    actions: dict,
    priority: int = 100,
    is_active: bool = True,
    tenant_id: str = "default",
) -> str:
    """Insert a new rule and return its generated ID."""
    rule_id = str(uuid.uuid4())
    now = _now()
    with get_db() as conn:
        conn.execute(
            """INSERT INTO rules
               (id, tenant_id, name, document_type, conditions, actions,
                priority, is_active, version, created_at, updated_at)
               VALUES (?,?,?,?,?,?,?,?,0,?,?)""",
            [
                rule_id,
                tenant_id,
                name,
                document_type,
                json.dumps(conditions),
                json.dumps(actions),
                priority,
                1 if is_active else 0,
                now,
                now,
            ],
        )
    return rule_id

def db_update_rule(rule_id: str, tenant_id: str = "default", **fields) -> bool:
    """
    Update a rule.  *fields* may include: name, document_type, conditions
    (dict), actions (dict), priority, is_active.

    Automatically bumps the version counter and updated_at.
    Returns True if the row existed.
    """
    if not fields:
        return False

    
    for k in ("conditions", "actions"):
        if k in fields and isinstance(fields[k], dict):
            fields[k] = json.dumps(fields[k])

    if "is_active" in fields:
        fields["is_active"] = 1 if fields["is_active"] else 0

    
    fields["version"] = None          
    fields["updated_at"] = _now()

    
    set_parts = []
    params = []
    for k, v in fields.items():
        if k == "version":
            set_parts.append("version = version + 1")
        else:
            set_parts.append(f"{k}=?")
            params.append(v)
    params.extend([rule_id, tenant_id])

    with get_db() as conn:
        cur = conn.execute(
            f"UPDATE rules SET {', '.join(set_parts)} WHERE id=? AND tenant_id=?",
            params,
        )
    return cur.rowcount > 0

def db_delete_rule(rule_id: str, tenant_id: str = "default") -> bool:
    """Delete a rule.  Returns True if the row existed."""
    with get_db() as conn:
        cur = conn.execute(
            "DELETE FROM rules WHERE id=? AND tenant_id=?",
            [rule_id, tenant_id],
        )
    return cur.rowcount > 0

def _row_to_rule(row) -> dict:
    """Convert a rules DB row to a plain dict."""
    return {
        "id":            row["id"],
        "name":          row["name"],
        "document_type": row["document_type"],
        "conditions":    json.loads(row["conditions"] or "{}"),
        "actions":       json.loads(row["actions"] or "{}"),
        "priority":      row["priority"],
        "is_active":     bool(row["is_active"]),
        "version":       row["version"],
        "created_at":    row["created_at"],
        "updated_at":    row["updated_at"],
        "deleted_at":    row["deleted_at"],
    }

def _now() -> str:
    return datetime.now(timezone.utc).isoformat()

def _format_size(size_bytes: int) -> str:
    if size_bytes < 1024:
        return f"{size_bytes} B"
    if size_bytes < 1024 ** 2:
        return f"{size_bytes / 1024:.1f} KB"
    return f"{size_bytes / 1024 ** 2:.1f} MB"

def _row_to_doc(row) -> dict:
    """Convert a documents DB row to the metadata dict used by the API."""
    size_bytes = row["size_bytes"] or 0
    try:
        storage_key = row["storage_key"] or ""
    except (IndexError, KeyError):
        storage_key = ""
    return {
        "id": row["id"],
        "name": row["name"],
        "type": row["doc_type"],
        "mime_type": row["mime_type"] or "",
        "size": row["size_display"] or _format_size(size_bytes),
        "size_bytes": size_bytes,
        "status": row["status"],
        "uploaded_at": row["uploaded_at"],
        "file_path": "",
        "error": row["error"],
        "storage_key": storage_key,
        "extraction_model": row["extraction_model"] if "extraction_model" in row.keys() else "",
        "folder_id": row["folder_id"] if "folder_id" in row.keys() else None,
        "deleted_at": row["deleted_at"] if "deleted_at" in row.keys() else None,
    }


def _row_to_workflow(row) -> dict:
    return {
        "id":            row["id"],
        "name":          row["name"],
        "document_type": row["document_type"],
        "definition":    json.loads(row["definition"] or "{}"),
        "is_active":     bool(row["is_active"]),
        "version":       row["version"],
        "created_at":    row["created_at"],
        "updated_at":    row["updated_at"],
    }


def _row_to_execution(row) -> dict:
    return {
        "id":              row["id"],
        "workflow_id":     row["workflow_id"],
        "status":          row["status"],
        "current_node":    row["current_node"],
        "input_data":      json.loads(row["input_data"] or "{}"),
        "execution_trace": json.loads(row["execution_trace"] or "[]"),
        "final_result":    row["final_result"],
        "error":           row["error"],
        "created_at":      row["created_at"],
        "updated_at":      row["updated_at"],
    }


def db_insert_workflow(
    name: str,
    document_type: str,
    definition: dict,
    is_active: bool = True,
    tenant_id: str = "default",
) -> str:
    wf_id = str(uuid.uuid4())
    now = _now()
    with get_db() as conn:
        conn.execute(
            "INSERT INTO workflows "
            "(id, tenant_id, name, document_type, definition, is_active, version, created_at, updated_at) "
            "VALUES (?,?,?,?,?,?,1,?,?)",
            [wf_id, tenant_id, name, document_type,
             json.dumps(definition), 1 if is_active else 0, now, now],
        )
    return wf_id


def db_get_workflow(wf_id: str, tenant_id: str = "default") -> Optional[dict]:
    with get_db() as conn:
        row = conn.execute(
            "SELECT * FROM workflows WHERE id=? AND tenant_id=?",
            [wf_id, tenant_id],
        ).fetchone()
    return _row_to_workflow(row) if row else None


def db_list_workflows(
    document_type: Optional[str] = None,
    active_only: bool = False,
    tenant_id: str = "default",
) -> list:
    query = "SELECT * FROM workflows WHERE tenant_id=?"
    params: list = [tenant_id]
    if document_type:
        query += " AND document_type=?"
        params.append(document_type)
    if active_only:
        query += " AND is_active=1"
    query += " ORDER BY updated_at DESC"
    with get_db() as conn:
        rows = conn.execute(query, params).fetchall()
    return [_row_to_workflow(r) for r in rows]


def db_update_workflow(wf_id: str, tenant_id: str = "default", **fields) -> bool:
    if not fields:
        return False
    if "definition" in fields and isinstance(fields["definition"], dict):
        fields["definition"] = json.dumps(fields["definition"])
    if "is_active" in fields:
        fields["is_active"] = 1 if fields["is_active"] else 0
    fields["version"] = None
    fields["updated_at"] = _now()
    set_parts = []
    params = []
    for k, v in fields.items():
        if k == "version":
            set_parts.append("version = version + 1")
        else:
            set_parts.append(f"{k}=?")
            params.append(v)
    params.extend([wf_id, tenant_id])
    with get_db() as conn:
        cur = conn.execute(
            f"UPDATE workflows SET {', '.join(set_parts)} WHERE id=? AND tenant_id=?",
            params,
        )
    return cur.rowcount > 0


def db_delete_workflow(wf_id: str, tenant_id: str = "default") -> bool:
    with get_db() as conn:
        cur = conn.execute(
            "DELETE FROM workflows WHERE id=? AND tenant_id=?",
            [wf_id, tenant_id],
        )
    return cur.rowcount > 0


def db_insert_execution(
    workflow_id: str,
    input_data: dict,
    tenant_id: str = "default",
) -> str:
    ex_id = str(uuid.uuid4())
    now = _now()
    with get_db() as conn:
        conn.execute(
            "INSERT INTO workflow_executions "
            "(id, tenant_id, workflow_id, status, input_data, execution_trace, created_at, updated_at) "
            "VALUES (?,?,?,'pending',?,?,?,?)",
            [ex_id, tenant_id, workflow_id, json.dumps(input_data), "[]", now, now],
        )
    return ex_id


def db_update_execution(ex_id: str, **fields) -> None:
    if not fields:
        return
    if "input_data" in fields and isinstance(fields["input_data"], dict):
        fields["input_data"] = json.dumps(fields["input_data"])
    if "execution_trace" in fields and isinstance(fields["execution_trace"], list):
        fields["execution_trace"] = json.dumps(fields["execution_trace"])
    fields["updated_at"] = _now()
    set_clause = ", ".join(f"{k}=?" for k in fields)
    params = list(fields.values()) + [ex_id]
    with get_db() as conn:
        conn.execute(f"UPDATE workflow_executions SET {set_clause} WHERE id=?", params)


def db_get_execution(ex_id: str, tenant_id: str = "default") -> Optional[dict]:
    with get_db() as conn:
        row = conn.execute(
            "SELECT * FROM workflow_executions WHERE id=? AND tenant_id=?",
            [ex_id, tenant_id],
        ).fetchone()
    return _row_to_execution(row) if row else None


def db_list_executions(workflow_id: str, tenant_id: str = "default") -> list:
    with get_db() as conn:
        rows = conn.execute(
            "SELECT * FROM workflow_executions WHERE workflow_id=? AND tenant_id=? ORDER BY created_at DESC",
            [workflow_id, tenant_id],
        ).fetchall()
    return [_row_to_execution(r) for r in rows]


# ── Notifications ─────────────────────────────────────────────────────────────

def _row_to_notification(row) -> dict:
    return {
        "id":         row["id"],
        "username":   row["username"],
        "type":       row["type"],
        "title":      row["title"],
        "message":    row["message"],
        "link_type":  row["link_type"],
        "link_id":    row["link_id"],
        "is_read":    bool(row["is_read"]),
        "created_at": row["created_at"],
    }


def db_insert_notification(
    username: str,
    title: str,
    message: str = "",
    notif_type: str = "info",
    link_type: Optional[str] = None,
    link_id: Optional[str] = None,
    tenant_id: str = "default",
) -> str:
    notif_id = str(uuid.uuid4())
    now = _now()
    with get_db() as conn:
        conn.execute(
            "INSERT INTO notifications "
            "(id, tenant_id, username, type, title, message, link_type, link_id, is_read, created_at) "
            "VALUES (?,?,?,?,?,?,?,?,0,?)",
            [notif_id, tenant_id, username, notif_type, title, message, link_type, link_id, now],
        )
    return notif_id


def db_list_notifications(
    username: str,
    unread_only: bool = False,
    tenant_id: str = "default",
) -> list:
    with get_db() as conn:
        if unread_only:
            rows = conn.execute(
                "SELECT * FROM notifications WHERE username=? AND tenant_id=? "
                "AND is_read=0 ORDER BY created_at DESC",
                [username, tenant_id],
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM notifications WHERE username=? AND tenant_id=? "
                "ORDER BY created_at DESC LIMIT 100",
                [username, tenant_id],
            ).fetchall()
    return [_row_to_notification(r) for r in rows]


def db_mark_notifications_read(
    username: str,
    notif_ids: Optional[list] = None,
    tenant_id: str = "default",
) -> None:
    """Mark specific notifications read, or all for a user if notif_ids is None."""
    with get_db() as conn:
        if notif_ids:
            placeholders = ",".join("?" * len(notif_ids))
            conn.execute(
                f"UPDATE notifications SET is_read=1 "
                f"WHERE username=? AND tenant_id=? AND id IN ({placeholders})",
                [username, tenant_id] + notif_ids,
            )
        else:
            conn.execute(
                "UPDATE notifications SET is_read=1 WHERE username=? AND tenant_id=?",
                [username, tenant_id],
            )


def db_delete_notifications(username: str, tenant_id: str = "default") -> None:
    """Delete all read notifications for a user."""
    with get_db() as conn:
        conn.execute(
            "DELETE FROM notifications WHERE username=? AND tenant_id=? AND is_read=1",
            [username, tenant_id],
        )


# ── RBAC helpers ─────────────────────────────────────────────────────────────

def _row_to_user_rbac(row) -> dict:
    """Convert a users DB row to a public RBAC dict (no secrets)."""
    try:
        roles = json.loads(row["roles"]) if row["roles"] else ["user"]
    except Exception:
        roles = ["user"]
    try:
        permissions = json.loads(row["permissions"]) if row["permissions"] else []
    except Exception:
        permissions = []

    def _safe(col: str, default: str = "") -> str:
        """Safely read a column that may not exist in older DBs."""
        try:
            v = row[col]
            return v if v is not None else default
        except (IndexError, KeyError):
            return default

    return {
        "username":     row["username"],
        "tenant_id":    _safe("tenant_id", "default"),
        "display_name": _safe("display_name"),
        "avatar_data":  _safe("avatar_data"),
        "first_name":   _safe("first_name"),
        "last_name":    _safe("last_name"),
        "email":        _safe("email"),
        "phone":        _safe("phone"),
        "mfa_enabled":  bool(row["mfa_enabled"]) if "mfa_enabled" in row.keys() else True,
        "roles":        roles,
        "is_active":    bool(row["is_active"]) if row["is_active"] is not None else True,
        "permissions":  permissions,
        "created_at":   row["created_at"] if "created_at" in row.keys() else "",
    }


def db_list_users_rbac(tenant_id: str = "default") -> list:
    """Return all users with RBAC fields (no secrets)."""
    with get_db() as conn:
        rows = conn.execute(
            "SELECT * FROM users WHERE tenant_id=?", [tenant_id]
        ).fetchall()
    return [_row_to_user_rbac(r) for r in rows]


def db_get_user_rbac(username: str) -> Optional[dict]:
    """Return a single user with RBAC fields, or None."""
    with get_db() as conn:
        row = conn.execute("SELECT * FROM users WHERE username=?", [username]).fetchone()
    return _row_to_user_rbac(row) if row else None


def db_create_user_rbac(
    username: str,
    password_hash: str,
    roles: list,
    permissions: list,
    is_active: bool = True,
    mfa_enabled: bool = True,
    first_name: str = "",
    last_name: str = "",
    email: str = "",
    phone: str = "",
    display_name: str = "",
    avatar_data: str = "",
    tenant_id: str = "default",
) -> None:
    """Insert a new user with full RBAC + profile fields."""
    with get_db() as conn:
        conn.execute(
            """INSERT INTO users
               (username, tenant_id, password_hash, totp_secret, mfa_confirmed, mfa_enabled,
                preferences, roles, permissions, is_active,
                first_name, last_name, email, phone, display_name, avatar_data, created_at)
               VALUES (?,?,?,NULL,0,?,{},?,?,?,?,?,?,?,?,?,?)
               ON CONFLICT(username) DO NOTHING""".replace("{}", "'{}'"),
            [
                username,
                tenant_id,
                password_hash,
                1 if mfa_enabled else 0,
                json.dumps(roles),
                json.dumps(permissions),
                1 if is_active else 0,
                first_name,
                last_name,
                email,
                phone,
                display_name,
                avatar_data,
                _now(),
            ],
        )


def db_update_user_rbac(username: str, **fields) -> bool:
    """Update RBAC and profile fields.
    Allowed: roles, permissions, is_active, password_hash, first_name, last_name, email, phone.
    """
    _json_cols = {"roles", "permissions"}
    _allowed   = {"roles", "permissions", "is_active", "password_hash",
                  "first_name", "last_name", "email", "phone",
                  "display_name", "avatar_data", "mfa_enabled"}
    updates = {k: v for k, v in fields.items() if k in _allowed}
    if not updates:
        return False
    set_parts, params = [], []
    for k, v in updates.items():
        set_parts.append(f"{k}=?")
        params.append(json.dumps(v) if k in _json_cols else v)
    params.append(username)
    with get_db() as conn:
        cur = conn.execute(
            f"UPDATE users SET {', '.join(set_parts)} WHERE username=?", params
        )
        return cur.rowcount > 0


def db_delete_user(username: str) -> bool:
    """Hard-delete a user by username."""
    with get_db() as conn:
        cur = conn.execute("DELETE FROM users WHERE username=?", [username])
        return cur.rowcount > 0


# ── Document Folders ──────────────────────────────────────────────────────────

def _row_to_folder(row) -> dict:
    return {
        "id":         row["id"],
        "tenant_id":  row["tenant_id"],
        "parent_id":  row["parent_id"],
        "name":       row["name"],
        "color":      row["color"],
        "icon":       row["icon"],
        "sort_order": row["sort_order"],
        "created_at": row["created_at"],
        "created_by": row["created_by"],
        "updated_at": row["updated_at"],
        "deleted_at": row["deleted_at"] if "deleted_at" in row.keys() else None,
    }


def db_create_folder(
    name: str,
    tenant_id: str = "default",
    parent_id: Optional[str] = None,
    color: str = "#1677ff",
    icon: str = "folder",
    sort_order: int = 0,
    created_by: str = "system",
) -> dict:
    folder_id = str(uuid.uuid4())
    now = _now()
    with get_db() as conn:
        conn.execute(
            "INSERT INTO document_folders "
            "(id, tenant_id, parent_id, name, color, icon, sort_order, created_at, created_by, updated_at) "
            "VALUES (?,?,?,?,?,?,?,?,?,?)",
            [folder_id, tenant_id, parent_id, name, color, icon, sort_order, now, created_by, now],
        )
    return db_get_folder(folder_id, tenant_id)  # type: ignore[return-value]


def db_get_folder(folder_id: str, tenant_id: str = "default") -> Optional[dict]:
    with get_db() as conn:
        row = conn.execute(
            "SELECT * FROM document_folders WHERE id=? AND tenant_id=?",
            [folder_id, tenant_id],
        ).fetchone()
    return _row_to_folder(row) if row else None


def db_list_folders(tenant_id: str = "default") -> list:
    """Return all folders for a tenant (flat list; tree is assembled in the API layer)."""
    with get_db() as conn:
        rows = conn.execute(
            "SELECT * FROM document_folders WHERE tenant_id=? AND deleted_at IS NULL ORDER BY sort_order ASC, name ASC",
            [tenant_id],
        ).fetchall()
    return [_row_to_folder(r) for r in rows]


def db_update_folder(
    folder_id: str,
    tenant_id: str = "default",
    **fields,
) -> Optional[dict]:
    if not fields:
        return db_get_folder(folder_id, tenant_id)
    fields["updated_at"] = _now()
    set_clause = ", ".join(f"{k}=?" for k in fields)
    values = list(fields.values()) + [folder_id, tenant_id]
    with get_db() as conn:
        conn.execute(
            f"UPDATE document_folders SET {set_clause} WHERE id=? AND tenant_id=?",
            values,
        )
    return db_get_folder(folder_id, tenant_id)


def db_delete_folder(folder_id: str, tenant_id: str = "default") -> bool:
    """Delete a folder and move its direct documents to the parent folder (or root)."""
    folder = db_get_folder(folder_id, tenant_id)
    if not folder:
        return False
    parent_id = folder["parent_id"]
    with get_db() as conn:
        # Reassign direct documents to the parent (or root if no parent).
        conn.execute(
            "UPDATE documents SET folder_id=? WHERE folder_id=? AND tenant_id=?",
            [parent_id, folder_id, tenant_id],
        )
        conn.execute(
            "DELETE FROM document_folders WHERE id=? AND tenant_id=?",
            [folder_id, tenant_id],
        )
    return True


def db_is_ancestor(folder_id: str, candidate_parent_id: str, tenant_id: str = "default") -> bool:
    """Return True if folder_id is an ancestor of candidate_parent_id (cycle detection)."""
    visited: set = set()
    current = candidate_parent_id
    while current is not None:
        if current == folder_id:
            return True
        if current in visited:
            break
        visited.add(current)
        row = db_get_folder(current, tenant_id)
        if row is None:
            break
        current = row["parent_id"]
    return False


# ─────────────────────────────────────────────────────────────────────────────
# ── Recycle Bin / Soft-Delete helpers ─────────────────────────────────────────
# ─────────────────────────────────────────────────────────────────────────────

def _collect_folder_subtree(folder_id: str, tenant_id: str, conn) -> list:
    """BFS to collect folder_id + all descendant folder IDs using an open connection."""
    ids = [folder_id]
    queue = [folder_id]
    while queue:
        ph = ",".join("?" * len(queue))
        children = conn.execute(
            f"SELECT id FROM document_folders WHERE parent_id IN ({ph}) AND tenant_id=?",
            queue + [tenant_id],
        ).fetchall()
        queue = [r[0] for r in children]
        ids.extend(queue)
    return ids


def db_soft_delete_folder_tree(folder_id: str, tenant_id: str = "default") -> bool:
    """Soft-delete a folder, all its descendants, and all docs inside them."""
    folder = db_get_folder(folder_id, tenant_id)
    if not folder:
        return False
    now = _now()
    with get_db() as conn:
        all_folder_ids = _collect_folder_subtree(folder_id, tenant_id, conn)
        ph = ",".join("?" * len(all_folder_ids))
        conn.execute(
            f"UPDATE document_folders SET deleted_at=? WHERE id IN ({ph}) AND tenant_id=?",
            [now] + all_folder_ids + [tenant_id],
        )
        conn.execute(
            f"UPDATE documents SET deleted_at=? WHERE folder_id IN ({ph}) AND tenant_id=? AND deleted_at IS NULL",
            [now] + all_folder_ids + [tenant_id],
        )
    return True


def db_soft_delete_document(doc_id: str, tenant_id: str = "default") -> bool:
    """Soft-delete a single document (moves to Recycle Bin)."""
    doc = db_get_document(doc_id, tenant_id)
    if not doc or doc.get("deleted_at"):
        return False
    with get_db() as conn:
        conn.execute(
            "UPDATE documents SET deleted_at=? WHERE id=? AND tenant_id=?",
            [_now(), doc_id, tenant_id],
        )
    return True


def db_restore_folder_tree(folder_id: str, tenant_id: str = "default") -> bool:
    """Restore a soft-deleted folder and all its descendants + their documents."""
    with get_db() as conn:
        all_folder_ids = _collect_folder_subtree(folder_id, tenant_id, conn)
        ph = ",".join("?" * len(all_folder_ids))
        conn.execute(
            f"UPDATE document_folders SET deleted_at=NULL WHERE id IN ({ph}) AND tenant_id=?",
            all_folder_ids + [tenant_id],
        )
        conn.execute(
            f"UPDATE documents SET deleted_at=NULL WHERE folder_id IN ({ph}) AND tenant_id=?",
            all_folder_ids + [tenant_id],
        )
    return True


def db_restore_document(doc_id: str, tenant_id: str = "default") -> bool:
    """Restore a single soft-deleted document from the Recycle Bin."""
    with get_db() as conn:
        conn.execute(
            "UPDATE documents SET deleted_at=NULL WHERE id=? AND tenant_id=?",
            [doc_id, tenant_id],
        )
    return True


def db_list_trash(tenant_id: str = "default") -> dict:
    """Return top-level trashed items visible in the Recycle Bin.

    Only shows the root of each trashed subtree:
    - Folders whose parent is NOT also trashed (or has no parent).
    - Documents that are trashed but whose folder is NOT trashed (or has no folder).
    """
    with get_db() as conn:
        folder_rows = conn.execute(
            """
            SELECT f.* FROM document_folders f
            WHERE f.tenant_id=? AND f.deleted_at IS NOT NULL
              AND (f.parent_id IS NULL OR NOT EXISTS(
                  SELECT 1 FROM document_folders p
                  WHERE p.id = f.parent_id AND p.deleted_at IS NOT NULL
              ))
            ORDER BY f.deleted_at DESC
            """,
            [tenant_id],
        ).fetchall()
        doc_rows = conn.execute(
            """
            SELECT d.* FROM documents d
            WHERE d.tenant_id=? AND d.deleted_at IS NOT NULL
              AND (d.folder_id IS NULL OR NOT EXISTS(
                  SELECT 1 FROM document_folders f
                  WHERE f.id = d.folder_id AND f.deleted_at IS NOT NULL
              ))
            ORDER BY d.deleted_at DESC
            """,
            [tenant_id],
        ).fetchall()
    return {
        "folders":   [_row_to_folder(r) for r in folder_rows],
        "documents": [_row_to_doc(r)    for r in doc_rows],
    }


def db_permanent_delete_folder_tree(folder_id: str, tenant_id: str = "default") -> list:
    """Permanently delete a folder tree (folder + descendants + docs).

    Returns list of storage_key strings that should be removed from object storage.
    """
    with get_db() as conn:
        all_folder_ids = _collect_folder_subtree(folder_id, tenant_id, conn)
        ph = ",".join("?" * len(all_folder_ids))
        storage_keys = [
            r[0] for r in conn.execute(
                f"SELECT storage_key FROM documents WHERE folder_id IN ({ph}) AND tenant_id=?",
                all_folder_ids + [tenant_id],
            ).fetchall() if r[0]
        ]
        conn.execute(
            f"""DELETE FROM extraction_history WHERE document_id IN (
                SELECT id FROM documents WHERE folder_id IN ({ph}) AND tenant_id=?
            )""",
            all_folder_ids + [tenant_id],
        )
        conn.execute(
            f"DELETE FROM documents WHERE folder_id IN ({ph}) AND tenant_id=?",
            all_folder_ids + [tenant_id],
        )
        conn.execute(
            f"DELETE FROM document_folders WHERE id IN ({ph}) AND tenant_id=?",
            all_folder_ids + [tenant_id],
        )
    return storage_keys


def db_permanent_delete_document(doc_id: str, tenant_id: str = "default") -> Optional[str]:
    """Permanently delete a single document. Returns its storage_key (or None)."""
    doc = db_get_document(doc_id, tenant_id)
    if not doc:
        return None
    storage_key = doc.get("storage_key") or None
    db_delete_document(doc_id, tenant_id)
    return storage_key


def db_empty_trash(tenant_id: str = "default") -> dict:
    """Permanently delete ALL trashed items for a tenant.

    Returns counts and storage_keys list for object-storage cleanup.
    """
    with get_db() as conn:
        storage_keys = [
            r[0] for r in conn.execute(
                "SELECT storage_key FROM documents WHERE tenant_id=? AND deleted_at IS NOT NULL",
                [tenant_id],
            ).fetchall() if r[0]
        ]
        folder_count = conn.execute(
            "SELECT COUNT(*) FROM document_folders WHERE tenant_id=? AND deleted_at IS NOT NULL",
            [tenant_id],
        ).fetchone()[0]
        doc_count = conn.execute(
            "SELECT COUNT(*) FROM documents WHERE tenant_id=? AND deleted_at IS NOT NULL",
            [tenant_id],
        ).fetchone()[0]
        conn.execute(
            """DELETE FROM extraction_history WHERE document_id IN (
                SELECT id FROM documents WHERE tenant_id=? AND deleted_at IS NOT NULL
            )""",
            [tenant_id],
        )
        conn.execute(
            "DELETE FROM documents WHERE tenant_id=? AND deleted_at IS NOT NULL",
            [tenant_id],
        )
        conn.execute(
            "DELETE FROM document_folders WHERE tenant_id=? AND deleted_at IS NOT NULL",
            [tenant_id],
        )
    return {
        "deleted_folders":   folder_count,
        "deleted_documents": doc_count,
        "storage_keys":      storage_keys,
    }


def db_move_folder(folder_id: str, new_parent_id: Optional[str], tenant_id: str = "default") -> Optional[dict]:
    """Move a folder to a new parent, with cycle-prevention."""
    if new_parent_id is not None:
        if new_parent_id == folder_id:
            raise ValueError("A folder cannot be its own parent")
        if db_is_ancestor(folder_id, new_parent_id, tenant_id):
            raise ValueError("Cannot move a folder into one of its own descendants")
    return db_update_folder(folder_id, tenant_id, parent_id=new_parent_id)


def db_get_folder_doc_count(folder_id: str, tenant_id: str = "default", recursive: bool = False) -> int:
    """Return document count for a folder (optionally recursive over all descendants)."""
    if not recursive:
        with get_db() as conn:
            row = conn.execute(
                "SELECT COUNT(*) FROM documents WHERE folder_id=? AND tenant_id=? AND deleted_at IS NULL",
                [folder_id, tenant_id],
            ).fetchone()
        return row[0] if row else 0
    # Recursive: collect all descendant folder IDs first, then count.
    folder_ids: list = [folder_id]
    queue: list = [folder_id]
    with get_db() as conn:
        while queue:
            placeholders = ",".join("?" * len(queue))
            children = conn.execute(
                f"SELECT id FROM document_folders WHERE parent_id IN ({placeholders}) AND tenant_id=? AND deleted_at IS NULL",
                queue + [tenant_id],
            ).fetchall()
            queue = [r[0] for r in children]
            folder_ids.extend(queue)
        placeholders = ",".join("?" * len(folder_ids))
        row = conn.execute(
            f"SELECT COUNT(*) FROM documents WHERE folder_id IN ({placeholders}) AND tenant_id=? AND deleted_at IS NULL",
            folder_ids + [tenant_id],
        ).fetchone()
    return row[0] if row else 0


def db_assign_document_folder(doc_id: str, folder_id: Optional[str], tenant_id: str = "default") -> None:
    """Move a document to a folder (or root if folder_id is None)."""
    with get_db() as conn:
        conn.execute(
            "UPDATE documents SET folder_id=? WHERE id=? AND tenant_id=?",
            [folder_id, doc_id, tenant_id],
        )


def db_bulk_assign_document_folder(doc_ids: list, folder_id: Optional[str], tenant_id: str = "default") -> int:
    """Move multiple documents to a folder. Returns count of updated rows."""
    if not doc_ids:
        return 0
    placeholders = ",".join("?" * len(doc_ids))
    with get_db() as conn:
        cur = conn.execute(
            f"UPDATE documents SET folder_id=? WHERE id IN ({placeholders}) AND tenant_id=?",
            [folder_id] + doc_ids + [tenant_id],
        )
    return cur.rowcount


def db_list_documents_in_folder_tree(folder_id: str, tenant_id: str = "default") -> list:
    """Return all documents within a folder and all its descendants."""
    folder_ids: list = [folder_id]
    queue: list = [folder_id]
    with get_db() as conn:
        while queue:
            placeholders = ",".join("?" * len(queue))
            children = conn.execute(
                f"SELECT id FROM document_folders WHERE parent_id IN ({placeholders}) AND tenant_id=?",
                queue + [tenant_id],
            ).fetchall()
            queue = [r[0] for r in children]
            folder_ids.extend(queue)
        placeholders = ",".join("?" * len(folder_ids))
        rows = conn.execute(
            f"SELECT * FROM documents WHERE folder_id IN ({placeholders}) AND tenant_id=? AND deleted_at IS NULL ORDER BY uploaded_at DESC",
            folder_ids + [tenant_id],
        ).fetchall()
    return [_row_to_doc(r) for r in rows]



# -----------------------------------------------------------------------------
# -- User Session helpers ------------------------------------------------------
# -----------------------------------------------------------------------------

def db_record_session(
    jti: str,
    username: str,
    tenant_id: str,
    expires_at: str,
    ip_address: str = "",
    user_agent: str = "",
) -> None:
    """Record a new authenticated session (called on login)."""
    from datetime import datetime, timezone
    now = datetime.now(timezone.utc).isoformat()
    with get_db() as conn:
        conn.execute(
            """INSERT OR REPLACE INTO user_sessions
               (jti, username, tenant_id, created_at, last_seen, expires_at,
                ip_address, user_agent, is_revoked)
               VALUES (?,?,?,?,?,?,?,?,0)""",
            [jti, username, tenant_id, now, now, expires_at, ip_address, user_agent],
        )


def db_list_user_sessions(username: str) -> list:
    """Return all non-revoked, non-expired sessions for a user."""
    from datetime import datetime, timezone
    now = datetime.now(timezone.utc).isoformat()
    with get_db() as conn:
        rows = conn.execute(
            """SELECT jti, username, tenant_id, created_at, last_seen, expires_at,
                      ip_address, user_agent
               FROM user_sessions
               WHERE username=? AND is_revoked=0 AND expires_at>?
               ORDER BY last_seen DESC""",
            [username, now],
        ).fetchall()
    cols = ["jti", "username", "tenant_id", "created_at", "last_seen",
            "expires_at", "ip_address", "user_agent"]
    return [dict(zip(cols, r)) for r in rows]


def db_revoke_session(jti: str) -> bool:
    """Revoke a session by JTI. Returns True if a row was updated."""
    with get_db() as conn:
        cur = conn.execute(
            "UPDATE user_sessions SET is_revoked=1 WHERE jti=?", [jti]
        )
        return cur.rowcount > 0


def db_is_session_revoked(jti: str) -> bool:
    """Return True if the session JTI has been revoked."""
    with get_db() as conn:
        row = conn.execute(
            "SELECT is_revoked FROM user_sessions WHERE jti=?", [jti]
        ).fetchone()
    if row is None:
        return False
    return bool(row[0])


def db_list_all_sessions(tenant_id: str) -> list:
    """Return all non-revoked, non-expired sessions for an entire tenant (admin view)."""
    from datetime import datetime, timezone
    now = datetime.now(timezone.utc).isoformat()
    with get_db() as conn:
        rows = conn.execute(
            """SELECT jti, username, tenant_id, created_at, last_seen, expires_at,
                      ip_address, user_agent
               FROM user_sessions
               WHERE tenant_id=? AND is_revoked=0 AND expires_at>?
               ORDER BY last_seen DESC""",
            [tenant_id, now],
        ).fetchall()
    cols = ["jti", "username", "tenant_id", "created_at", "last_seen",
            "expires_at", "ip_address", "user_agent"]
    return [dict(zip(cols, r)) for r in rows]


# ── Invite JTI one-time-use tracking ─────────────────────────────────────────

def db_is_invite_used(jti: str) -> bool:
    """Return True if this invite JWT has already been redeemed."""
    with get_db() as conn:
        row = conn.execute(
            "SELECT 1 FROM used_invites WHERE jti=?", [jti]
        ).fetchone()
    return row is not None


def db_mark_invite_used(jti: str, expires_at: str) -> None:
    """Record that an invite JWT has been redeemed (prevents reuse)."""
    now = _now()
    with get_db() as conn:
        conn.execute(
            "INSERT OR IGNORE INTO used_invites (jti, used_at, expires_at) VALUES (?,?,?)",
            [jti, now, expires_at],
        )


# ── SSO CSRF state storage ────────────────────────────────────────────────────

def db_set_sso_state(
    state_token: str,
    nonce: str,
    expires_at: float,
    code_verifier: str = "",
) -> None:
    """Persist an SSO CSRF state entry (replaces or inserts)."""
    with get_db() as conn:
        conn.execute(
            """INSERT OR REPLACE INTO sso_states
               (state_token, nonce, expires_at, code_verifier)
               VALUES (?,?,?,?)""",
            [state_token, nonce, expires_at, code_verifier],
        )


def db_get_sso_state(state_token: str) -> Optional[Tuple[str, float, str]]:
    """Return (nonce, expires_at, code_verifier) for the state token, or None if missing/expired.

    Also deletes the row (one-time use) and prunes any expired rows.
    """
    import time as _time
    now = _time.time()
    with get_db() as conn:
        # Prune expired entries
        conn.execute("DELETE FROM sso_states WHERE expires_at < ?", [now])
        row = conn.execute(
            "SELECT nonce, expires_at, code_verifier FROM sso_states WHERE state_token=?",
            [state_token],
        ).fetchone()
        if row:
            conn.execute(
                "DELETE FROM sso_states WHERE state_token=?", [state_token]
            )
    if row is None:
        return None
    return row[0], row[1], row[2] if len(row) > 2 else ""
