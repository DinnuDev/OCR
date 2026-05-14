"""
Authentication routes — first-run setup, login, TOTP MFA.

All routes are public (no require_auth dependency) because auth happens here.
Callers must supply appropriate tokens where documented.
"""

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel

from ..auth import (
    create_access_token,
    create_temp_token,
    first_run_needed,
    generate_totp_secret,
    get_totp_uri,
    get_user,
    hash_password,
    load_users,
    save_users,
    verify_password,
    verify_token,
    verify_totp,
)
from ..database import (
    db_get_user_preferences,
    db_set_user_preferences,
    db_insert_notification,
    db_list_notifications,
    db_mark_notifications_read,
    db_delete_notifications,
    db_get_user_rbac,
    db_update_user_rbac,
)

router = APIRouter(prefix="/auth", tags=["Auth"])

class SetupRequest(BaseModel):
    username: str
    password: str

class LoginRequest(BaseModel):
    username: str
    password: str

class MfaConfirmRequest(BaseModel):
    code: str
    temp_token: str

class MfaValidateRequest(BaseModel):
    code: str
    temp_token: str

class PreferencesRequest(BaseModel):
    model_config = {"extra": "allow"}

    theme: str | None = None
    sidebar_collapsed: bool | None = None
    dashboard_widgets: dict | None = None

def _bearer_token(request: Request, expected_type: str) -> dict:
    """Extract and validate a Bearer token of the given type from the request."""
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Missing bearer token.")
    raw = auth[len("Bearer "):].strip()
    try:
        payload = verify_token(raw)
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid or expired token.")
    if payload.get("type") != expected_type:
        raise HTTPException(status_code=401, detail=f"Expected {expected_type} token.")
    return payload

@router.get("/status")
async def auth_status():
    """Return whether the initial admin account exists."""
    return {"configured": not first_run_needed()}

@router.post("/setup")
async def initial_setup(req: SetupRequest):
    """Create the first admin account.  Only allowed when no users exist."""
    if not first_run_needed():
        raise HTTPException(status_code=403, detail="Setup already completed.")
    if len(req.username.strip()) < 3:
        raise HTTPException(status_code=400, detail="Username must be at least 3 characters.")
    if len(req.password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters.")

    username = req.username.strip()
    users = load_users()
    users[username] = {
        "username": username,
        "password_hash": hash_password(req.password),
        "totp_secret": None,
        "mfa_confirmed": False,
    }
    save_users(users)
    # First user is always admin
    db_update_user_rbac(username, roles=["admin", "user"])
    return {"temp_token": create_temp_token(username), "step": "mfa_setup"}

@router.post("/login")
async def login(req: LoginRequest):
    """Authenticate with username + password.  Returns a short-lived temp token."""
    user = get_user(req.username)
    if not user or not verify_password(req.password, user["password_hash"]):
        
        raise HTTPException(status_code=401, detail="Invalid username or password.")

    # Look up tenant_id from RBAC record (backward-compat: defaults to "default")
    rbac = db_get_user_rbac(req.username) or {}
    tenant_id: str = rbac.get("tenant_id", "default") or "default"

    # Per-user MFA flag (defaults to True for safety)
    if not user.get("mfa_enabled", True):
        return {
            "access_token": create_access_token(req.username, tenant_id),
            "token_type": "bearer",
            "step": "done",
        }

    step = "mfa_verify" if user.get("mfa_confirmed") else "mfa_setup"
    return {"temp_token": create_temp_token(req.username, tenant_id), "step": step}

@router.get("/mfa/setup")
async def mfa_setup_info(request: Request):
    """Generate (or return the existing) TOTP secret and QR URI.

    Requires a temp token (issued after password verification).
    """
    payload = _bearer_token(request, "temp")
    username = payload["sub"]

    users = load_users()
    user = users.get(username)
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")

    if not user.get("totp_secret"):
        user["totp_secret"] = generate_totp_secret()
        users[username] = user
        save_users(users)

    secret = user["totp_secret"]
    return {
        "qr_uri": get_totp_uri(username, secret),
        "secret": secret,
        "issuer": "OCR Engine",
    }

@router.post("/mfa/confirm")
async def mfa_confirm(req: MfaConfirmRequest):
    """Confirm the TOTP code during first-time setup.  Issues an access token."""
    try:
        payload = verify_token(req.temp_token)
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid or expired token.")
    if payload.get("type") != "temp":
        raise HTTPException(status_code=401, detail="Expected temp token.")

    username = payload["sub"]
    users = load_users()
    user = users.get(username)
    if not user or not user.get("totp_secret"):
        raise HTTPException(
            status_code=400, detail="MFA secret not found. Call GET /auth/mfa/setup first."
        )
    if not verify_totp(user["totp_secret"], req.code):
        raise HTTPException(status_code=400, detail="Invalid code. Please try again.")

    user["mfa_confirmed"] = True
    users[username] = user
    save_users(users)
    rbac = db_get_user_rbac(username) or {}
    tenant_id: str = rbac.get("tenant_id", "default") or "default"
    return {"access_token": create_access_token(username, tenant_id), "token_type": "bearer"}

@router.post("/mfa/validate")
async def mfa_validate(req: MfaValidateRequest):
    """Verify TOTP code during regular login.  Issues an access token."""
    try:
        payload = verify_token(req.temp_token)
    except Exception:
        raise HTTPException(status_code=401, detail="Invalid or expired token.")
    if payload.get("type") != "temp":
        raise HTTPException(status_code=401, detail="Expected temp token.")

    username = payload["sub"]
    user = get_user(username)
    if not user or not user.get("totp_secret") or not user.get("mfa_confirmed"):
        raise HTTPException(status_code=400, detail="MFA not configured for this account.")
    if not verify_totp(user["totp_secret"], req.code):
        raise HTTPException(status_code=400, detail="Invalid code. Please try again.")

    rbac = db_get_user_rbac(username) or {}
    tenant_id: str = rbac.get("tenant_id", "default") or "default"
    return {"access_token": create_access_token(username, tenant_id), "token_type": "bearer"}

@router.get("/me")
async def me(request: Request):
    """Return the authenticated user's profile including RBAC fields."""
    payload = _bearer_token(request, "access")
    username = payload["sub"]
    user = get_user(username)
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    rbac = db_get_user_rbac(username) or {}
    return {
        "username":     username,
        "display_name": rbac.get("display_name", ""),
        "avatar_data":  rbac.get("avatar_data", ""),
        "first_name":   rbac.get("first_name", ""),
        "last_name":    rbac.get("last_name", ""),
        "email":        rbac.get("email", ""),
        "phone":        rbac.get("phone", ""),
        "mfa_enabled":  bool(user.get("mfa_confirmed")),
        "roles":        rbac.get("roles", ["user"]),
        "permissions":  rbac.get("permissions", []),
        "is_active":    rbac.get("is_active", True),
    }


class ProfileUpdateRequest(BaseModel):
    display_name: str | None = None
    avatar_data: str | None = None
    first_name: str | None = None
    last_name: str | None = None
    email: str | None = None
    phone: str | None = None


@router.put("/profile")
async def update_profile(req: ProfileUpdateRequest, request: Request):
    """Let the logged-in user update their own display name and avatar."""
    payload = _bearer_token(request, "access")
    username = payload["sub"]
    updates = {}
    for field in ("display_name", "first_name", "last_name", "email", "phone"):
        v = getattr(req, field, None)
        if v is not None:
            updates[field] = v
    if req.avatar_data is not None:
        if len(req.avatar_data) > 800_000:  # ~600KB base64 ≈ 450KB image
            raise HTTPException(status_code=400, detail="Avatar image too large (max ~600KB).")
        updates["avatar_data"] = req.avatar_data
    if updates:
        db_update_user_rbac(username, **updates)
    return db_get_user_rbac(username)

@router.post("/logout")
async def logout():
    """Stateless logout — client discards the token."""
    return {"message": "Logged out successfully."}

@router.get("/me/preferences")
async def get_preferences(request: Request):
    """Return the authenticated user's saved preferences (e.g. theme)."""
    payload = _bearer_token(request, "access")
    prefs = db_get_user_preferences(payload["sub"])
    return prefs if prefs else {"theme": "dark"}

@router.put("/me/preferences")
async def set_preferences(req: PreferencesRequest, request: Request):
    """Save user preferences (theme, sidebar state, etc.) to the database."""
    payload = _bearer_token(request, "access")
    username = payload["sub"]

    existing = db_get_user_preferences(username)
    updates = req.model_dump(exclude_unset=True)
    print(f"[PREFERENCES] User: {username}, Updates: {updates}")
    existing.update(updates)
    print(f"[PREFERENCES] Merged preferences: {existing}")
    db_set_user_preferences(username, existing)
    return existing


# ── Notifications ─────────────────────────────────────────────────────────────

class NotificationCreateRequest(BaseModel):
    title: str
    message: str = ""
    type: str = "info"
    link_type: str | None = None
    link_id: str | None = None


@router.get("/me/notifications")
async def get_notifications(request: Request, unread_only: bool = False):
    """Return notifications for the authenticated user."""
    payload = _bearer_token(request, "access")
    tenant_id = payload.get("tenant_id", "default")
    return db_list_notifications(payload["sub"], unread_only=unread_only, tenant_id=tenant_id)


@router.post("/me/notifications")
async def create_notification(req: NotificationCreateRequest, request: Request):
    """Create a notification for the authenticated user."""
    payload = _bearer_token(request, "access")
    tenant_id = payload.get("tenant_id", "default")
    notif_id = db_insert_notification(
        username=payload["sub"],
        title=req.title,
        message=req.message,
        notif_type=req.type,
        link_type=req.link_type,
        link_id=req.link_id,
        tenant_id=tenant_id,
    )
    return {"id": notif_id}


@router.put("/me/notifications/read-all")
async def mark_all_read(request: Request):
    """Mark all notifications as read for the authenticated user."""
    payload = _bearer_token(request, "access")
    tenant_id = payload.get("tenant_id", "default")
    db_mark_notifications_read(payload["sub"], tenant_id=tenant_id)
    return {"ok": True}


@router.delete("/me/notifications")
async def dismiss_notifications(request: Request):
    """Delete all read notifications for the authenticated user."""
    payload = _bearer_token(request, "access")
    tenant_id = payload.get("tenant_id", "default")
    db_mark_notifications_read(payload["sub"], tenant_id=tenant_id)   # mark all read first
    db_delete_notifications(payload["sub"], tenant_id=tenant_id)
    return {"ok": True}
