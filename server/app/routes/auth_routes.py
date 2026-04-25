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
from ..database import db_get_user_preferences, db_set_user_preferences

router = APIRouter(prefix="/auth", tags=["Auth"])


# ── Request schemas ───────────────────────────────────────────────────────────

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
    theme: str = "dark"


# ── Internal helpers ──────────────────────────────────────────────────────────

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


# ── Routes ────────────────────────────────────────────────────────────────────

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
    return {"temp_token": create_temp_token(username), "step": "mfa_setup"}


@router.post("/login")
async def login(req: LoginRequest):
    """Authenticate with username + password.  Returns a short-lived temp token."""
    user = get_user(req.username)
    if not user or not verify_password(req.password, user["password_hash"]):
        # Identical error for both cases — avoids username enumeration
        raise HTTPException(status_code=401, detail="Invalid username or password.")

    step = "mfa_verify" if user.get("mfa_confirmed") else "mfa_setup"
    return {"temp_token": create_temp_token(req.username), "step": step}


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
        "qr_uri": get_totp_uri(secret, username),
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
    return {"access_token": create_access_token(username), "token_type": "bearer"}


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

    return {"access_token": create_access_token(username), "token_type": "bearer"}


@router.get("/me")
async def me(request: Request):
    """Return the authenticated user's profile.  Requires an access token."""
    payload = _bearer_token(request, "access")
    username = payload["sub"]
    user = get_user(username)
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    return {"username": username, "mfa_enabled": bool(user.get("mfa_confirmed"))}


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
    """Save user preferences (theme, etc.) to the database."""
    payload = _bearer_token(request, "access")
    username = payload["sub"]
    # Merge with existing preferences
    existing = db_get_user_preferences(username)
    existing["theme"] = req.theme
    db_set_user_preferences(username, existing)
    return existing
