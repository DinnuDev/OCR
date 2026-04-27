"""
Admin routes — user management (CRUD) and RBAC permission management.

Endpoints that mutate users require the "admin" role.
GET /admin/routes is accessible to any authenticated user (returns their
allowed routes based on the requested role + their own permissions).
"""
from typing import Any, Dict, List, Optional

import jwt as pyjwt
from fastapi import APIRouter, HTTPException, Query, Request
from pydantic import BaseModel

from ..auth import get_jwt_secret, hash_password
from ..database import (
    db_create_user_rbac,
    db_delete_user,
    db_get_user_rbac,
    db_list_users_rbac,
    db_update_user_rbac,
    db_get_all_system_settings,
    db_get_system_setting,
    db_set_system_setting,
)

router = APIRouter(prefix="/admin", tags=["Admin"])

# ── Route catalogue ──────────────────────────────────────────────────────────

ALL_ROUTES: List[Dict[str, Any]] = [
    {"key": "dashboard",  "path": "/",           "label": "Dashboard",      "icon": "DashboardOutlined"},
    {"key": "upload",     "path": "/upload",      "label": "Upload",         "icon": "UploadOutlined"},
    {"key": "documents",  "path": "/documents",   "label": "Documents",      "icon": "FileTextOutlined"},
    {"key": "schemas",    "path": "/schemas",     "label": "Schema Builder", "icon": "ApartmentOutlined"},
    {"key": "rules",      "path": "/rules",       "label": "Rule Engine",    "icon": "ThunderboltOutlined"},
    {"key": "workflows",  "path": "/workflows",   "label": "Workflows",      "icon": "DeploymentUnitOutlined"},
]

ADMIN_ROUTES: List[Dict[str, Any]] = [
    {"key": "admin", "path": "/admin", "label": "Admin Panel", "icon": "SettingOutlined"},
]

# ── Auth helpers ─────────────────────────────────────────────────────────────

def _get_calling_user(request: Request) -> dict:
    """Decode the bearer token and return the user's RBAC dict."""
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing bearer token.")
    raw = auth[len("Bearer "):].strip()
    try:
        payload = pyjwt.decode(raw, get_jwt_secret(), algorithms=["HS256"])
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid or expired token.")
    if payload.get("type") != "access":
        raise HTTPException(status_code=401, detail="Expected access token.")
    user = db_get_user_rbac(payload["sub"])
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    if not user.get("is_active", True):
        raise HTTPException(status_code=403, detail="Account is deactivated.")
    return user


def _require_admin(request: Request) -> dict:
    """Like _get_calling_user but additionally enforces admin role."""
    user = _get_calling_user(request)
    if "admin" not in user.get("roles", []):
        raise HTTPException(status_code=403, detail="Admin access required.")
    return user


# ── Pydantic models ───────────────────────────────────────────────────────────

class UserCreateRequest(BaseModel):
    username: str
    password: str
    first_name: str = ""
    last_name: str = ""
    email: str = ""
    phone: str = ""
    display_name: str = ""
    avatar_data: str = ""
    roles: List[str] = ["user"]
    permissions: List[str] = []
    is_active: bool = True
    mfa_enabled: bool = True


class UserUpdateRequest(BaseModel):
    password: Optional[str] = None
    first_name: Optional[str] = None
    last_name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    display_name: Optional[str] = None
    avatar_data: Optional[str] = None
    roles: Optional[List[str]] = None
    permissions: Optional[List[str]] = None
    is_active: Optional[bool] = None
    mfa_enabled: Optional[bool] = None


# ── Endpoints ────────────────────────────────────────────────────────────────

@router.get("/routes")
def get_allowed_routes(role: str = Query("user"), request: Request = None):
    """
    Return the list of routes available for the given role.
    - If role=admin and caller is admin → ALL_ROUTES + ADMIN_ROUTES.
    - Otherwise (role=user, or non-admin caller) → routes filtered by caller's permissions.
    """
    caller = _get_calling_user(request)
    caller_roles = caller.get("roles", ["user"])

    # Admin viewing in admin mode → full routes
    if role == "admin" and "admin" in caller_roles:
        return ALL_ROUTES + ADMIN_ROUTES

    # Admin simulating user mode, or a regular user → filter by saved permissions
    user_perms = set(caller.get("permissions") or [])
    if not user_perms:
        user_perms = {"dashboard"}  # always at least dashboard
    return [r for r in ALL_ROUTES if r["key"] in user_perms]


@router.get("/users")
def list_users(request: Request):
    """Return all users with RBAC fields. Admin only."""
    _require_admin(request)
    return db_list_users_rbac()


@router.post("/users", status_code=201)
def create_user(req: UserCreateRequest, request: Request):
    """Create a new user. Admin only."""
    _require_admin(request)
    if len(req.username.strip()) < 3:
        raise HTTPException(status_code=400, detail="Username must be at least 3 characters.")
    if len(req.password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters.")
    if db_get_user_rbac(req.username):
        raise HTTPException(status_code=409, detail="Username already exists.")
    valid_routes = {r["key"] for r in ALL_ROUTES}
    bad = [p for p in req.permissions if p not in valid_routes]
    if bad:
        raise HTTPException(status_code=400, detail=f"Unknown route keys: {bad}")
    db_create_user_rbac(
        username=req.username,
        password_hash=hash_password(req.password),
        roles=req.roles,
        permissions=req.permissions,
        is_active=req.is_active,
        mfa_enabled=req.mfa_enabled,
        first_name=req.first_name,
        last_name=req.last_name,
        email=req.email,
        phone=req.phone,
        display_name=req.display_name,
        avatar_data=req.avatar_data,
    )
    return db_get_user_rbac(req.username)


@router.put("/users/{username}")
def update_user(username: str, req: UserUpdateRequest, request: Request):
    """Update roles, permissions, password, or active status. Admin only."""
    admin = _require_admin(request)
    if not db_get_user_rbac(username):
        raise HTTPException(status_code=404, detail="User not found.")
    if username == admin["username"] and req.is_active is False:
        raise HTTPException(status_code=400, detail="Cannot deactivate your own account.")

    updates: dict = {}
    if req.password is not None:
        if len(req.password) < 8:
            raise HTTPException(status_code=400, detail="Password must be at least 8 characters.")
        updates["password_hash"] = hash_password(req.password)
    if req.roles is not None:
        updates["roles"] = req.roles
    if req.permissions is not None:
        updates["permissions"] = req.permissions
    if req.is_active is not None:
        updates["is_active"] = 1 if req.is_active else 0
    for field in ("first_name", "last_name", "email", "phone", "display_name", "avatar_data"):
        v = getattr(req, field, None)
        if v is not None:
            updates[field] = v
    if req.mfa_enabled is not None:
        updates["mfa_enabled"] = 1 if req.mfa_enabled else 0

    if updates:
        db_update_user_rbac(username, **updates)
    return db_get_user_rbac(username)


@router.delete("/users/{username}")
def delete_user(username: str, request: Request):
    """Delete a user. Admin cannot delete themselves."""
    admin = _require_admin(request)
    if username == admin["username"]:
        raise HTTPException(status_code=400, detail="Cannot delete your own account.")
    if not db_delete_user(username):
        raise HTTPException(status_code=404, detail="User not found.")
    return {"deleted": True}


# ── System Settings ───────────────────────────────────────────────────────────

class SystemSettingsRequest(BaseModel):
    pass  # reserved for future system-wide settings


@router.get("/settings")
def get_system_settings(request: Request):
    """Return all system settings. Admin only."""
    _require_admin(request)
    return db_get_all_system_settings()


@router.put("/settings")
def update_system_settings(req: SystemSettingsRequest, request: Request):
    """Update system settings. Admin only."""
    _require_admin(request)
    return db_get_all_system_settings()
