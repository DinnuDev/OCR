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
    db_upsert_schema,
    get_db,
)

router = APIRouter(prefix="/admin", tags=["Admin"])

# ── Route catalogue ──────────────────────────────────────────────────────────

ALL_ROUTES: List[Dict[str, Any]] = [
    {"key": "dashboard",  "path": "/",           "label": "Dashboard",       "icon": "DashboardOutlined"},
    {"key": "upload",     "path": "/upload",      "label": "Upload",          "icon": "UploadOutlined"},
    {"key": "documents",  "path": "/documents",   "label": "Documents",       "icon": "FileTextOutlined"},
    {"key": "schemas",    "path": "/schemas",     "label": "Schema Builder",  "icon": "ApartmentOutlined"},
    {"key": "rules",      "path": "/rules",       "label": "Rule Engine",     "icon": "ThunderboltOutlined"},
    {"key": "workflows",  "path": "/workflows",   "label": "Workflows",       "icon": "DeploymentUnitOutlined"},
    {"key": "training",   "path": "/training",    "label": "Training Studio", "icon": "ExperimentOutlined"},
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
    caller = _get_calling_user(request) if request is not None else {}
    caller_roles = caller.get("roles", ["user"])

    # Admin viewing in admin mode → full routes
    if role == "admin" and "admin" in caller_roles:
        return ALL_ROUTES + ADMIN_ROUTES

    # Check permissions - handle wildcard "*" for all access
    user_perms = set(caller.get("permissions") or [])
    
    # If user has wildcard permission, grant access to all routes
    if "*" in user_perms:
        return ALL_ROUTES
    
    # If no specific permissions, default to dashboard only
    if not user_perms:
        user_perms = {"dashboard"}
        
    return [r for r in ALL_ROUTES if r["key"] in user_perms]


@router.get("/users")
def list_users(request: Request):
    """Return all users with RBAC fields. Admin only."""
    caller = _require_admin(request)
    tenant_id = caller.get("tenant_id", "default")
    return db_list_users_rbac(tenant_id)


@router.post("/users", status_code=201)
def create_user(req: UserCreateRequest, request: Request):
    """Create a new user. Admin only."""
    caller = _require_admin(request)
    tenant_id = caller.get("tenant_id", "default")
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
        tenant_id=tenant_id,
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


@router.post("/sync-from-files")
def sync_from_json_files(request: Request):
    """
    Sync schemas and rules from JSON files to database.
    
    This is useful when you pull updated JSON files from git and want to
    reload them into the database without deleting the entire database.
    Admin only.
    """
    import json
    import uuid
    from datetime import datetime, timezone

    _require_admin(request)
    
    from ..config import DATA_DIR
    caller = _get_calling_user(request)
    tenant_id = caller.get("tenant_id", "default")
    
    stats = {
        "schemas_synced": 0,
        "rules_synced": 0,
        "workflows_synced": 0,
        "errors": []
    }
    
    def _now():
        return datetime.now(timezone.utc).isoformat()
    
    # Sync schemas from guidelines_schemas.json
    schemas_file = DATA_DIR / "guidelines_schemas.json"
    if schemas_file.exists():
        try:
            schemas_data = json.loads(schemas_file.read_text(encoding="utf-8"))
            for doc_type, schema in schemas_data.items():
                schema_json = json.dumps(schema, ensure_ascii=False)
                db_upsert_schema(doc_type, schema_json, tenant_id)
                stats["schemas_synced"] += 1
        except Exception as e:
            stats["errors"].append(f"Schema sync failed: {str(e)}")
    
    # Sync rules from guidelines_rules.json
    rules_file = DATA_DIR / "guidelines_rules.json"
    if rules_file.exists():
        try:
            rules_data = json.loads(rules_file.read_text(encoding="utf-8"))
            
            # Delete existing rules and insert fresh ones
            with get_db() as conn:
                for doc_type, rules_list in rules_data.items():
                    # Clear old rules for this doc type
                    conn.execute("DELETE FROM rules WHERE document_type = ? AND tenant_id = ?", [doc_type, tenant_id])
                    
                    # Insert new rules
                    for rule in rules_list:
                        rule_id = str(uuid.uuid4())
                        conn.execute(
                            """INSERT INTO rules 
                               (id, name, document_type, priority, conditions, actions, 
                                is_active, version, created_at, updated_at, tenant_id)
                               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                            [
                                rule_id,
                                rule.get("name", "Imported Rule"),
                                doc_type,
                                rule.get("priority", 100),
                                json.dumps(rule.get("conditions", {}), ensure_ascii=False),
                                json.dumps(rule.get("actions", {}), ensure_ascii=False),
                                1,  # is_active
                                0,  # version
                                _now(),
                                _now(),
                                tenant_id,
                            ]
                        )
                        stats["rules_synced"] += 1
        except Exception as e:
            stats["errors"].append(f"Rules sync failed: {str(e)}")
    
    # Sync workflows from workflows.json
    workflows_file = DATA_DIR / "workflows.json"
    if workflows_file.exists():
        try:
            workflows_data = json.loads(workflows_file.read_text(encoding="utf-8"))
            
            with get_db() as conn:
                # Get existing workflow IDs mapped by name
                existing = {}
                for row in conn.execute("SELECT id, name FROM workflows WHERE tenant_id = ?", [tenant_id]).fetchall():
                    existing[row["name"]] = row["id"]
                
                for wf_key, wf_def in workflows_data.items():
                    wf_name = wf_def.get("name", wf_key)
                    wf_doc_type = wf_def.get("document_type", "")
                    wf_definition = json.dumps(wf_def.get("definition", {}), ensure_ascii=False)
                    
                    if wf_name in existing:
                        # Update existing workflow
                        conn.execute(
                            """UPDATE workflows 
                               SET definition = ?, document_type = ?, updated_at = ?
                               WHERE id = ? AND tenant_id = ?""",
                            [wf_definition, wf_doc_type, _now(), existing[wf_name], tenant_id]
                        )
                    else:
                        # Insert new workflow
                        wf_id = str(uuid.uuid4())
                        conn.execute(
                            """INSERT INTO workflows 
                               (id, name, document_type, definition, is_active, version, created_at, updated_at, tenant_id)
                               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                            [
                                wf_id,
                                wf_name,
                                wf_doc_type,
                                wf_definition,
                                1,  # is_active
                                1,  # version
                                _now(),
                                _now(),
                                tenant_id,
                            ]
                        )
                    stats["workflows_synced"] += 1
        except Exception as e:
            stats["errors"].append(f"Workflows sync failed: {str(e)}")
    
    # Reload processor cache
    try:
        from ..postprocessing import OCRProcessor
        # Force reload of schemas
        processor = OCRProcessor()
        processor.reload_schemas()
    except Exception as e:
        stats["errors"].append(f"Processor reload failed: {str(e)}")
    
    return {
        "success": len(stats["errors"]) == 0,
        "stats": stats,
        "message": "Synced data from JSON files to database"
    }


# -- User invitation -----------------------------------------------------------

class InviteRequest(BaseModel):
    email: str
    roles: List[str] = ["user"]
    permissions: List[str] = []


@router.post("/invite")
async def create_invite(req: InviteRequest, request: Request):
    """Generate a one-time invite link.  Admin only."""
    _require_admin(request)
    import time, uuid
    tenant_id = pyjwt.decode(
        request.headers.get("Authorization", "").removeprefix("Bearer ").strip(),
        get_jwt_secret(), algorithms=["HS256"]
    ).get("tenant_id", "default")
    ttl_seconds = 72 * 3600  # 72-hour invite window
    payload = {
        "type":        "invite",
        "email":       req.email,
        "roles":       req.roles,
        "permissions": req.permissions,
        "tenant_id":   tenant_id,
        "jti":         str(uuid.uuid4()),
        "iat":         int(time.time()),
        "exp":         int(time.time()) + ttl_seconds,
    }
    invite_token = pyjwt.encode(payload, get_jwt_secret(), algorithm="HS256")
    invite_link  = f"/register?invite={invite_token}"
    return {"invite_token": invite_token, "invite_link": invite_link}


# -- Tenant branding -----------------------------------------------------------

class BrandingRequest(BaseModel):
    logo_data:     str = ""
    primary_color: str = ""
    app_name:      str = ""


@router.get("/branding")
async def get_branding(request: Request):
    """Return current tenant branding settings."""
    caller = _get_calling_user(request)
    tenant_id = caller.get("tenant_id", "default") or "default"
    from ..tenants import db_get_tenant_branding
    return db_get_tenant_branding(tenant_id)


@router.put("/branding")
async def update_branding(req: BrandingRequest, request: Request):
    """Update tenant branding (logo, primary colour, app name).  Admin only."""
    _require_admin(request)
    caller = _get_calling_user(request)
    tenant_id = caller.get("tenant_id", "default") or "default"
    if req.logo_data and len(req.logo_data) > 1_200_000:
        raise HTTPException(status_code=400, detail="Logo image too large (max ~900 KB).")
    from ..tenants import db_set_tenant_branding
    db_set_tenant_branding(
        tenant_id=tenant_id,
        logo_data=req.logo_data,
        primary_color=req.primary_color,
        app_name=req.app_name,
    )
    return {"ok": True}


# -- All-tenant sessions (admin view) -----------------------------------------

@router.get("/sessions")
async def list_all_sessions(request: Request):
    """Return all active sessions for the tenant.  Admin only."""
    _require_admin(request)
    caller = _get_calling_user(request)
    tenant_id = caller.get("tenant_id", "default") or "default"
    from ..database import db_list_all_sessions
    return db_list_all_sessions(tenant_id)


@router.delete("/sessions/{jti}")
async def admin_revoke_session(jti: str, request: Request):
    """Revoke any session by JTI.  Admin only."""
    _require_admin(request)
    from ..database import db_revoke_session
    revoked = db_revoke_session(jti)
    if not revoked:
        raise HTTPException(status_code=404, detail="Session not found.")
    return {"ok": True}
