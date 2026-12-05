"""initial_schema

Revision ID: 0001
Revises: 
Create Date: 2026-05-14 21:00:45.033611

Full initial schema for OCR Engine — mirrors the DDL in database.py.
Applying this migration on a new database produces the exact same schema as
running init_db() for the first time.
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0001'
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _exec(sql: str) -> None:
    """Run DDL, mapping SQLite's BLOB to PostgreSQL's BYTEA (as database.py does)."""
    if op.get_bind().dialect.name == "postgresql":
        sql = sql.replace(" BLOB,", " BYTEA,")
    op.execute(sql)



def upgrade() -> None:
    """Create all tables and indices."""
    _exec("""
        CREATE TABLE IF NOT EXISTS tenants (
            id         TEXT PRIMARY KEY,
            name       TEXT NOT NULL,
            slug       TEXT NOT NULL UNIQUE,
            plan       TEXT NOT NULL DEFAULT 'free',
            is_active  INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL
        )
    """)

    _exec("""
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
            file_data    BLOB,
            ocr_text     BLOB,
            extract_data TEXT,
            error        TEXT
        )
    """)

    _exec("""
        CREATE TABLE IF NOT EXISTS schemas (
            doc_type    TEXT NOT NULL,
            tenant_id   TEXT NOT NULL DEFAULT 'default',
            schema_data TEXT NOT NULL,
            updated_at  TEXT NOT NULL,
            PRIMARY KEY (tenant_id, doc_type)
        )
    """)

    _exec("""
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
        )
    """)

    _exec("""
        CREATE TABLE IF NOT EXISTS users (
            username      TEXT PRIMARY KEY,
            tenant_id     TEXT NOT NULL DEFAULT 'default',
            password_hash TEXT NOT NULL,
            totp_secret   TEXT,
            mfa_confirmed INTEGER NOT NULL DEFAULT 0,
            preferences   TEXT NOT NULL DEFAULT '{}',
            roles         TEXT NOT NULL DEFAULT '["user"]',
            is_active     INTEGER NOT NULL DEFAULT 1,
            permissions   TEXT NOT NULL DEFAULT '[]',
            first_name    TEXT NOT NULL DEFAULT '',
            last_name     TEXT NOT NULL DEFAULT '',
            email         TEXT NOT NULL DEFAULT '',
            phone         TEXT NOT NULL DEFAULT '',
            display_name  TEXT NOT NULL DEFAULT '',
            avatar_data   TEXT NOT NULL DEFAULT '',
            mfa_enabled   INTEGER NOT NULL DEFAULT 1,
            created_at    TEXT NOT NULL
        )
    """)

    _exec("""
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
        )
    """)

    _exec("""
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
        )
    """)

    _exec("""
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
        )
    """)

    _exec("""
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
        )
    """)

    _exec("""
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
        )
    """)

    _exec("""
        CREATE TABLE IF NOT EXISTS system_settings (
            key   TEXT PRIMARY KEY,
            value TEXT NOT NULL DEFAULT 'null'
        )
    """)

    _exec("""
        CREATE TABLE IF NOT EXISTS audit_log (
            id         TEXT PRIMARY KEY,
            timestamp  TEXT NOT NULL,
            username   TEXT NOT NULL DEFAULT '',
            action     TEXT NOT NULL,
            resource   TEXT NOT NULL DEFAULT '',
            details    TEXT NOT NULL DEFAULT '{}',
            ip_address TEXT NOT NULL DEFAULT '',
            status     TEXT NOT NULL DEFAULT 'success'
        )
    """)

    # Indices
    _exec("CREATE INDEX IF NOT EXISTS idx_docs_tenant     ON documents(tenant_id)")
    _exec("CREATE INDEX IF NOT EXISTS idx_users_tenant    ON users(tenant_id)")
    _exec("CREATE INDEX IF NOT EXISTS idx_rules_doc_type  ON rules(document_type)")
    _exec("CREATE INDEX IF NOT EXISTS idx_rules_active    ON rules(is_active)")
    _exec("CREATE INDEX IF NOT EXISTS idx_rules_tenant    ON rules(tenant_id)")
    _exec("CREATE INDEX IF NOT EXISTS idx_wf_doc_type     ON workflows(document_type)")
    _exec("CREATE INDEX IF NOT EXISTS idx_wf_tenant       ON workflows(tenant_id)")
    _exec("CREATE INDEX IF NOT EXISTS idx_wfex_workflow   ON workflow_executions(workflow_id)")
    _exec("CREATE INDEX IF NOT EXISTS idx_wfex_status     ON workflow_executions(status)")
    _exec("CREATE INDEX IF NOT EXISTS idx_wfex_tenant     ON workflow_executions(tenant_id)")
    _exec("CREATE INDEX IF NOT EXISTS idx_notif_user      ON notifications(username)")
    _exec("CREATE INDEX IF NOT EXISTS idx_notif_unread    ON notifications(username, is_read)")
    _exec("CREATE INDEX IF NOT EXISTS idx_notif_tenant    ON notifications(tenant_id)")
    _exec("CREATE INDEX IF NOT EXISTS idx_docver_doc      ON document_versions(document_id)")
    _exec("CREATE INDEX IF NOT EXISTS idx_docver_tenant   ON document_versions(tenant_id)")
    _exec("CREATE INDEX IF NOT EXISTS idx_audit_ts        ON audit_log(timestamp)")
    _exec("CREATE INDEX IF NOT EXISTS idx_audit_user      ON audit_log(username)")

    # Default system settings
    if op.get_bind().dialect.name == "postgresql":
        _exec("INSERT INTO system_settings (key, value) VALUES ('mfa_enabled', 'true') ON CONFLICT DO NOTHING")
    else:
        _exec("INSERT OR IGNORE INTO system_settings (key, value) VALUES ('mfa_enabled', 'true')")


def downgrade() -> None:
    """Drop all tables (destructive — backup first)."""
    for tbl in [
        "audit_log", "system_settings", "document_versions", "notifications",
        "workflow_executions", "workflows", "rules", "users", "ocr_jobs",
        "schemas", "documents", "tenants",
    ]:
        _exec(f"DROP TABLE IF EXISTS {tbl}")
