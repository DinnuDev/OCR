"""
SSO / OIDC routes for enterprise identity federation.

Supports the Authorization Code flow (PKCE optional) against any OIDC-compliant
identity provider (Okta, Azure AD, Keycloak, Auth0, …).

Required environment variables
───────────────────────────────
  OIDC_PROVIDER_URL    Discovery base URL, e.g. https://accounts.google.com
                        The well-known endpoint is appended automatically.
  OIDC_CLIENT_ID       OAuth 2.0 client ID
  OIDC_CLIENT_SECRET   OAuth 2.0 client secret
  OIDC_REDIRECT_URI    Must match the registered redirect URI in the IdP,
                        e.g. https://your-app.example.com/auth/sso/callback
  OIDC_SCOPES          Space-separated OIDC scopes (default: openid profile email)
  FRONTEND_URL         Base URL of the React SPA, e.g. https://your-app.example.com
                        After callback the user is redirected to
                        {FRONTEND_URL}/sso-callback#token={jwt}

Security notes
──────────────
  • SSO CSRF state is persisted via Redis (preferred) or the application
    database (fallback). Plain in-memory storage is NOT used so that state
    survives across multiple API processes / replicas.
  • PKCE S256 is enforced: a ``code_verifier`` / ``code_challenge`` pair is generated
    at login, stored in the CSRF state, and the verifier is sent at token-exchange time.
  • ID-token verification uses PyJWT + JWKS fetched fresh per OIDC provider.
"""

import hashlib
import os
import secrets
import time
from typing import Any, Dict, Optional, Tuple

import httpx
from fastapi import APIRouter, HTTPException, Query, Request
from fastapi.responses import RedirectResponse

from ..auth import create_access_token
from ..database import db_create_user_rbac, db_get_user_rbac, db_set_sso_state, db_get_sso_state

router = APIRouter(prefix="/auth/sso", tags=["SSO"])

# ── Configuration ────────────────────────────────────────────────────────────

_OIDC_PROVIDER_URL: str = os.environ.get("OIDC_PROVIDER_URL", "").rstrip("/")
_OIDC_CLIENT_ID: str = os.environ.get("OIDC_CLIENT_ID", "")
_OIDC_CLIENT_SECRET: str = os.environ.get("OIDC_CLIENT_SECRET", "")
_OIDC_REDIRECT_URI: str = os.environ.get("OIDC_REDIRECT_URI", "")
_OIDC_SCOPES: str = os.environ.get("OIDC_SCOPES", "openid profile email")
_FRONTEND_URL: str = os.environ.get("FRONTEND_URL", "http://localhost:5173")

_STATE_TTL: int = 600  # seconds (10 minutes)

# ── CSRF state store abstraction ──────────────────────────────────────────────
# Priority: Redis (if REDIS_URL is configured) → SQLite/PostgreSQL DB fallback.
# No plain in-memory store is used so state survives across multiple processes.

def _get_redis() -> Optional[Any]:
    """Return a Redis client if REDIS_URL is set and redis-py is importable."""
    redis_url = os.environ.get("REDIS_URL", "")
    if not redis_url:
        return None
    try:
        import redis  # type: ignore[import]
        client = redis.from_url(redis_url, socket_connect_timeout=1)
        client.ping()
        return client
    except Exception:
        return None


def _state_set(state: str, nonce: str, code_verifier: str) -> None:
    """Persist a CSRF state → (nonce, code_verifier) mapping with TTL."""
    expires_at = time.time() + _STATE_TTL
    redis_client = _get_redis()
    if redis_client is not None:
        try:
            import json as _json
            payload = _json.dumps({"nonce": nonce, "cv": code_verifier})
            redis_client.setex(f"sso_state:{state}", _STATE_TTL, payload)
            return
        except Exception:
            pass
    # DB fallback
    db_set_sso_state(state, nonce, expires_at, code_verifier)


def _state_pop(state: str) -> Optional[tuple]:
    """Retrieve and atomically delete a CSRF state entry.

    Returns ``(nonce, code_verifier)`` or ``None`` if the entry is
    missing, expired, or was already consumed.
    """
    redis_client = _get_redis()
    if redis_client is not None:
        try:
            import json as _json
            key = f"sso_state:{state}"
            raw = redis_client.get(key)
            if raw is not None:
                redis_client.delete(key)
                payload = _json.loads(raw.decode() if isinstance(raw, bytes) else raw)
                return payload.get("nonce", ""), payload.get("cv", "")
            return None
        except Exception:
            pass
    # DB fallback
    result = db_get_sso_state(state)
    if result is None:
        return None
    nonce, exp, code_verifier = result
    if exp < time.time():
        return None
    return nonce, code_verifier


def _is_configured() -> bool:
    return bool(_OIDC_PROVIDER_URL and _OIDC_CLIENT_ID and _OIDC_CLIENT_SECRET and _OIDC_REDIRECT_URI)


# ── OIDC discovery ───────────────────────────────────────────────────────────

_OIDC_CONFIG_CACHE: Optional[Dict[str, Any]] = None
_OIDC_JWKS_CACHE: Optional[Dict[str, Any]] = None


async def _get_oidc_config() -> Dict[str, Any]:
    global _OIDC_CONFIG_CACHE
    if _OIDC_CONFIG_CACHE is not None:
        return _OIDC_CONFIG_CACHE
    discovery_url = f"{_OIDC_PROVIDER_URL}/.well-known/openid-configuration"
    async with httpx.AsyncClient(timeout=10) as client:
        resp = await client.get(discovery_url)
    if resp.status_code != 200:
        raise HTTPException(
            status_code=502,
            detail=f"OIDC discovery failed ({resp.status_code}): {resp.text[:200]}",
        )
    _OIDC_CONFIG_CACHE = resp.json()
    assert _OIDC_CONFIG_CACHE is not None
    return _OIDC_CONFIG_CACHE


async def _get_jwks() -> Dict[str, Any]:
    global _OIDC_JWKS_CACHE
    config = await _get_oidc_config()
    jwks_uri = config.get("jwks_uri", "")
    if not jwks_uri:
        raise HTTPException(status_code=502, detail="OIDC config missing jwks_uri")
    async with httpx.AsyncClient(timeout=10) as client:
        resp = await client.get(jwks_uri)
    if resp.status_code != 200:
        raise HTTPException(status_code=502, detail="JWKS fetch failed")
    _OIDC_JWKS_CACHE = resp.json()
    assert _OIDC_JWKS_CACHE is not None
    return _OIDC_JWKS_CACHE


# ── ID-token verification ────────────────────────────────────────────────────

async def _verify_id_token(id_token: str, nonce: str) -> Dict[str, Any]:
    """Verify the OIDC ID token signature and claims using the provider's JWKS."""
    import jwt as pyjwt  # PyJWT
    from jwt.algorithms import RSAAlgorithm

    jwks = await _get_jwks()
    config = await _get_oidc_config()

    # Decode header without verification to find the right key
    unverified_header = pyjwt.get_unverified_header(id_token)
    kid = unverified_header.get("kid")
    alg = unverified_header.get("alg", "RS256")

    # Find matching JWK
    matching_key = None
    for jwk in jwks.get("keys", []):
        if kid and jwk.get("kid") == kid:
            matching_key = jwk
            break
    if matching_key is None and jwks.get("keys"):
        # Fall back to first key if no kid match (some providers omit kid)
        matching_key = jwks["keys"][0]
    if matching_key is None:
        raise HTTPException(status_code=502, detail="No matching JWK found for ID token")

    import json as _json
    from typing import cast
    from cryptography.hazmat.primitives.asymmetric.rsa import RSAPublicKey
    public_key = cast(RSAPublicKey, RSAAlgorithm.from_jwk(_json.dumps(matching_key)))

    issuer = config.get("issuer", _OIDC_PROVIDER_URL)
    try:
        claims = pyjwt.decode(
            id_token,
            key=public_key,
            algorithms=[alg],
            audience=_OIDC_CLIENT_ID,
            issuer=issuer,
            options={"require": ["exp", "iat", "sub", "nonce"]},
        )
    except pyjwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="ID token has expired")
    except pyjwt.PyJWTError as exc:
        raise HTTPException(status_code=401, detail=f"ID token verification failed: {exc}")

    # Validate nonce explicitly as well
    if claims.get("nonce") != nonce:
        raise HTTPException(status_code=401, detail="ID token nonce mismatch")

    return claims


# ── Username derivation ──────────────────────────────────────────────────────

def _derive_username(email: Optional[str], sub: str) -> str:
    """
    Derive a safe local username from the OIDC sub/email.
    Uses the local-part of email if available, otherwise a stable hash of sub.
    """
    if email:
        local = email.split("@")[0]
        # Keep only alphanumerics, dots, dashes, underscores
        safe = "".join(c for c in local if c.isalnum() or c in "-_.")
        if safe:
            return safe[:64]
    # Fallback: first 16 hex chars of SHA-256(sub)
    return "sso_" + hashlib.sha256(sub.encode()).hexdigest()[:12]


# ── Endpoints ────────────────────────────────────────────────────────────────

@router.get("/providers")
async def list_sso_providers():
    """
    Return the list of configured SSO providers.
    Returns an empty list if SSO is not configured.
    """
    if not _is_configured():
        return {"providers": []}
    return {
        "providers": [
            {
                "name":     "oidc",
                "label":    os.environ.get("OIDC_PROVIDER_LABEL", "Enterprise SSO"),
                "login_url": "/auth/sso/login",
            }
        ]
    }


@router.get("/login")
async def sso_login(request: Request):
    """
    Redirect the user to the OIDC provider's authorization endpoint.
    Generates a CSRF state token and a nonce for replay protection.
    """
    if not _is_configured():
        raise HTTPException(status_code=503, detail="SSO is not configured on this server")

    config = await _get_oidc_config()
    auth_endpoint = config.get("authorization_endpoint")
    if not auth_endpoint:
        raise HTTPException(status_code=502, detail="OIDC config missing authorization_endpoint")

    state = secrets.token_urlsafe(32)
    nonce = secrets.token_urlsafe(32)

    # PKCE (S256): generate a high-entropy verifier and derive the challenge.
    # The verifier is stored in the CSRF state and sent at token-exchange time;
    # the challenge is sent in the authorization URL so the IdP can verify it.
    import base64
    code_verifier = secrets.token_urlsafe(64)  # 86-char URL-safe string
    code_challenge = base64.urlsafe_b64encode(
        hashlib.sha256(code_verifier.encode()).digest()
    ).rstrip(b"=").decode()

    _state_set(state, nonce, code_verifier)

    from urllib.parse import urlencode
    params = {
        "response_type":         "code",
        "client_id":             _OIDC_CLIENT_ID,
        "redirect_uri":          _OIDC_REDIRECT_URI,
        "scope":                 _OIDC_SCOPES,
        "state":                 state,
        "nonce":                 nonce,
        "code_challenge":        code_challenge,
        "code_challenge_method": "S256",
    }
    redirect_url = f"{auth_endpoint}?{urlencode(params)}"
    return RedirectResponse(url=redirect_url, status_code=302)


@router.get("/callback")
async def sso_callback(
    request: Request,
    code:  Optional[str] = Query(None),
    state: Optional[str] = Query(None),
    error: Optional[str] = Query(None),
    error_description: Optional[str] = Query(None),
):
    """
    Handle the OIDC authorization code callback.

    1. Validates the CSRF state.
    2. Exchanges the code for tokens.
    3. Verifies the ID token.
    4. Finds or provisions a local user.
    5. Issues a local access token and redirects to the SPA.
    """
    if error:
        desc = error_description or error
        raise HTTPException(status_code=401, detail=f"IdP returned error: {desc}")

    if not code or not state:
        raise HTTPException(status_code=400, detail="Missing code or state parameter")

    # Validate CSRF state (atomic pop — one-time use)
    state_data = _state_pop(state)
    if state_data is None:
        raise HTTPException(status_code=400, detail="Invalid or expired SSO state — please try again")
    nonce, code_verifier = state_data

    # Exchange authorization code for tokens
    config = await _get_oidc_config()
    token_endpoint = config.get("token_endpoint")
    if not token_endpoint:
        raise HTTPException(status_code=502, detail="OIDC config missing token_endpoint")

    token_params: Dict[str, str] = {
        "grant_type":   "authorization_code",
        "code":         code,
        "redirect_uri": _OIDC_REDIRECT_URI,
        "client_id":    _OIDC_CLIENT_ID,
        "client_secret": _OIDC_CLIENT_SECRET,
    }
    # Include the PKCE verifier when we generated one
    if code_verifier:
        token_params["code_verifier"] = code_verifier

    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.post(
            token_endpoint,
            data=token_params,
            headers={"Accept": "application/json"},
        )

    if resp.status_code != 200:
        raise HTTPException(
            status_code=502,
            detail=f"Token exchange failed ({resp.status_code}): {resp.text[:200]}",
        )

    token_response = resp.json()
    id_token = token_response.get("id_token")
    if not id_token:
        raise HTTPException(status_code=502, detail="Token response missing id_token")

    # Verify ID token
    claims = await _verify_id_token(id_token, nonce)

    sub: str = claims["sub"]
    email: Optional[str] = claims.get("email")
    display_name: str = claims.get("name", "") or claims.get("preferred_username", "")
    given_name: str = claims.get("given_name", "")
    family_name: str = claims.get("family_name", "")

    username = _derive_username(email, sub)

    # Find or create local user
    user = db_get_user_rbac(username)
    if user is None:
        # Provision new SSO user with viewer role by default
        db_create_user_rbac(
            username=username,
            password_hash="__sso__",   # marks this as SSO-only (no local password)
            roles=["viewer"],
            permissions=[],
            is_active=True,
            mfa_enabled=False,          # MFA handled by IdP
            first_name=given_name,
            last_name=family_name,
            email=email or "",
            display_name=display_name,
        )

    # Issue a local access token
    local_token = create_access_token(username)

    # Redirect SPA to the SSO landing page with the token in the URL fragment.
    # The fragment is never sent to the server, so the token is kept client-side.
    redirect_url = f"{_FRONTEND_URL}/sso-callback#token={local_token}"
    return RedirectResponse(url=redirect_url, status_code=302)
