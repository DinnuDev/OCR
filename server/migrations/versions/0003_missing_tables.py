"""missing_tables

Revision ID: 0003
Revises: 0002
Create Date: 2026-05-17

Add all tables and columns that were introduced after the initial schema
migration and were being created at runtime via ``CREATE TABLE IF NOT EXISTS``
inside Python startup functions.

Tables added
------------
  document_folders   — folder hierarchy for document organisation
  llm_settings       — global LLM provider configuration (singleton row)
  user_sessions      — active JWT session tracking
  used_invites       — one-time-use invite-token JTI burn list
  sso_states         — SSO PKCE / CSRF state store (Redis fallback)
  extraction_history — per-extraction accuracy feedback
  accuracy_metrics   — aggregated per-field accuracy counters
  training_data      — spaCy NER training examples
  training_sessions  — Training Studio session metadata
  training_documents — individual files uploaded into a training session

Columns added
-------------
  tenants.logo_data, tenants.primary_color, tenants.app_name
  documents.extraction_model, documents.folder_id, documents.deleted_at
  rules.deleted_at
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "0003"
down_revision: Union[str, Sequence[str], None] = "0002"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # ── New columns on existing tables ───────────────────────────────────────

    with op.batch_alter_table("tenants") as batch_op:
        batch_op.add_column(sa.Column("logo_data",     sa.Text(), nullable=False, server_default=""))
        batch_op.add_column(sa.Column("primary_color", sa.Text(), nullable=False, server_default=""))
        batch_op.add_column(sa.Column("app_name",      sa.Text(), nullable=False, server_default=""))

    with op.batch_alter_table("documents") as batch_op:
        batch_op.add_column(sa.Column("extraction_model", sa.Text(), nullable=False, server_default=""))
        batch_op.add_column(sa.Column("folder_id",        sa.Text(), nullable=True))
        batch_op.add_column(sa.Column("deleted_at",       sa.Text(), nullable=True))

    with op.batch_alter_table("rules") as batch_op:
        batch_op.add_column(sa.Column("deleted_at", sa.Text(), nullable=True))

    # ── document_folders ─────────────────────────────────────────────────────

    op.execute("""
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
        )
    """)
    op.execute("CREATE INDEX IF NOT EXISTS idx_folders_parent ON document_folders(parent_id)")
    op.execute("CREATE INDEX IF NOT EXISTS idx_folders_tenant ON document_folders(tenant_id)")
    op.execute("CREATE INDEX IF NOT EXISTS idx_docs_folder    ON documents(folder_id)")

    # ── llm_settings ─────────────────────────────────────────────────────────

    op.execute("""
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
            ocr_language          TEXT    NOT NULL DEFAULT 'eng',
            updated_at            TEXT    NOT NULL DEFAULT '',
            updated_by            TEXT    NOT NULL DEFAULT ''
        )
    """)
    op.execute("INSERT OR IGNORE INTO llm_settings (id) VALUES (1)")

    # ── user_sessions ─────────────────────────────────────────────────────────

    op.execute("""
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
        )
    """)
    op.execute("CREATE INDEX IF NOT EXISTS idx_sessions_user    ON user_sessions(username)")
    op.execute("CREATE INDEX IF NOT EXISTS idx_sessions_revoked ON user_sessions(is_revoked)")

    # ── used_invites ──────────────────────────────────────────────────────────

    op.execute("""
        CREATE TABLE IF NOT EXISTS used_invites (
            jti        TEXT PRIMARY KEY,
            used_at    TEXT NOT NULL,
            expires_at TEXT NOT NULL
        )
    """)

    # ── sso_states ────────────────────────────────────────────────────────────

    op.execute("""
        CREATE TABLE IF NOT EXISTS sso_states (
            state_token   TEXT PRIMARY KEY,
            nonce         TEXT NOT NULL,
            expires_at    REAL NOT NULL,
            code_verifier TEXT NOT NULL DEFAULT ''
        )
    """)

    # ── extraction_history ────────────────────────────────────────────────────

    op.execute("""
        CREATE TABLE IF NOT EXISTS extraction_history (
            extraction_id    TEXT PRIMARY KEY,
            document_id      TEXT REFERENCES documents(id),
            document_type    TEXT NOT NULL,
            field_name       TEXT NOT NULL,
            extracted_value  TEXT,
            ground_truth     TEXT,
            confidence_score REAL,
            extraction_method TEXT,
            timestamp        TEXT NOT NULL,
            is_correct       INTEGER,
            raw_text_snippet TEXT
        )
    """)
    op.execute("CREATE INDEX IF NOT EXISTS idx_extraction_doctype   ON extraction_history(document_type, field_name)")
    op.execute("CREATE INDEX IF NOT EXISTS idx_extraction_timestamp ON extraction_history(timestamp)")

    # ── accuracy_metrics ──────────────────────────────────────────────────────

    op.execute("""
        CREATE TABLE IF NOT EXISTS accuracy_metrics (
            metric_id          TEXT PRIMARY KEY,
            document_type      TEXT NOT NULL,
            field_name         TEXT NOT NULL,
            total_extractions  INTEGER DEFAULT 0,
            correct_extractions INTEGER DEFAULT 0,
            accuracy           REAL DEFAULT 0.0,
            avg_confidence     REAL DEFAULT 0.0,
            last_updated       TEXT NOT NULL,
            UNIQUE(document_type, field_name)
        )
    """)

    # ── training_data ─────────────────────────────────────────────────────────

    op.execute("""
        CREATE TABLE IF NOT EXISTS training_data (
            training_id   TEXT PRIMARY KEY,
            document_type TEXT NOT NULL,
            text_snippet  TEXT NOT NULL,
            field_name    TEXT NOT NULL,
            entity_start  INTEGER NOT NULL,
            entity_end    INTEGER NOT NULL,
            entity_label  TEXT NOT NULL,
            entity_value  TEXT NOT NULL,
            verified      INTEGER DEFAULT 1,
            created_at    TEXT NOT NULL
        )
    """)

    # ── training_sessions ─────────────────────────────────────────────────────

    op.execute("""
        CREATE TABLE IF NOT EXISTS training_sessions (
            session_id     TEXT PRIMARY KEY,
            name           TEXT NOT NULL,
            description    TEXT,
            status         TEXT NOT NULL DEFAULT 'labeling',
            document_count INTEGER DEFAULT 0,
            labeled_count  INTEGER DEFAULT 0,
            created_by     TEXT NOT NULL,
            created_at     TEXT NOT NULL,
            started_at     TEXT,
            completed_at   TEXT,
            error_message  TEXT,
            metrics        TEXT
        )
    """)

    # ── training_documents ────────────────────────────────────────────────────

    op.execute("""
        CREATE TABLE IF NOT EXISTS training_documents (
            tdoc_id       TEXT PRIMARY KEY,
            session_id    TEXT NOT NULL REFERENCES training_sessions(session_id),
            original_name TEXT NOT NULL,
            mime_type     TEXT NOT NULL,
            document_type TEXT,
            ocr_text      TEXT,
            page_count    INTEGER DEFAULT 1,
            form_elements TEXT,
            labels        TEXT,
            status        TEXT NOT NULL DEFAULT 'pending',
            uploaded_at   TEXT NOT NULL
        )
    """)
    op.execute("CREATE INDEX IF NOT EXISTS idx_training_docs_session ON training_documents(session_id)")


def downgrade() -> None:
    # Drop new tables in reverse-dependency order
    for tbl in [
        "training_documents",
        "training_sessions",
        "training_data",
        "accuracy_metrics",
        "extraction_history",
        "sso_states",
        "used_invites",
        "user_sessions",
        "llm_settings",
        "document_folders",
    ]:
        op.execute(f"DROP TABLE IF EXISTS {tbl}")

    # Remove added columns
    with op.batch_alter_table("rules") as batch_op:
        batch_op.drop_column("deleted_at")

    with op.batch_alter_table("documents") as batch_op:
        batch_op.drop_column("deleted_at")
        batch_op.drop_column("folder_id")
        batch_op.drop_column("extraction_model")

    with op.batch_alter_table("tenants") as batch_op:
        batch_op.drop_column("app_name")
        batch_op.drop_column("primary_color")
        batch_op.drop_column("logo_data")
