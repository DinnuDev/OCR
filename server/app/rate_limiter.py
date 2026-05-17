"""
API rate limiting middleware using slowapi (Redis-backed).

Provides distributed rate limiting that works across multiple API instances:
  - Per-user limits (JWT sub claim)
  - Per-IP limits (for unauthenticated endpoints)
  - Per-endpoint customization
  - Redis backend for horizontal scaling
"""

import os

from fastapi import Request
from starlette.responses import JSONResponse

# Define fallback types unconditionally so they are always importable.
class RateLimitExceeded(Exception):  # noqa: N818
    """Fallback exception raised when a rate limit is exceeded (used when slowapi is unavailable)."""


def get_remote_address(request: Request) -> str:  # type: ignore[return]  # overridden below
    return request.client.host if request.client else "unknown"


class Limiter:  # type: ignore[override]
    """No-op limiter fallback used when slowapi isn't installed."""

    def __init__(self, *args, **kwargs):
        pass

    def limit(self, *_args, **_kwargs):
        def _decorator(func):
            return func

        return _decorator


try:
    from slowapi import Limiter  # type: ignore[assignment]  # noqa: F811
    from slowapi.errors import RateLimitExceeded  # type: ignore[assignment]  # noqa: F811
    from slowapi.util import get_remote_address  # type: ignore[assignment]  # noqa: F811
    _SLOWAPI_AVAILABLE = True
except ImportError:
    _SLOWAPI_AVAILABLE = False


def get_user_from_request(request: Request) -> str:
    """Extract user ID from JWT token for per-user rate limiting.

    Uses the JWT ``sub`` claim directly so the key is stable across all worker
    processes (Python's built-in ``hash()`` is randomized per-process and must
    NOT be used here).
    """
    try:
        auth = request.headers.get("Authorization", "")
        if not auth.startswith("Bearer "):
            return get_remote_address(request)

        token = auth[len("Bearer "):].strip()

        # Decode without importing the full auth module at module-load time
        # to avoid circular imports.  We only need the ``sub`` claim.
        import jwt as pyjwt  # PyJWT
        import os as _os
        secret = _os.environ.get("JWT_SECRET", "")
        if secret:
            payload = pyjwt.decode(token, secret, algorithms=["HS256"])
            sub = payload.get("sub") or payload.get("username", "")
            if sub:
                return f"user:{sub}"
        # If secret is unavailable fall back to IP so we don't break
        return get_remote_address(request)
    except Exception:
        return get_remote_address(request)


# Initialize rate limiter with Redis backend
REDIS_URL = os.environ.get("REDIS_URL", "redis://localhost:6379/0")

try:
    if _SLOWAPI_AVAILABLE:
        limiter = Limiter(
            key_func=get_user_from_request,
            storage_uri=REDIS_URL,
            default_limits=["200/minute"],  # Global default
            swallow_errors=False,  # Don't silently fail if Redis unavailable
        )
    else:
        print("[WARN] slowapi not installed; API rate limiting is disabled.")
        limiter = Limiter(key_func=get_user_from_request)
except Exception as exc:
    print(f"[WARN] Redis-backed rate limiter unavailable: {exc}")
    print("[INFO] Falling back to in-memory rate limiter (not suitable for distributed deployments)")
    # Fallback: in-memory limiter (single instance only)
    limiter = Limiter(
        key_func=get_user_from_request,
        default_limits=["200/minute"],
        swallow_errors=True,
    )


def rate_limit_error_handler(request: Request, exc: RateLimitExceeded) -> JSONResponse:
    """Custom error response for rate limit exceeded."""
    return JSONResponse(
        status_code=429,
        content={
            "status": "error",
            "code": "RATE_LIMIT_EXCEEDED",
            "message": exc.detail,
            "retry_after": exc.headers.get("retry-after", "60"),
        },
    )


# Rate limit definitions by endpoint category
LIMITS = {
    "auth": {
        "login": "5/minute",           # Brute-force protection
        "register": "3/minute",         # Prevent spam registrations
        "crypto_session_start": "10/minute",  # Session negotiation
        "verify_otp": "10/minute",      # OTP verification attempts
    },
    "documents": {
        "upload": "30/minute",          # Expensive OCR operations
        "list": "60/minute",            # Read-only
        "get": "100/minute",            # Read-only
        "delete": "20/minute",          # Destructive
    },
    "ocr": {
        "process": "20/minute",         # Expensive processing
        "status": "60/minute",          # Read-only polling
    },
    "rules": {
        "create": "10/minute",          # Destructive
        "update": "10/minute",          # Destructive
        "list": "60/minute",            # Read-only
    },
    "workflows": {
        "execute": "20/minute",         # Expensive
        "list": "60/minute",            # Read-only
        "status": "100/minute",         # Polling
    },
    "read_default": "100/minute",       # Default for read endpoints
    "write_default": "20/minute",       # Default for write endpoints
}


def get_rate_limit(endpoint: str, method: str = "GET") -> str:
    """Get rate limit for an endpoint, with fallback to category defaults."""
    # Extract category and action from endpoint (e.g., "documents_upload" -> ("documents", "upload"))
    parts = endpoint.split("_")
    if len(parts) >= 2:
        category, action = parts[0], "_".join(parts[1:])
        if category in LIMITS and action in LIMITS[category]:
            return LIMITS[category][action]
    
    # Fallback to method-based defaults
    if method.upper() == "GET":
        return LIMITS.get("read_default", "100/minute")
    else:
        return LIMITS.get("write_default", "20/minute")
