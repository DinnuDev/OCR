"""
Immutable audit log — SOC 2 / HIPAA / GLBA compliance.

Every mutating HTTP request (POST, PUT, PATCH, DELETE) is automatically
recorded by AuditLogMiddleware.  Sensitive reads (document download, OCR
text view) should call db_insert_audit_log() directly from the route handler.

Design rules
────────────
• The audit_log table is APPEND-ONLY.  In production the application DB
  user should NOT hold UPDATE or DELETE rights on this table.
• Audit failures are silently swallowed so a transient DB error never
  breaks an HTTP response.
• X-Forwarded-For is honoured for deployments behind an Nginx / load-
  balancer proxy; only the first (client) IP is stored.
"""
from __future__ import annotations

import json
import uuid
from datetime import datetime, timezone
from typing import Optional

from fastapi import Request
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import Response

from .database import get_db

# ── DDL ───────────────────────────────────────────────────────────────────────

_AUDIT_DDL = """
CREATE TABLE IF NOT EXISTS audit_log (
    id           TEXT PRIMARY KEY,
    timestamp    TEXT NOT NULL,
    user_id      TEXT NOT NULL DEFAULT '',
    username     TEXT NOT NULL DEFAULT '',
    action       TEXT NOT NULL,
    resource     TEXT NOT NULL,
    method       TEXT NOT NULL DEFAULT '',
    ip_address   TEXT,
    request_id   TEXT,
    status_code  INTEGER,
    old_value    TEXT,
    new_value    TEXT
);
CREATE INDEX IF NOT EXISTS idx_audit_user      ON audit_log(username);
CREATE INDEX IF NOT EXISTS idx_audit_timestamp ON audit_log(timestamp);
CREATE INDEX IF NOT EXISTS idx_audit_resource  ON audit_log(resource);
CREATE INDEX IF NOT EXISTS idx_audit_action    ON audit_log(action);
"""


def init_audit_log() -> None:
    """Create the audit_log table and indexes.  Safe to call on every startup."""
    with get_db() as conn:
        conn.executescript(_AUDIT_DDL)
    print("[OK] Audit log table initialized")


# ── Write ─────────────────────────────────────────────────────────────────────

def db_insert_audit_log(
    action: str,
    resource: str,
    username: str = "",
    user_id: str = "",
    ip_address: Optional[str] = None,
    request_id: Optional[str] = None,
    method: str = "",
    status_code: Optional[int] = None,
    old_value: Optional[dict] = None,
    new_value: Optional[dict] = None,
) -> None:
    """Append one immutable audit record.  Never updates or deletes existing rows."""
    with get_db() as conn:
        conn.execute(
            """INSERT INTO audit_log
               (id, timestamp, user_id, username, action, resource, method,
                ip_address, request_id, status_code, old_value, new_value)
               VALUES (?,?,?,?,?,?,?,?,?,?,?,?)""",
            [
                str(uuid.uuid4()),
                datetime.now(timezone.utc).isoformat(),
                user_id,
                username,
                action,
                resource,
                method,
                ip_address,
                request_id,
                status_code,
                json.dumps(old_value) if old_value is not None else None,
                json.dumps(new_value) if new_value is not None else None,
            ],
        )


# ── Read (admin use) ──────────────────────────────────────────────────────────

def db_query_audit_log(
    username: Optional[str] = None,
    action: Optional[str] = None,
    limit: int = 200,
) -> list:
    """Return recent audit records, optionally filtered by username or action."""
    query = "SELECT * FROM audit_log"
    params: list = []
    conditions: list = []
    if username:
        conditions.append("username=?")
        params.append(username)
    if action:
        conditions.append("action=?")
        params.append(action)
    if conditions:
        query += " WHERE " + " AND ".join(conditions)
    query += " ORDER BY timestamp DESC LIMIT ?"
    params.append(limit)
    with get_db() as conn:
        rows = conn.execute(query, params).fetchall()
    return [dict(r) for r in rows]


# ── Middleware ────────────────────────────────────────────────────────────────

_MUTATING_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})
_SKIP_PREFIXES = ("/health", "/metrics", "/docs", "/openapi", "/redoc")
_METHOD_TO_ACTION = {
    "POST": "CREATE",
    "PUT": "UPDATE",
    "PATCH": "PATCH",
    "DELETE": "DELETE",
}


class AuditLogMiddleware(BaseHTTPMiddleware):
    """Automatically audit every mutating API request.

    Records: timestamp, authenticated user, HTTP method, path, client IP,
    HTTP status code, and optional X-Request-ID for distributed tracing.

    Failures are silently swallowed so a logging error never breaks a request.
    """

    async def dispatch(self, request: Request, call_next) -> Response:
        response = await call_next(request)

        method = request.method.upper()
        if method not in _MUTATING_METHODS:
            return response

        path = request.url.path
        if any(path.startswith(p) for p in _SKIP_PREFIXES):
            return response

        # Extract authenticated user identity from JWT (best-effort)
        username = ""
        user_id = ""
        try:
            auth = request.headers.get("Authorization", "")
            if auth.startswith("Bearer "):
                from .auth import verify_token
                payload = verify_token(auth[len("Bearer "):].strip())
                username = payload.get("sub", "")
                user_id = username
        except Exception:
            pass  # unauthenticated or expired token — still log the attempt

        # Resolve client IP; honour X-Forwarded-For from a trusted proxy
        ip: Optional[str] = None
        forwarded_for = request.headers.get("X-Forwarded-For")
        if forwarded_for:
            ip = forwarded_for.split(",")[0].strip()
        elif request.client:
            ip = request.client.host

        try:
            db_insert_audit_log(
                action=_METHOD_TO_ACTION[method],
                resource=path,
                username=username,
                user_id=user_id,
                ip_address=ip,
                request_id=request.headers.get("X-Request-ID"),
                method=method,
                status_code=response.status_code,
            )
        except Exception as exc:
            # Audit log failure must NEVER affect the HTTP response
            print(f"[WARN] Audit log insert failed: {exc}")

        return response
