import pytest
from fastapi import HTTPException, Request

from app.tenants import (
    DEFAULT_TENANT_ID,
    _row_to_tenant,
    db_create_tenant,
    db_get_tenant,
    db_get_tenant_by_slug,
    db_list_tenants,
    db_update_tenant,
    init_tenants,
    require_tenant_id,
)


def _make_request(headers=None):
    raw_headers = []
    for key, value in (headers or {}).items():
        raw_headers.append((key.lower().encode(), value.encode()))
    return Request({"type": "http", "headers": raw_headers})


def test_row_to_tenant_maps_fields_and_casts_is_active():
    row = {
        "id": "t-1",
        "name": "Tenant 1",
        "slug": "tenant-1",
        "plan": "pro",
        "is_active": 0,
        "created_at": "2026-01-01T00:00:00Z",
    }
    tenant = _row_to_tenant(row)
    assert tenant["id"] == "t-1"
    assert tenant["name"] == "Tenant 1"
    assert tenant["slug"] == "tenant-1"
    assert tenant["plan"] == "pro"
    assert tenant["is_active"] is False
    assert tenant["created_at"] == "2026-01-01T00:00:00Z"


def test_tenant_crud_flow(mock_db):
    from app.database import init_db

    init_db()
    tenant_id = db_create_tenant(name="Acme", slug="acme", plan="enterprise")
    by_id = db_get_tenant(tenant_id)
    assert by_id is not None
    assert by_id["name"] == "Acme"
    assert by_id["slug"] == "acme"
    assert by_id["plan"] == "enterprise"
    assert by_id["is_active"] is True

    by_slug = db_get_tenant_by_slug("acme")
    assert by_slug is not None
    assert by_slug["id"] == tenant_id

    tenants = db_list_tenants()
    assert any(t["id"] == tenant_id for t in tenants)

    assert db_update_tenant(tenant_id, name="Acme Updated", is_active=0) is True
    updated = db_get_tenant(tenant_id)
    assert updated["name"] == "Acme Updated"
    assert updated["is_active"] is False


def test_db_update_tenant_returns_false_for_invalid_or_missing_targets(mock_db):
    from app.database import init_db

    init_db()
    tenant_id = db_create_tenant(name="Acme", slug="acme-2")
    assert db_update_tenant(tenant_id, unsupported_field="x") is False
    assert db_update_tenant("missing-tenant-id", name="x") is False


def test_init_tenants_creates_default_once(mock_db):
    from app.database import get_db, init_db

    init_db()
    with get_db() as conn:
        conn.execute("DELETE FROM tenants WHERE id=?", [DEFAULT_TENANT_ID])

    init_tenants()
    init_tenants()

    with get_db() as conn:
        count = conn.execute(
            "SELECT COUNT(*) AS c FROM tenants WHERE id=?", [DEFAULT_TENANT_ID]
        ).fetchone()["c"]
    assert count == 1


def test_require_tenant_id_rejects_missing_header():
    with pytest.raises(HTTPException) as exc:
        require_tenant_id(_make_request())
    assert exc.value.status_code == 401
    assert exc.value.detail == "Authentication required."


def test_require_tenant_id_rejects_invalid_token(monkeypatch):
    def _raise(_token):
        raise ValueError("bad token")

    monkeypatch.setattr("app.auth.verify_token", _raise)
    with pytest.raises(HTTPException) as exc:
        require_tenant_id(_make_request({"Authorization": "Bearer token"}))
    assert exc.value.status_code == 401
    assert exc.value.detail == "Invalid or expired token."


def test_require_tenant_id_rejects_non_access_tokens(monkeypatch):
    monkeypatch.setattr("app.auth.verify_token", lambda _token: {"type": "temp"})
    with pytest.raises(HTTPException) as exc:
        require_tenant_id(_make_request({"Authorization": "Bearer token"}))
    assert exc.value.status_code == 401
    assert exc.value.detail == "Invalid token type."


def test_require_tenant_id_returns_default_when_tenant_missing(monkeypatch):
    monkeypatch.setattr("app.auth.verify_token", lambda _token: {"type": "access", "sub": "alice"})
    tenant_id = require_tenant_id(_make_request({"Authorization": "Bearer token"}))
    assert tenant_id == DEFAULT_TENANT_ID


def test_require_tenant_id_returns_tenant_from_access_token(monkeypatch):
    monkeypatch.setattr(
        "app.auth.verify_token",
        lambda _token: {"type": "access", "sub": "alice", "tenant_id": "tenant-123"},
    )
    tenant_id = require_tenant_id(_make_request({"Authorization": "Bearer token"}))
    assert tenant_id == "tenant-123"
