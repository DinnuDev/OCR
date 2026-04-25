"""
Authentication utilities — bcrypt password hashing, JWT tokens, TOTP MFA.

Login flow
──────────
  1. POST /auth/login          {username, password}
       → {temp_token, step: "mfa_verify"}  — MFA already set up
       → {temp_token, step: "mfa_setup"}   — first login, MFA not yet configured

  2a. MFA setup (first login)
       GET  /auth/mfa/setup    (Authorization: Bearer <temp_token>)
         → {qr_uri, secret, issuer}   (show QR code to user)
       POST /auth/mfa/confirm  {code, temp_token}
         → {access_token}             (MFA confirmed, session started)

  2b. MFA verify (subsequent logins)
       POST /auth/mfa/validate {code, temp_token}
         → {access_token}

Token lifetimes:
  access token : 8 hours   — full API access
  temp token   : 5 minutes — only for MFA setup/validate endpoints

User data is encrypted at rest via the storage key (same as documents.json).
"""

from __future__ import annotations

import os
import secrets
import threading
import time
from pathlib import Path
from typing import Optional

import jwt as pyjwt
import pyotp
import bcrypt as _bcrypt

from .config import DATA_DIR
from .crypto import decrypt_json, encrypt_json

# ── Constants ──────────────────────────────────────────────────────────────────
_ACCESS_TOKEN_TTL: int = 8 * 3600    # 8 hours
_TEMP_TOKEN_TTL: int   = 5 * 60      # 5 minutes
_JWT_ALGORITHM: str    = "HS256"
_APP_NAME: str         = "OCR Engine"

_USERS_FILE: Path      = DATA_DIR / "users.json"
_JWT_SECRET_FILE: Path = DATA_DIR / ".jwt_secret"

_jwt_secret: Optional[str] = None
_jwt_lock = threading.Lock()


# ── JWT secret ────────────────────────────────────────────────────────────────

def get_jwt_secret() -> str:
    """Load or generate the JWT signing secret.

    Priority: JWT_SECRET_KEY env var → .jwt_secret file → generate + persist.
    """
    global _jwt_secret
    with _jwt_lock:
        if _jwt_secret is not None:
            return _jwt_secret

        raw = os.environ.get("JWT_SECRET_KEY", "").strip()
        if raw:
            _jwt_secret = raw
            return _jwt_secret

        if _JWT_SECRET_FILE.exists():
            try:
                _jwt_secret = _JWT_SECRET_FILE.read_text().strip()
                print(f"[INFO] JWT secret loaded from {_JWT_SECRET_FILE}")
                return _jwt_secret
            except Exception:
                pass

        _jwt_secret = secrets.token_hex(32)
        try:
            _JWT_SECRET_FILE.parent.mkdir(parents=True, exist_ok=True)
            _JWT_SECRET_FILE.write_text(_jwt_secret)
            print(f"[INFO] New JWT secret generated and saved to {_JWT_SECRET_FILE}")
        except Exception:
            print("[WARN] Could not persist JWT secret — tokens will be invalid after restart.")
        return _jwt_secret


# ── Passwords ─────────────────────────────────────────────────────────────────

def hash_password(password: str) -> str:
    return _bcrypt.hashpw(password.encode(), _bcrypt.gensalt(rounds=12)).decode()


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return _bcrypt.checkpw(plain.encode(), hashed.encode())
    except Exception:
        return False


# ── JWT helpers ───────────────────────────────────────────────────────────────

def _make_token(username: str, token_type: str, ttl: int) -> str:
    payload = {
        "sub": username,
        "type": token_type,
        "iat": int(time.time()),
        "exp": int(time.time()) + ttl,
    }
    return pyjwt.encode(payload, get_jwt_secret(), algorithm=_JWT_ALGORITHM)


def create_access_token(username: str) -> str:
    return _make_token(username, "access", _ACCESS_TOKEN_TTL)


def create_temp_token(username: str) -> str:
    """Short-lived token issued after password check, before MFA is satisfied."""
    return _make_token(username, "temp", _TEMP_TOKEN_TTL)


def verify_token(token: str) -> dict:
    """Decode and validate a JWT.  Raises jwt.PyJWTError on failure."""
    return pyjwt.decode(token, get_jwt_secret(), algorithms=[_JWT_ALGORITHM])


# ── User store ────────────────────────────────────────────────────────────────

def load_users() -> dict:
    """Return all users from the encrypted store, or {} on error."""
    if _USERS_FILE.exists():
        try:
            return decrypt_json(_USERS_FILE.read_bytes())
        except Exception:
            return {}
    return {}


def save_users(users: dict) -> None:
    _USERS_FILE.write_bytes(encrypt_json(users))


def get_user(username: str) -> Optional[dict]:
    return load_users().get(username)


def first_run_needed() -> bool:
    return len(load_users()) == 0


# ── TOTP (RFC 6238) ───────────────────────────────────────────────────────────

def generate_totp_secret() -> str:
    """Generate a new random base-32 TOTP secret."""
    return pyotp.random_base32()


def get_totp_uri(secret: str, username: str) -> str:
    """Return the otpauth:// URI that encodes the QR code."""
    return pyotp.TOTP(secret).provisioning_uri(
        name=username,
        issuer_name=_APP_NAME,
    )


def verify_totp(secret: str, code: str) -> bool:
    """Validate a 6-digit TOTP code with ±1 time-step tolerance."""
    return pyotp.TOTP(secret).verify(code.strip(), valid_window=1)
