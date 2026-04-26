"""
FastAPI application entry point.

All route logic lives in the routes/ package.  This file is intentionally
kept thin: create the app, attach middleware, register routers, and handle
the startup lifecycle event.
"""
import json as _json
import threading
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

from fastapi import Depends

from .auth import verify_token
from .config import SUPPORTED_EXTENSIONS, UPLOAD_DIR, RESULT_DIR
from .crypto import encrypt_for_session
from .database import init_db
from .ocr import check_tesseract_installed, get_supported_languages
from .tasks import run_ocr_background
from .routes import documents, ocr, aus, postprocess, crypto_routes, auth_routes, rules as rules_routes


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
        response = await call_next(request)

        session_id = request.headers.get("x-session-id")
        if not session_id:
            return response

        content_type = response.headers.get("content-type", "")
        if "application/json" not in content_type:
            return response  # binary responses pass through

        # Buffer the body (safe for JSON responses — never streaming)
        body = b""
        async for chunk in response.body_iterator:  # type: ignore[attr-defined]
            body += chunk

        encrypted = encrypt_for_session(session_id, body)
        if encrypted is None:
            # Session not found or expired — return plain response gracefully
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

# CORSMiddleware is the outermost wrapper — it adds CORS headers to every response.
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# EncryptResponseMiddleware runs inside CORS — encrypts JSON before CORS headers are appended.
app.add_middleware(_EncryptResponseMiddleware)

app.include_router(auth_routes.router)                                            # public
app.include_router(crypto_routes.router)                                          # public (key exchange)
app.include_router(documents.router,   dependencies=[Depends(_require_auth)])
app.include_router(ocr.router,         dependencies=[Depends(_require_auth)])
app.include_router(aus.router,         dependencies=[Depends(_require_auth)])
app.include_router(postprocess.router, dependencies=[Depends(_require_auth)])
app.include_router(rules_routes.router,  dependencies=[Depends(_require_auth)])


@app.on_event("startup")
async def startup_event():
    """Initialise the DB, log Tesseract status, and recover stuck documents."""
    # ── 1. Init encrypted SQLite DB (creates tables + migrates legacy data) ──
    try:
        init_db()
        print("[OK] Database initialised (ocr_engine.db)")
    except Exception as exc:
        print(f"[WARN] Database init failed: {exc}")

    # ── 2. Tesseract availability check ──────────────────────────────────────
    if check_tesseract_installed():
        langs = get_supported_languages()
        print(f"[OK] Tesseract ready - languages: {', '.join(langs)}")
    else:
        print("[WARN] Tesseract not installed. See: https://github.com/UB-Mannheim/tesseract/wiki")

    # ── 3. Recover documents stuck in 'processing' on restart ────────────────
    from .database import db_list_documents, db_enqueue_job, db_update_document
    import threading as _threading

    stuck = [d for d in db_list_documents() if d.get("status") == "processing"]
    if stuck:
        print(f"[INFO] Recovering {len(stuck)} stuck document(s)...")
        for doc in stuck:
            doc_id = doc["id"]
            job_id = db_enqueue_job(doc_id, doc.get("lang", "eng"))
            _threading.Thread(
                target=run_ocr_background,
                args=(doc_id, job_id, doc.get("lang", "eng")),
                daemon=True,
            ).start()
            print(f"  -> Re-queued {doc['name']} ({doc_id})")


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
    """Detailed health check including Tesseract and directory status."""
    tesseract_ok = check_tesseract_installed()
    return {
        "status": "healthy",
        "tesseract": {
            "installed": tesseract_ok,
            "languages": get_supported_languages() if tesseract_ok else [],
        },
        "directories": {
            "uploads": UPLOAD_DIR.exists(),
            "results": RESULT_DIR.exists(),
        },
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="0.0.0.0", port=8000, reload=True)
