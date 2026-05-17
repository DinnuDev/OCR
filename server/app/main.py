"""
FastAPI application entry point.

All route logic lives in the routes/ package.  This file is intentionally
kept thin: create the app, attach middleware, register routers, and handle
the startup lifecycle event.
"""
import json as _json
import os
from typing import cast

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response, StreamingResponse

from fastapi import Depends

from .auth import verify_token
from .config import SUPPORTED_EXTENSIONS, UPLOAD_DIR, RESULT_DIR
from .crypto import encrypt_for_session
from .database import init_db
from .tenants import init_tenants
from .ocr import check_tesseract_installed, get_supported_languages
from .tasks import run_ocr_task
from .rate_limiter import limiter, rate_limit_error_handler, RateLimitExceeded
from .logging_config import setup_logging, get_logger
from .observability_middleware import ObservabilityMiddleware, setup_telemetry
from .audit_log import AuditLogMiddleware, init_audit_log
from .routes import documents, ocr, aus, postprocess, crypto_routes, auth_routes, rules as rules_routes
from .routes import folders as folders_routes
from .routes import trash as trash_routes
from .routes import workflows as workflows_routes
from .routes import admin_routes, accuracy_routes, training_routes
from .routes import sso as sso_routes
from .routes import underwriting as underwriting_routes
from .routes import llm as llm_routes
from .routes import assistant as assistant_routes

# Initialize structured logging
setup_logging()
logger = get_logger(__name__)

async def _require_auth(request: Request):
    """FastAPI dependency — 401 unless a valid access token is present."""
    auth = request.headers.get("Authorization", "")
    if not auth.startswith("Bearer "):
        from fastapi import HTTPException
        raise HTTPException(status_code=401, detail="Authentication required.")
    try:
        payload = verify_token(auth[len("Bearer "):].strip())
    except Exception:
        from fastapi import HTTPException
        raise HTTPException(status_code=401, detail="Invalid or expired token.")
    if payload.get("type") != "access":
        from fastapi import HTTPException
        raise HTTPException(status_code=401, detail="Invalid token type.")


class _EncryptResponseMiddleware(BaseHTTPMiddleware):
    """Encrypt JSON API responses for clients that have established a session.

    When a request carries an ``X-Session-Id`` header whose session is valid,
    the JSON response body is replaced with:
        { "encrypted": true, "iv": "<base64>", "ciphertext": "<base64>" }

    Non-JSON responses (binary file downloads, health checks without a
    session ID) are passed through unchanged.
    """

    async def dispatch(self, request: Request, call_next):
        response = cast(StreamingResponse, await call_next(request))

        session_id = request.headers.get("x-session-id")
        if not session_id:
            return response

        content_type = response.headers.get("content-type", "")
        if "application/json" not in content_type:
            return response  

        
        body = b""
        async for chunk in response.body_iterator:
            if isinstance(chunk, bytes):
                body += chunk
            elif isinstance(chunk, memoryview):
                body += bytes(chunk)
            else:
                body += chunk.encode()

        encrypted = encrypt_for_session(session_id, body)
        if encrypted is None:
            
            return Response(
                content=body,
                status_code=response.status_code,
                media_type="application/json",
                background=getattr(response, "background", None),
            )

        enc_body = _json.dumps({"encrypted": True, **encrypted}).encode()
        return Response(
            content=enc_body,
            status_code=response.status_code,
            media_type="application/json",
            background=getattr(response, "background", None),
        )

app = FastAPI(
    title="OCR Document API",
    description="API for document upload and OCR processing using Tesseract",
    version="1.0.0",
)

# Handle only rate-limit exceptions with the slowapi handler.
app.add_exception_handler(RateLimitExceeded, rate_limit_error_handler)

# Add observability middleware (must be after rate limiter)
app.add_middleware(ObservabilityMiddleware)

# Append-only audit trail for SOC 2 / HIPAA / GLBA compliance
app.add_middleware(AuditLogMiddleware)

# Add CORS middleware
# ALLOWED_ORIGINS should be a comma-separated list, e.g.:
#   ALLOWED_ORIGINS=https://app.example.com,https://admin.example.com
_raw_origins = os.environ.get("ALLOWED_ORIGINS", "").strip()
_allow_origins: list[str] = (
    [o.strip() for o in _raw_origins.split(",") if o.strip()]
    if _raw_origins
    else ["http://localhost:5173", "http://localhost:3000"]  # safe dev defaults
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=_allow_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Add response encryption middleware
app.add_middleware(_EncryptResponseMiddleware)

# Attach rate limiter to app state
app.state.limiter = limiter

# Initialize Prometheus metrics
try:
    from prometheus_fastapi_instrumentator import Instrumentator  # type: ignore[import-untyped]

    Instrumentator().instrument(app).expose(app)
    logger.info("prometheus_metrics_enabled")
except Exception:
    pass

app.include_router(auth_routes.router)                                            
app.include_router(crypto_routes.router)                                          
app.include_router(admin_routes.router,      dependencies=[Depends(_require_auth)])
app.include_router(accuracy_routes.router,    dependencies=[Depends(_require_auth)])
app.include_router(training_routes.router,    dependencies=[Depends(_require_auth)])
app.include_router(documents.router,   dependencies=[Depends(_require_auth)])
app.include_router(ocr.router,         dependencies=[Depends(_require_auth)])
app.include_router(aus.router,         dependencies=[Depends(_require_auth)])
app.include_router(postprocess.router, dependencies=[Depends(_require_auth)])
app.include_router(rules_routes.router,      dependencies=[Depends(_require_auth)])
app.include_router(workflows_routes.router,  dependencies=[Depends(_require_auth)])
# SSO routes are public — they ARE the authentication flow, so no auth dependency
app.include_router(sso_routes.router)
app.include_router(underwriting_routes.router, dependencies=[Depends(_require_auth)])
app.include_router(llm_routes.router, dependencies=[Depends(_require_auth)])
app.include_router(assistant_routes.router, dependencies=[Depends(_require_auth)])
app.include_router(folders_routes.router,   dependencies=[Depends(_require_auth)])
app.include_router(trash_routes.router,     dependencies=[Depends(_require_auth)])

@app.on_event("startup")
async def startup_event():
    """
    Initialise the DB, log Tesseract status, and recover stuck documents via Celery.
    
    This runs once when the FastAPI server starts. It does NOT run on each worker
    (only the main uvicorn process executes this).
    """
    
    try:
        init_db()
        print("[OK] Database initialised")
    except Exception as exc:
        print(f"[WARN] Database init failed: {exc}")

    try:
        init_tenants()
        print("[OK] Tenants initialised")
    except Exception as exc:
        print(f"[WARN] Tenants init failed: {exc}")

    # Initialize OpenTelemetry distributed tracing
    try:
        setup_telemetry()
    except Exception as exc:
        print(f"[WARN] OpenTelemetry setup failed: {exc}")

    # Initialize immutable audit log table
    try:
        init_audit_log()
    except Exception as exc:
        print(f"[WARN] Audit log init failed: {exc}")

    # Initialize ML accuracy tracking database
    try:
        from .accuracy import init_accuracy_db
        init_accuracy_db()
        print("[OK] ML Accuracy tracking initialized")
    except Exception as exc:
        print(f"[INFO] ML Accuracy tracking not available: {exc}")

    # Create default admin user if no users exist.
    # Credentials are read from environment variables.  In production both
    # DEFAULT_ADMIN_USER and DEFAULT_ADMIN_PASS must be set explicitly.
    from .database import db_get_all_users, db_create_user_rbac
    from .auth import hash_password

    try:
        users = db_get_all_users()
        if not users and not os.environ.get("SKIP_DEFAULT_ADMIN"):
            default_username = os.environ.get("DEFAULT_ADMIN_USER", "").strip()
            default_password = os.environ.get("DEFAULT_ADMIN_PASS", "").strip()

            if not default_username or not default_password:
                print("\n" + "="*70)
                print("[ERROR] No admin user exists and DEFAULT_ADMIN_USER /")
                print("        DEFAULT_ADMIN_PASS environment variables are not set.")
                print("        Set them before starting the server in production.")
                print("        Falling back to admin / Admin@123 for LOCAL DEV ONLY.")
                print("="*70 + "\n")
                default_username = default_username or "admin"
                default_password = default_password or "Admin@123"

            db_create_user_rbac(
                username=default_username,
                password_hash=hash_password(default_password),
                roles=["admin"],
                permissions=["*"],
                is_active=True,
                mfa_enabled=False,
                first_name="System",
                last_name="Administrator",
                email="admin@example.com",
                display_name="Admin",
            )
            print("\n" + "="*70)
            print("DEFAULT ADMIN USER CREATED")
            print("="*70)
            print(f"Username: {default_username}")
            print("Password: (from DEFAULT_ADMIN_PASS env var)")
            print("WARNING: Enable MFA and rotate the password after first login!")
            print("="*70 + "\n")
    except Exception as exc:
        print(f"[WARN] Could not create default admin user: {exc}")

    
    if check_tesseract_installed():
        langs = get_supported_languages()
        print(f"[OK] Tesseract ready - languages: {', '.join(langs)}")
    else:
        print("[WARN] Tesseract not installed. See: https://github.com/UB-Mannheim/tesseract/wiki")

    # Recover stuck documents by re-enqueueing them with Celery
    # (instead of running them in a thread)
    from .database import db_list_documents, db_enqueue_job, db_set_document_failed, db_fail_job

    stuck = [d for d in db_list_documents() if d.get("status") == "processing"]
    if stuck:
        print(f"[INFO] Recovering {len(stuck)} stuck document(s)...")
        for doc in stuck:
            doc_id = doc["id"]
            job_id = None
            try:
                job_id = db_enqueue_job(doc_id, doc.get("lang", "eng"))
                # Enqueue with Celery instead of running in a thread
                result = run_ocr_task.delay(doc_id, job_id, doc.get("lang", "eng"))  # type: ignore[attr-defined]
                if isinstance(result, dict) and result.get("status") == "error":
                    err = result.get("error", "OCR recovery failed")
                    db_set_document_failed(doc_id, err)
                    db_fail_job(job_id, err)
                    print(f"[WARN] Marked document as failed during recovery: {doc_id} ({err})")
                else:
                    print(f"  -> Re-queued {doc['name']} ({doc_id}) to Celery")
            except Exception as exc:
                # Never fail app startup because one recovered OCR task is corrupt.
                if job_id:
                    db_fail_job(job_id, str(exc))
                db_set_document_failed(doc_id, str(exc))
                print(f"[WARN] Could not recover stuck document {doc_id}: {exc}")

@app.get("/")
async def root():
    """Basic liveness check."""
    return {
        "status": "running",
        "tesseract_installed": check_tesseract_installed(),
        "supported_formats": list(SUPPORTED_EXTENSIONS),
    }

@app.get("/health")
async def health_check():
    """Detailed health check including Tesseract, LLM, and directory status."""
    tesseract_ok = check_tesseract_installed()

    # LLM provider status (non-fatal — never fails the health check)
    try:
        from .postprocessing.llm_extractor import is_available as llm_is_available, provider_name, get_config as llm_get_config
        _llm_cfg = llm_get_config()
        llm_info = {
            "provider": _llm_cfg["provider"],
            "available": llm_is_available(),
            "name": provider_name() if llm_is_available() else None,
        }
    except Exception:
        llm_info = {"provider": "none", "available": False, "name": None}

    return {
        "status": "healthy",
        "tesseract": {
            "installed": tesseract_ok,
            "languages": get_supported_languages() if tesseract_ok else [],
        },
        "llm": llm_info,
        "directories": {
            "uploads": UPLOAD_DIR.exists(),
            "results": RESULT_DIR.exists(),
        },
    }

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000, reload=True)
