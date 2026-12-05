"""Alembic environment — supports SQLite (dev) and PostgreSQL (production).

The DATABASE_URL environment variable controls which database is used.
If absent, falls back to the SQLite path in alembic.ini.
"""
import os
from logging.config import fileConfig
from pathlib import Path

from sqlalchemy import engine_from_config, pool
from alembic import context

config = context.config

# Override sqlalchemy.url from DATABASE_URL env var when present.
_db_url = os.environ.get("DATABASE_URL", "").strip()
if _db_url:
    # Pin the psycopg2 driver (the one in requirements.txt). SQLAlchemy 2.1+
    # maps bare postgresql:// to psycopg v3, and it rejects postgres:// (the
    # scheme some hosts such as Render/Heroku hand out) outright.
    for _prefix in ("postgresql://", "postgres://"):
        if _db_url.startswith(_prefix):
            _db_url = "postgresql+psycopg2://" + _db_url[len(_prefix):]
            break
    # ConfigParser treats % as interpolation; escape it for URL-encoded passwords.
    config.set_main_option("sqlalchemy.url", _db_url.replace("%", "%%"))

if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = None  # We use raw DDL migrations, not ORM metadata.


def run_migrations_offline() -> None:
    """Run migrations without a live DB connection (generates SQL script)."""
    url = config.get_main_option("sqlalchemy.url")
    context.configure(
        url=url,
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
        render_as_batch=True,  # Required for SQLite column operations.
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    """Run migrations against a live database connection."""
    connectable = engine_from_config(
        config.get_section(config.config_ini_section, {}),
        prefix="sqlalchemy.",
        poolclass=pool.NullPool,
    )
    with connectable.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            render_as_batch=True,  # Required for SQLite column operations.
        )
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()
