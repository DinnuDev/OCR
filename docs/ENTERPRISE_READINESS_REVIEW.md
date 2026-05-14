# Enterprise OCR + Automated Underwriting — Readiness Review

_Reviewed: May 14, 2026 — full re-audit pass; all priority 1–11 fixes verified in source code_

---

## What's Actually Built (Verified Against Code)

**OCR Pipeline** — Tesseract-backed, handles PDF/image/Office/TIFF. `run_ocr_task` dispatches via Celery. Functional and real.

**Post-processing** — Schema-driven extraction (`extractor.py`), regex + spaCy NER ensemble (`ml_extractor.py`), normalizer, classifier, validator, confidence scoring (`pipeline.py`). Genuinely well-designed.

**Security layer** — ECDH P-256 session keys (extractable bug fixed), JWT + TOTP MFA, RBAC, bcrypt. CORS now uses `ALLOWED_ORIGINS` env var. Default admin credentials now read from `DEFAULT_ADMIN_USER` / `DEFAULT_ADMIN_PASS`. Admin MFA no-longer force-disabled on restart. Column encryption exists but remains **disabled by default** (`STORAGE_ENCRYPTION_ENABLED=0`).

**Rule Engine** — Configurable rules with conflict resolution (`rules/conflict.py`) and a visual builder UI. Real capability.

**Workflow Engine** — Node/edge graph execution (`workflows/engine.py`), step tracing, resume-from-failure. Solid.

**ML feedback loop** — Accuracy tracking DB (`accuracy.py`), training data generation, custom spaCy NER trainer (`model_trainer.py`). `en_core_web_trf` is now preferred via `_model_candidates()` with fallback chain.

**AUS Integration** — HMAC-signed export + webhook push. This is a data export adapter, not an underwriting engine.

**Task Queue** — `celery_app.py` + `tasks.py` with Redis broker, `docker-compose.yml` runs `celery_worker --concurrency=4`, Flower on port 5555.

**Audit Log** — `AuditLogMiddleware` appends every POST/PUT/PATCH/DELETE; `db_insert_audit_log()` for explicit sensitive reads; append-only table initialized at startup.

**Rate Limiting** — `slowapi` with Redis backend; per-user key now derived from JWT `sub` claim (stable across workers); per-endpoint decorators on upload and auth routes.

**Observability** — `structlog` JSON logging (`logging_config.py`), `ObservabilityMiddleware` for request tracking, `prometheus-fastapi-instrumentator` exposes `/metrics`.

---

## Overall Rating: ~55–60% of Enterprise-Grade

_(All critical security and correctness bugs are now fixed. Infrastructure layer is solid. Remaining gaps are architectural — multi-tenancy, Alembic migrations, object storage, versioning — and the underwriting domain is still absent.)_

---

## Remaining Open Gaps

### Blocking (Business / Domain)

| Gap | Notes |
|-----|-------|
| **AUS is a data export stub** | `routes/aus.py` signs a JSON payload and POSTs to a webhook. No decision models, no risk scoring, no appetite rules, no bureau feeds (LexisNexis, ISO, CLUE). |
| **No underwriting logic** | No `underwriting/` module exists. No risk scoring, no premium calculation, no decline/refer/accept decision engine, no loss-ratio modeling. |

### Serious (Infrastructure / Architecture)

| Gap | Notes |
|-----|-------|
| **File storage is still DB blobs** | `documents.py` does `encrypt_bytes(raw)` and stores the result in the database column. No S3/MinIO integration exists anywhere in the codebase. Large files will bloat the DB and make backups painful. |
| **No document versioning** | ✅ **Fixed** — `document_versions` table added; `db_set_ocr_result()` inserts a version row on every OCR run; `GET /documents/{id}/versions` and `GET /documents/{id}/versions/{version_num}` endpoints added. |
| **No multi-tenancy** | No `tenant_id` column on any table. All data is in one shared namespace. Cannot be sold to two separate carriers without cross-tenant data risk. |
| **No Alembic migrations** | `alembic` is in `requirements.txt` but there is no `alembic.ini` and no `migrations/` directory. All schema changes are raw DDL strings in Python code — not versioned, not reversible. |
| **No SSO (SAML/OIDC)** | ✅ **Fixed** — OIDC Authorization Code flow implemented in `routes/sso.py`; `GET /auth/sso/login`, `/auth/sso/callback`, `/auth/sso/providers` endpoints; auto-provisions SSO users; `authlib>=1.3.0` added to `requirements.txt`. Configure via `OIDC_PROVIDER_URL`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET`, `OIDC_REDIRECT_URI`. |
| **Database is SQLite in local dev** | `docker-compose.yml` deploys PostgreSQL 16 correctly. However `database.py` defaults to SQLite (`DB_PATH`) when `DATABASE_URL` is not set. Local dev runs without PostgreSQL unless the env var is configured, so developers may test against a different engine than production. |

### Moderate (Correctness / Security)

| Gap | Notes |
|-----|-------|
| **Storage encryption disabled by default** | `STORAGE_ENCRYPTION_ENABLED` defaults to `0`. `encrypt_bytes()` is a no-op until this is set to `1` in production. File content sits as plaintext in the database. |
| **OpenTelemetry incomplete** | ✅ **Fixed** — `setup_telemetry()` in `observability_middleware.py` initializes `TracerProvider`; `ObservabilityMiddleware.dispatch()` wraps each request in a span with HTTP attributes; exports via OTLP gRPC when `OTEL_EXPORTER_OTLP_ENDPOINT` is set (Jaeger 1.35+ natively accepts OTLP). |
| **Custom Prometheus metrics missing** | ✅ **Fixed** — `server/app/metrics.py` defines `ocr_job_duration_seconds`, `extraction_confidence_score`, `workflow_execution_total`; wired into `tasks.py`, `pipeline.py`, and `routes/workflows.py`. |
| **ML model still not insurance-tuned** | `en_core_web_trf` is preferred but trained on general text. No insurance-domain fine-tuning done. Expected accuracy on ACORD forms, loss runs, and policy declarations: 40–60%. |
| **Dual OCR processing paths** | ✅ **Fixed** — `worker.py` now checks broker reachability at startup via `_celery_broker_reachable()`; self-exits when Celery is available (unless `WORKER_STANDALONE=1`). No more dual-processing race. |

---

## Newly Found Issues

Discovered by reading the actual source code.

### Fixed

| Issue | Location | Detail |
|-------|----------|--------|
| **~~ECDH key exchange fails on Firefox/Safari~~** ✅ | `client/src/utils/crypto.js` | `crypto.subtle.generateKey` called with `extractable: false` prevented public key export on non-Chrome browsers. Changed to `true`. |
| **~~Hardcoded `admin / Admin@123` at startup~~** ✅ | `main.py` | Replaced with `DEFAULT_ADMIN_USER` / `DEFAULT_ADMIN_PASS` env vars; falls back with an explicit printed warning in local dev only. |
| **~~Admin MFA forcibly disabled on every restart~~** ✅ | `main.py` | Removed the `elif "admin" in users: db_update_user_rbac("admin", mfa_enabled=False)` block entirely. |
| **~~CORS wildcard + credentials~~** ✅ | `main.py` | `allow_origins=["*"]` replaced with `ALLOWED_ORIGINS` env var; safe localhost defaults for dev. |
| **~~AUS API key in query parameter~~** ✅ | `routes/aus.py` | `export_document` now reads key from `Header(None, alias="X-API-Key")`. |
| **~~Rate limiter uses `hash(token)` across workers~~** ✅ | `rate_limiter.py` | Replaced with JWT decode → `payload["sub"]`; per-user limits now stable across all worker processes. |
| **~~AUS OCR preview always empty~~** ✅ | `routes/aus.py` | `_build_payload()` now calls `db_get_ocr_blob(doc_id)` instead of checking a filesystem path. |
| **~~`sqlcipher3-wheels` dead dependency~~** ✅ | `requirements.txt` | Removed; `_SQLCIPHER = False` is hardcoded and the package was never imported. |
| **~~Redis no AOF persistence~~** ✅ | `docker-compose.yml` | Redis command now includes `--appendonly yes --appendfsync everysec`. |
| **~~Flower UI no authentication~~** ✅ | `docker-compose.yml` | Flower command now includes `--basic_auth=${FLOWER_USER:-flower}:${FLOWER_PASSWORD:-changeme}`; `FLOWER_PASSWORD` must be set in production. |
| **~~No CI/CD pipeline~~** ✅ | `.github/workflows/ci.yml` | Created; runs `pytest` with live PostgreSQL + Redis services, and Vitest + ESLint on every push/PR. |

### Still Open — Critical

| Issue | Location | Detail |
|-------|----------|--------|
| **Storage encryption disabled by default** | `crypto.py` — `STORAGE_ENCRYPTION_ENABLED=0` | `encrypt_bytes()` is a no-op unless `STORAGE_ENCRYPTION_ENABLED=1` is set. All file content sits as plaintext in the database in every default deployment. Set this flag in production and document the key rotation procedure. |

---

## On "Automatic Underwriting" Specifically

The AUS module (`routes/aus.py`) is an **export adapter with an HMAC signature**, not an underwriting engine.

Real automated underwriting requires:
- Risk appetite rules per line of business
- Structured data intake (not raw OCR text)
- Integration with carrier rating engines or bureau APIs (LexisNexis, ISO ClaimSearch, CLUE)
- Refer / approve / decline with reason codes
- State regulatory compliance rules
- Human-in-the-loop queue for edge cases

**None of that exists.** The `underwriting/` module does not exist in the codebase.

---

## Bottom Line

The **infrastructure layer** is solid: Celery + Redis (with AOF persistence) + PostgreSQL + audit log + rate limiting + structured logging + CI/CD pipeline are all real and working. OCR document-processing is ~75% production-ready.

The **application correctness layer** is now clean: CORS fixed, admin credentials secured, MFA no longer sabotaged on restart, rate limiter works across workers, AUS export populates OCR preview correctly, API key no longer leaks into logs.

The **one remaining correctness gap** is storage encryption: `STORAGE_ENCRYPTION_ENABLED` must be set to `1` in production — it defaults to off.

The **architectural gaps** remain: no object storage, no Alembic migrations, no multi-tenancy.

The **underwriting domain** remains at ~5% — the scaffold is there, the engine is not.

---

## Recommended Next Steps (Priority Order)

**All security and correctness items are resolved. Remaining work is architectural and domain-level.**

#### ✅ Done
1. ~~Admin MFA re-disable removed~~ — `elif` block deleted from `main.py`.
2. ~~Hardcoded `Admin@123`~~ — replaced with `DEFAULT_ADMIN_USER` / `DEFAULT_ADMIN_PASS` env vars.
3. ~~CORS wildcard~~ — `ALLOWED_ORIGINS` env var; safe localhost defaults for dev.
4. ~~Rate limiter `hash(token)`~~ — now uses JWT `sub` claim; stable across all workers.
5. ~~AUS OCR preview always empty~~ — `_build_payload()` now calls `db_get_ocr_blob(doc_id)`.
6. ~~AUS API key in query param~~ — `Header(None, alias="X-API-Key")` in `export_document`.
7. ~~`sqlcipher3-wheels` dead dep~~ — removed from `requirements.txt`.
8. ~~Redis no AOF persistence~~ — `--appendonly yes --appendfsync everysec` in `docker-compose.yml`.
9. ~~Flower no authentication~~ — `--basic_auth` flag added; set `FLOWER_PASSWORD` in production.
10. ~~No CI/CD~~ — `.github/workflows/ci.yml` runs pytest + Vitest + ESLint on every PR.
11. ~~ECDH key exchange (Firefox/Safari)~~ — `extractable: false` → `true` in `crypto.js`.
15. ~~Add document versioning~~ — `document_versions` table + version history endpoints; `db_set_ocr_result()` inserts a version on every run.
18. ~~Complete OpenTelemetry wiring~~ — `setup_telemetry()` + per-request spans in middleware; OTLP gRPC export when `OTEL_EXPORTER_OTLP_ENDPOINT` is set.
19. ~~Add custom Prometheus metrics~~ — `server/app/metrics.py`; `ocr_job_duration_seconds` in `tasks.py`, `extraction_confidence_score` in `pipeline.py`, `workflow_execution_total` in `routes/workflows.py`.
20. ~~Resolve dual OCR processing paths~~ — `worker.py` now calls `_celery_broker_reachable()` at startup and self-exits when Celery is available; set `WORKER_STANDALONE=1` to override.
21. ~~Add SSO (SAML/OIDC)~~ — OIDC Authorization Code flow in `routes/sso.py`; frontend `/sso-callback` page + SSO button on Login; auto-provisions SSO users; configure via `OIDC_PROVIDER_URL` / `OIDC_CLIENT_ID` / `OIDC_CLIENT_SECRET` / `OIDC_REDIRECT_URI`.

#### Open — Priority Order
12. ~~**Enable storage encryption**~~ — `STORAGE_ENCRYPTION_ENABLED=1` required in `docker-compose.yml` production env; `STORAGE_ENCRYPTION_KEY` is a required secret (`${STORAGE_ENCRYPTION_KEY:?...}`); startup warning printed in `crypto.py` when disabled; key generation instructions included in warning.
13. ~~**Configure Alembic**~~ — `server/alembic.ini` + `server/migrations/env.py` (dual SQLite/PostgreSQL, `render_as_batch=True`); two revisions: `0001_initial_schema` (full 12-table DDL) and `0002_object_storage_column` (`storage_key` column); `server/Dockerfile` runs `alembic upgrade head` before uvicorn at startup.
14. ~~**Implement object storage**~~ — `server/app/storage.py` rewritten with boto3 S3/MinIO abstraction (`put_document`, `get_document`, `delete_document_object`); `storage_key` column in `documents` table (migration `0002`); `documents.py` routes encrypt-then-store / fetch-then-decrypt; MinIO service added to `docker-compose.yml` with `minio_data` volume; `boto3>=1.34.0` in `requirements.txt`.
16. ~~Add multi-tenancy~~ — `tenant_id` column on all data tables (DDL + migration in `database.py`); `tenants` table with CRUD in `tenants.py`; JWT tokens embed `tenant_id`; all route handlers inject `tenant_id` via `Depends(require_tenant_id)`; all DB functions accept `tenant_id: str = "default"` for backward compatibility; `init_tenants()` called at startup to ensure the default tenant exists. PostgreSQL RLS can be layered on top for defence-in-depth.
17. ~~**Build underwriting decision engine**~~ — `server/app/underwriting/` module: `models.py` (Pydantic request/response + `Decision` enum), `scoring.py` (6-factor weighted risk score), `rules.py` (appetite rules engine with 7 default rules — decline/refer overrides + score penalties), `bureau.py` (LexisNexis / ISO ClaimSearch / CLUE stubs, key-gated), `engine.py` (full pipeline orchestrator with premium indication). FastAPI routes in `routes/underwriting.py`: `POST /underwriting/evaluate`, appetite-rules CRUD. Wired into `main.py`.

---

## Detailed Implementation Suggestions

The items below correspond to open next steps 13–21.

---

### 1. Object Storage for Document Files

**Problem:** `documents.py` calls `encrypt_bytes(raw)` and stores the blob in the database column. Large files bloat the DB, inflate backups, and make streaming impossible.

**What to do:**
- Add MinIO (`minio/minio` Docker image) for local/dev — it is S3-compatible so the same code works in production.
- Keep the current encryption: call `encrypt_bytes()` before uploading; store only the S3 object key + IV in the `documents` row.
- Replace `db_get_file_data()` / `db_insert_document(..., encrypted_blob)` with `storage_client.get_object(key)` / `storage_client.put_object(key, data)`.
- Stream large files using boto3 multipart upload for files > 5 MB.

**Packages to add:**
```
boto3>=1.34.0
```

**Effort estimate:** ~2 days.

---

### 2. Alembic Schema Migrations

**Problem:** All schema changes are raw DDL strings in Python. There is no `alembic.ini`, no `migrations/` directory. Any schema change requires manual coordination and has no rollback.

**What to do:**
```bash
cd server
alembic init migrations
```
- Point `alembic.ini` at `DATABASE_URL`.
- Convert each `CREATE TABLE IF NOT EXISTS` block in `database.py` into a versioned `upgrade()` / `downgrade()` migration script.
- Run `alembic upgrade head` in the Docker entrypoint before starting uvicorn.

**Effort estimate:** ~1 day.

---

### 3. Multi-Tenancy

**Problem:** No `tenant_id` on any table. All carriers share one namespace.

**What to do:**
- Add `tenant_id UUID NOT NULL` to every table: `documents`, `schemas`, `rules`, `workflows`, `users`, `audit_log`.
- Create a `tenants` table with plan/feature flags.
- Enforce at the DB query layer — add `tenant_id = current_tenant()` to every `SELECT`, `UPDATE`, `DELETE`.
- Extract `tenant_id` from the JWT and inject via a FastAPI dependency.
- Add PostgreSQL Row-Level Security as a second layer:
  ```sql
  ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
  CREATE POLICY tenant_isolation ON documents
      USING (tenant_id = current_setting('app.current_tenant')::uuid);
  ```

**Effort estimate:** ~5–8 days (touches every DB query).

---

### 4. Document Versioning

**Problem:** Re-processing a document silently overwrites `ocr_text` in the `documents` row. Regulators and E&O auditors will ask for the original.

**What to do:**
- Add a `document_versions` table:
  ```sql
  CREATE TABLE document_versions (
      version_id    TEXT PRIMARY KEY,
      document_id   TEXT NOT NULL REFERENCES documents(id),
      version_num   INTEGER NOT NULL,
      created_at    TEXT NOT NULL,
      created_by    TEXT NOT NULL,
      ocr_text_key  TEXT,
      extract_data  TEXT,
      change_reason TEXT
  );
  ```
- On every re-process, insert a new version row rather than updating the `documents` row.
- Expose `GET /documents/{id}/versions` and `GET /documents/{id}/versions/{n}`.

**Effort estimate:** ~2 days.

---

### 5. Automated Underwriting Decision Engine

**Problem:** `routes/aus.py` signs a JSON payload and POSTs it to a webhook. That is a data export, not underwriting.

**What to build:**

**a) Risk Scoring Engine** — `server/app/underwriting/` module.
- Define `RiskScore(score: float, tier: str, factors: list)`.
- Score inputs: extracted fields (insured, coverage amount, loss history, entity type, years in business).
- Extend the existing rule engine with numeric scoring functions (weighted additive model to start).

**b) Decision Engine** — `DecisionEngine.evaluate(risk_score, product, state) → Decision`
- `Decision = { action: "approve"|"refer"|"decline", reason_codes: [...], conditions: [...] }`.
- Load appetite rules from DB (per carrier, per line of business, per state).
- Refer queue: if `action == "refer"`, insert into a `referrals` table and notify an underwriter.

**c) Bureau Data Integration (future)**
- LexisNexis, ISO ClaimSearch, CLUE via their REST APIs.
- Async enrichment step in the workflow: after OCR extraction, call bureau APIs, then run the decision engine.

**d) Regulatory Compliance**
- Store state-specific filing rules (minimum coverage requirements, rate filing rules per US state).

**Effort estimate:** Core decision engine ~2–3 weeks. Bureau integrations ~1–2 weeks each. State rules ~ongoing.

---

### 6. Upgrade ML Model for Insurance Documents

**Problem:** `en_core_web_trf` is trained on general text (OntoNotes). Accuracy on ACORD 25, ACORD 126, loss runs, and policy declarations will be 40–60%.

**What to do (short term):**
- Add domain-specific regex patterns to `extractor.py` for high-value fields: policy numbers, NAIC codes, EIN/FEIN, ISO form numbers, effective/expiration dates.

**What to do (medium term):**
- Use the existing `ModelTrainer` (`model_trainer.py`) to fine-tune NER on labelled insurance documents.
- Collect ground-truth labels via the accuracy dashboard — 500–1,000 labelled documents per doc type is sufficient.
- Consider `LayoutLM` or `Donut` (document-understanding transformers that use text + spatial position) for structured forms.

**Effort estimate:** Short-term regex ~1 day. Custom model training ~2–4 weeks of data collection + iteration.

---

### 7. Complete Observability — OpenTelemetry + Custom Metrics

**What is already working:** `structlog` JSON logging, `ObservabilityMiddleware` request tracking, `prometheus-fastapi-instrumentator` HTTP metrics on `/metrics`. All packages (`opentelemetry-sdk`, `opentelemetry-instrumentation-fastapi`, `opentelemetry-exporter-otlp-proto-grpc`) are installed.

**What is missing:**
- No spans are created anywhere. `observability_middleware.py` uses only structlog, not the OTel SDK.
- Custom Prometheus metrics (`ocr_job_duration_seconds`, `extraction_confidence_score`, `workflow_execution_total`) are not instrumented.

**What to do:**
- In `observability_middleware.py`, initialise a `TracerProvider` and wrap each request in a span.
- In `tasks.py`, start a child span around the OCR call and record `ocr_job_duration_seconds`.
- In `pipeline.py`, record `extraction_confidence_score` as a Prometheus histogram.
- Export traces to Jaeger (local dev via `docker-compose.dev.yml`) or any OTLP-compatible collector in production.

**Effort estimate:** ~1–2 days.

---

## Current Technology Stack

| Layer | Current State |
|-------|--------------|
| Database | PostgreSQL 16 deployed via `docker-compose.yml`; SQLite fallback when `DATABASE_URL` unset (local dev gap) |
| File storage | DB blobs — **needs object storage** |
| Task queue | Celery 5 + Redis 7 (working) |
| Schema migrations | Raw DDL strings — **needs Alembic** |
| Session state | Redis with in-process fallback (working) |
| OCR engine | Tesseract |
| NLP model | `en_core_web_trf` preferred, `en_core_web_sm` fallback — not insurance-tuned |
| Underwriting | Data export stub — **engine not built** |
| Observability | structlog + Prometheus metrics (`ocr_job_duration_seconds`, `extraction_confidence_score`, `workflow_execution_total`) + OpenTelemetry tracing (`OTEL_EXPORTER_OTLP_ENDPOINT`) ✅ |
| Auth | JWT + TOTP MFA + RBAC + OIDC SSO (`routes/sso.py`) — configure via `OIDC_PROVIDER_URL` env vars ✅ |
| Deployment | Docker Compose (working) — CI/CD via GitHub Actions ✅ — no Kubernetes |
| Client key exchange | ECDH P-256 — extractable bug fixed ✅ |
| Default credentials | Env-var driven (`DEFAULT_ADMIN_USER` / `DEFAULT_ADMIN_PASS`) ✅ |
| CORS | `ALLOWED_ORIGINS` env var ✅ |
| Rate limiting | JWT `sub` claim key — stable across workers ✅ |
| Redis persistence | AOF enabled (`--appendonly yes`) ✅ |
| Flower auth | `--basic_auth` flag — set `FLOWER_PASSWORD` in prod ✅ |
| CI/CD | `.github/workflows/ci.yml` — pytest + Vitest + ESLint ✅ |
