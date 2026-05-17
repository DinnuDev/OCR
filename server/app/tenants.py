"""
Multi-tenancy support.

Each tenant is an isolated organisational unit (carrier, broker, agency, etc.).
Data isolation is enforced at two levels:

  1. Application layer  — every DB query carries a ``tenant_id`` filter.
  2. Database layer     — PostgreSQL Row-Level Security (RLS) provides a
                          second defence-in-depth barrier (see ``init_rls()``).

Quick start
-----------
  On a fresh install a single "default" tenant is created automatically by
  ``init_tenants()``.  All data migrated from a single-tenant deployment is
  assigned to it via the DDL DEFAULT clause.

  To create additional tenants, call ``db_create_tenant()`` or use the
  admin API endpoint ``POST /api/admin/tenants``.

  Each user row carries a ``tenant_id`` column; their JWT access token
  contains that value so every request is automatically scoped.
"""

from __future__ import annotations

import uuid
from typing import Optional

from fastapi import HTTPException, Request

DEFAULT_TENANT_ID: str = "default"


# ── Helper ────────────────────────────────────────────────────────────────────

def _row_to_tenant(row) -> dict:
    return {
        "id":            row["id"],
        "name":          row["name"],
        "slug":          row["slug"],
        "plan":          row["plan"],
        "is_active":     bool(row["is_active"]),
        "created_at":    row["created_at"],
        "logo_data":     row["logo_data"]     if "logo_data"     in row.keys() else "",
        "primary_color": row["primary_color"] if "primary_color" in row.keys() else "",
        "app_name":      row["app_name"]      if "app_name"      in row.keys() else "",
    }


# ── Tenant CRUD ───────────────────────────────────────────────────────────────

def db_create_tenant(name: str, slug: str, plan: str = "free") -> str:
    """Insert a new tenant row and return its id."""
    from .database import get_db, _now
    tenant_id = str(uuid.uuid4())
    with get_db() as conn:
        conn.execute(
            "INSERT INTO tenants (id, name, slug, plan, is_active, created_at) "
            "VALUES (?,?,?,?,1,?)",
            [tenant_id, name, slug, plan, _now()],
        )
    return tenant_id


def db_get_tenant(tenant_id: str) -> Optional[dict]:
    from .database import get_db
    with get_db() as conn:
        row = conn.execute(
            "SELECT * FROM tenants WHERE id=?", [tenant_id]
        ).fetchone()
    return _row_to_tenant(row) if row else None


def db_get_tenant_by_slug(slug: str) -> Optional[dict]:
    from .database import get_db
    with get_db() as conn:
        row = conn.execute(
            "SELECT * FROM tenants WHERE slug=?", [slug]
        ).fetchone()
    return _row_to_tenant(row) if row else None


def db_list_tenants() -> list:
    from .database import get_db
    with get_db() as conn:
        rows = conn.execute(
            "SELECT * FROM tenants ORDER BY created_at ASC"
        ).fetchall()
    return [_row_to_tenant(r) for r in rows]


def db_update_tenant(tenant_id: str, **fields) -> bool:
    from .database import get_db
    _allowed = {"name", "slug", "plan", "is_active"}
    updates = {k: v for k, v in fields.items() if k in _allowed}
    if not updates:
        return False
    set_clause = ", ".join(f"{k}=?" for k in updates)
    params = list(updates.values()) + [tenant_id]
    with get_db() as conn:
        cur = conn.execute(f"UPDATE tenants SET {set_clause} WHERE id=?", params)
    return cur.rowcount > 0


def db_get_tenant_branding(tenant_id: str) -> dict:
    """Return branding fields for a tenant."""
    from .database import get_db
    with get_db() as conn:
        row = conn.execute(
            "SELECT logo_data, primary_color, app_name FROM tenants WHERE id=?",
            [tenant_id],
        ).fetchone()
    if not row:
        return {"logo_data": "", "primary_color": "", "app_name": ""}
    return {
        "logo_data":     row[0] or "",
        "primary_color": row[1] or "",
        "app_name":      row[2] or "",
    }


def db_set_tenant_branding(
    tenant_id: str,
    logo_data: str = "",
    primary_color: str = "",
    app_name: str = "",
) -> bool:
    """Update branding fields for a tenant. Returns True if row was found."""
    from .database import get_db
    with get_db() as conn:
        cur = conn.execute(
            "UPDATE tenants SET logo_data=?, primary_color=?, app_name=? WHERE id=?",
            [logo_data, primary_color, app_name, tenant_id],
        )
    return cur.rowcount > 0


def init_tenants() -> None:
    """Ensure the default tenant exists.  Called from ``startup_event()``."""
    from .database import get_db, _now
    with get_db() as conn:
        exists = conn.execute(
            "SELECT 1 FROM tenants WHERE id=?", [DEFAULT_TENANT_ID]
        ).fetchone()
        if not exists:
            conn.execute(
                "INSERT OR IGNORE INTO tenants "
                "(id, name, slug, plan, is_active, created_at) "
                "VALUES (?,?,?,?,1,?)",
                [DEFAULT_TENANT_ID, "Default", "default", "enterprise", _now()],
            )
    print("[OK] Default tenant ensured")


# ── FastAPI dependency ────────────────────────────────────────────────────────

def require_tenant_id(request: Request) -> str:
    """FastAPI dependency — extracts ``tenant_id`` from the Bearer JWT.

    Returns the tenant_id string (falls back to ``DEFAULT_TENANT_ID`` for
    tokens issued before multi-tenancy was added so old sessions keep working).
    Raises HTTP 401 if the token is missing, malformed, or not an access token.
    """
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Authentication required.")
    raw_token = auth[len("Bearer "):].strip()
    try:
        from .auth import verify_token
        payload = verify_token(raw_token)
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid or expired token.")
    if payload.get("type") != "access":
        raise HTTPException(status_code=401, detail="Invalid token type.")
    # Backward-compatible: tokens without tenant_id fall back to default.
    return payload.get("tenant_id", DEFAULT_TENANT_ID)
