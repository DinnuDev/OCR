# Enterprise OCR + Automated Underwriting — Readiness Review

_Reviewed: May 13, 2026 — updated with deep code analysis_

---

## What's Actually Built (Verified Against Code)

**OCR Pipeline** — Tesseract-backed, handles PDF/image/Office/TIFF. `run_ocr_task` dispatches via Celery. Functional and real.

**Post-processing** — Schema-driven extraction (`extractor.py`), regex + spaCy NER ensemble (`ml_extractor.py`), normalizer, classifier, validator, confidence scoring (`pipeline.py`). Genuinely well-designed.

**Security layer** — ECDH P-256 session keys, JWT + TOTP MFA, RBAC, bcrypt. Column encryption exists but is **disabled by default** (`STORAGE_ENCRYPTION_ENABLED=0`). See new issues below.

**Rule Engine** — Configurable rules with conflict resolution (`rules/conflict.py`) and a visual builder UI. Real capability.

**Workflow Engine** — Node/edge graph execution (`workflows/engine.py`), step tracing, resume-from-failure. Solid.

**ML feedback loop** — Accuracy tracking DB (`accuracy.py`), training data generation, custom spaCy NER trainer (`model_trainer.py`). `en_core_web_trf` is now preferred via `_model_candidates()` with fallback chain.

**AUS Integration** — HMAC-signed export + webhook push. This is a data export adapter, not an underwriting engine.

**Task Queue** — `celery_app.py` + `tasks.py` with Redis broker, `docker-compose.yml` runs `celery_worker --concurrency=4`, Flower on port 5555.

**Audit Log** — `AuditLogMiddleware` appends every POST/PUT/PATCH/DELETE; `db_insert_audit_log()` for explicit sensitive reads; append-only table initialized at startup.

**Rate Limiting** — `slowapi` with Redis backend; per-user JWT-based keys; per-endpoint decorators on upload and auth routes.

**Observability** — `structlog` JSON logging (`logging_config.py`), `ObservabilityMiddleware` for request tracking, `prometheus-fastapi-instrumentator` exposes `/metrics`.

---

## Overall Rating: ~45–50% of Enterprise-Grade

_(Infrastructure layer is solid. Application-level correctness and the underwriting domain are still largely absent.)_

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
| **No document versioning** | No `document_versions` table. Re-processing silently overwrites `ocr_text` in the `documents` row. No `GET /documents/{id}/versions` endpoint. |
| **No multi-tenancy** | No `tenant_id` column on any table. All data is in one shared namespace. Cannot be sold to two separate carriers without cross-tenant data risk. |
| **No Alembic migrations** | `alembic` is in `requirements.txt` but there is no `alembic.ini` and no `migrations/` directory. All schema changes are raw DDL strings in Python code — not versioned, not reversible. |
| **No CI/CD pipeline** | No `.github/workflows/` directory. No automated test runs on push, no deployment pipeline. |
| **No SSO (SAML/OIDC)** | Auth is JWT + TOTP only. Enterprise carriers require SAML 2.0 or OIDC federation with their identity providers. |

### Moderate (Correctness / Security)

| Gap | Notes |
|-----|-------|
| **OpenTelemetry incomplete** | `opentelemetry-sdk` is installed but no spans are created in the code. `observability_middleware.py` only uses structlog. There are no distributed traces. |
| **Custom Prometheus metrics missing** | `prometheus-fastapi-instrumentator` exposes HTTP request metrics but none of the planned custom metrics (`ocr_job_duration_seconds`, `extraction_confidence_score`, `workflow_execution_total`) are implemented. |
| **ML model still not insurance-tuned** | `en_core_web_trf` is now preferred (improvement), but it is still trained on general text. No insurance-domain fine-tuning has been done. Accuracy on ACORD forms, loss runs, and policy declarations will be 40–60%. |
| **Redis has no persistence** | `docker-compose.yml` starts Redis without `--appendonly yes`. Session keys, rate-limit counters, and the Celery queue are lost on Redis restart. |
| **Flower UI has no authentication** | Port 5555 is exposed in `docker-compose.yml` with no `--basic_auth` or token configured. Anyone with network access can view all task history and worker state. |
| **Dual OCR processing paths** | `worker.py` polls `ocr_jobs` directly AND `tasks.py` processes via Celery. Both paths are active. If both are running, a race condition can cause a job to be processed twice (even with `db_claim_next_job`). |

---

## Newly Found Issues (Not in Original Review)

These were discovered by reading the actual source code.

### Critical Security

| Issue | Location | Detail |
|-------|----------|--------|
| **Hardcoded default credentials created at startup** | `main.py` lines ~195–215 | On first run the server creates `admin / Admin@123` with MFA disabled. This is not just a removed script — it runs every time the server starts on a fresh DB. Any deployment that does not immediately change the password is compromised. Fix: require credentials to be supplied via environment variables; never hard-code. |
| **CORS wildcard + credentials — invalid combination** | `main.py` lines ~121–127 | `allow_origins=["*"]` combined with `allow_credentials=True` is rejected by all browsers per the CORS spec. In practice this means authenticated cross-origin requests silently fail, providing no protection and confusing debugging. Fix: set `allow_origins` to an explicit list of allowed origins from an environment variable. |
| **Storage encryption is disabled by default** | `crypto.py` — `STORAGE_ENCRYPTION_ENABLED=0` | The review says "AES-256-GCM column encryption." In code, `encrypt_bytes()` is a no-op unless `STORAGE_ENCRYPTION_ENABLED=1` is explicitly set. File blobs sit in the database as plaintext unless this flag is set. |
| **AUS API key sent via query parameter** | `routes/aus.py` — `export_document(x_api_key=...)` | API keys in URLs are logged by every proxy, load balancer, and web server. Fix: accept the key only via the `Authorization` or a custom `X-API-Key` header. |

### Serious Security / Correctness

| Issue | Location | Detail |
|-------|----------|--------|
| **Rate limiter uses `hash(token)` — broken across workers** | `rate_limiter.py` line ~55 | Python's built-in `hash()` is randomized per-process via `PYTHONHASHSEED`. The same token produces a different key in each worker process, making per-user rate limits completely ineffective under multi-worker deployments. Fix: decode the JWT and use `payload["sub"]` as the key directly. |
| **AUS OCR preview always empty** | `routes/aus.py` — `_build_payload()` | `result_path(doc_id)` returns a filesystem path (`server/results/<id>.txt`). OCR text is now stored in the database, not on disk. `rp.exists()` is always `False`, so `ocr_text_preview` is always `""` in every AUS export. |
| **`sqlcipher3-wheels` dead dependency** | `requirements.txt` | `database.py` sets `_SQLCIPHER = False` unconditionally. The `sqlcipher3-wheels` package is never imported but is listed as a requirement, adding build time and potential C-extension compilation failures on some platforms. Remove it. |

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

The **infrastructure layer** is now genuinely solid: Celery + Redis + PostgreSQL + audit log + rate limiting + structured logging are all real and working. That moves the OCR document-processing side from ~60% to ~75% production-ready.

The **application correctness layer** has gaps: CORS is mis-configured, storage encryption is off, the AUS export breaks silently, and the rate limiter is ineffective under multiple workers.

The **underwriting domain** remains at ~5% — the scaffold is there, the engine is not.

---

## Recommended Next Steps (Priority Order)

1. **Fix hardcoded `Admin@123` default** — require `DEFAULT_ADMIN_USER` / `DEFAULT_ADMIN_PASS` env vars; abort startup if unset in production.
2. **Fix CORS** — replace `allow_origins=["*"]` with an `ALLOWED_ORIGINS` env var list.
3. **Enable storage encryption** — set `STORAGE_ENCRYPTION_ENABLED=1` in production and document the key rotation procedure.
4. **Fix rate limiter** — decode JWT and use `payload["sub"]` as the per-user key.
5. **Fix AUS OCR preview** — read OCR text from `db_get_ocr_blob()` instead of filesystem.
6. **Remove `sqlcipher3-wheels`** from `requirements.txt`.
7. **Enable Redis AOF persistence** — add `--appendonly yes` to the Redis command in `docker-compose.yml`.
8. **Add Flower authentication** — set `FLOWER_BASIC_AUTH` in docker-compose.
9. **Configure Alembic** — run `alembic init migrations` and convert the DDL strings to versioned migration scripts.
10. **Add CI/CD** — GitHub Actions: run `pytest` + `npm test` on every PR; block merge on failure.
11. **Implement object storage** — replace DB blobs with MinIO (dev) / S3 (prod); store only the object key in the DB row.
12. **Add document versioning** — `document_versions` table; `GET /documents/{id}/versions`.
13. **Add multi-tenancy** — `tenant_id` on every table + PostgreSQL Row-Level Security.
14. **Build underwriting decision engine** — risk scoring, appetite rules, refer/approve/decline, bureau API integrations.

---

## Detailed Implementation Suggestions

---

### 1. Replace SQLite with PostgreSQL

**Problem:** SQLite serializes all writes. A handful of concurrent OCR jobs will cause lock contention and timeouts. It also cannot be shared across multiple server processes or containers.

**What to do:**
- Add `asyncpg` + `SQLAlchemy 2.x` (async ORM) or use `databases` library with raw SQL kept close to the current style.
- Replace `get_db()` context manager with an async session factory backed by a connection pool (`pool_size=10`, `max_overflow=20`).
- Use `Alembic` for schema migrations — run `alembic init` and convert your `_DDL` string into migration scripts so schema changes are versioned and reversible.
- Keep the column-level AES-256-GCM encryption exactly as-is; it is database-agnostic.

**Packages to add:**
```
asyncpg>=0.29.0
SQLAlchemy>=2.0.0
alembic>=1.13.0
```

**Effort estimate:** ~3–5 days (mostly mechanical translation of queries).

---

### 2. Replace BackgroundTask with Celery + Redis

**Problem:** FastAPI `BackgroundTask` runs in the same process/thread pool as the HTTP server. One slow PDF will block other requests. There is no retry logic, no visibility, and no way to distribute work across machines.

**What to do:**
- Stand up a Redis instance (Docker: `redis:7-alpine`).
- Add `celery[redis]` to `requirements.txt`.
- Create `server/celery_app.py` with broker/backend pointing at Redis.
- Move `run_ocr_background()` in `tasks.py` into a `@celery.task(bind=True, max_retries=3)` decorated function.
- In the upload route, replace `BackgroundTasks.add_task(...)` with `run_ocr_task.delay(file_id, job_id, lang)`.
- Run at least 2 worker processes: `celery -A celery_app worker --concurrency=4 -Q ocr`.
- Add `flower` for real-time task monitoring UI (optional but useful during development).

**Packages to add:**
```
celery[redis]>=5.3.0
redis>=5.0.0
flower>=2.0.0   # optional monitoring
```

**Effort estimate:** ~2–3 days.

---

### 3. Object Storage for Document Files

**Problem:** Storing file blobs in SQLite/PostgreSQL rows forces the DB to handle large binary payloads, inflates backup size, and makes streaming impossible.

**What to do:**
- Integrate `boto3` (AWS S3 / MinIO) or `azure-storage-blob` depending on your cloud target.
- For local/dev use MinIO (`minio/minio` Docker image) — it is S3-compatible so the same code works in production.
- Keep the current encryption: encrypt the bytes with AES-256-GCM **before** uploading; store only the S3 object key + IV in the database row.
- Replace `db_get_file_data()` / `db_store_file_data()` with `storage_client.get_object(key)` / `storage_client.put_object(key, data)`.
- Stream large files using `boto3` multipart upload for files > 5 MB.

**Packages to add:**
```
boto3>=1.34.0          # S3 / MinIO
minio>=7.2.0           # alternative MinIO client
```

**Effort estimate:** ~2 days.

---

### 4. Immutable Audit Log

**Problem:** Any SOC 2, HIPAA, or GLBA audit will ask: who accessed what, when, and what changed? There is currently no answer.

**What to do:**
- Add an `audit_log` table in PostgreSQL:
  ```sql
  CREATE TABLE audit_log (
      id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      timestamp   TIMESTAMPTZ NOT NULL DEFAULT now(),
      user_id     TEXT NOT NULL,
      username    TEXT NOT NULL,
      action      TEXT NOT NULL,       -- e.g. DOCUMENT_VIEW, RULE_UPDATE
      resource    TEXT NOT NULL,       -- e.g. documents/{id}
      ip_address  TEXT,
      request_id  TEXT,
      old_value   JSONB,
      new_value   JSONB
  );
  ```
- Make it **append-only**: no `UPDATE` or `DELETE` permissions for the app DB user on this table. Use a separate write-only DB role.
- Add a FastAPI middleware (`audit_middleware.py`) that logs every mutating request (`POST`, `PUT`, `PATCH`, `DELETE`) automatically.
- For sensitive reads (document download, OCR text view), add explicit `audit_log` inserts in the route handlers.
- Ship logs to an external SIEM (Splunk, Datadog, ELK) via a log forwarder — never let the application be the only copy.

**Effort estimate:** ~2–3 days.

---

### 5. API Rate Limiting & Throttling

**Problem:** A single authenticated user (or a compromised token) can flood OCR jobs, exhaust memory, and deny service to everyone else.

**What to do:**
- Add `slowapi` (a Starlette/FastAPI-native limiter built on `limits` + Redis):
  ```python
  from slowapi import Limiter
  from slowapi.util import get_remote_address
  limiter = Limiter(key_func=get_remote_address, storage_uri="redis://localhost:6379")
  ```
- Apply per-endpoint decorators:
  - Upload: `@limiter.limit("10/minute")` — expensive OCR jobs
  - Auth login: `@limiter.limit("5/minute")` — brute-force protection
  - Read endpoints: `@limiter.limit("200/minute")`
- Use per-user keys (JWT `sub` claim) rather than IP for authenticated routes to avoid penalizing users behind NAT.

**Packages to add:**
```
slowapi>=0.1.9
```

**Effort estimate:** ~0.5 days.

---

### 6. Observability (Logging, Metrics, Tracing)

**Problem:** When something breaks in production you have no structured logs, no latency histograms, and no distributed trace to follow a request through OCR → post-processing → workflow.

**What to do:**

**Structured logging:**
- Replace `print(...)` calls with `structlog` or Python's `logging` with a JSON formatter.
- Every log line should include: `request_id`, `user_id`, `document_id`, `duration_ms`, `level`.
- Ship to ELK (Elasticsearch + Logstash + Kibana) or Datadog via a log drain.

**Metrics:**
- Add `prometheus-fastapi-instrumentator` — one line exposes `/metrics` with request counts, latency histograms, and error rates.
- Add custom metrics: `ocr_job_duration_seconds`, `extraction_confidence_score`, `workflow_execution_total`.

**Distributed tracing:**
- Add `opentelemetry-sdk` + `opentelemetry-instrumentation-fastapi`.
- Export traces to Jaeger (local dev) or Datadog APM / AWS X-Ray (production).
- Propagate `traceparent` headers so a Vite → FastAPI → Celery → DB trace is one unified view.

---

## Detailed Implementation Suggestions (Remaining Open Items)

---

### 1. Object Storage for Document Files

**Problem:** `documents.py` does `encrypt_bytes(raw)` and stores the blob directly in the database column. Large files bloat the DB, inflate backups, and make streaming impossible.

**What to do:**
- Add MinIO (`minio/minio` Docker image) for local/dev — it is S3-compatible so the same code works in production.
- Keep the current encryption: call `encrypt_bytes()` before uploading; store only the S3 object key + IV in the `documents` row.
- Replace `db_get_file_data()` / `db_insert_document(..., encrypted_blob)` with `storage_client.get_object(key)` / `storage_client.put_object(key, data)`.
- Stream large files using boto3 multipart upload for files > 5 MB.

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

**Problem:** Even with `en_core_web_trf` as the preferred model, it is trained on general text (OntoNotes). Accuracy on ACORD 25, ACORD 126, loss runs, and policy declarations will be 40–60%.

**What to do (short term):**
- Add domain-specific regex patterns to `extractor.py` for high-value fields: policy numbers, NAIC codes, EIN/FEIN, ISO form numbers, effective/expiration dates.

**What to do (medium term):**
- Use the existing `ModelTrainer` (`model_trainer.py`) to fine-tune NER on labelled insurance documents.
- Collect ground-truth labels via the correction UI (accuracy dashboard) — 500–1000 labelled documents per doc type is sufficient.
- Consider `LayoutLM` or `Donut` (document-understanding transformers that use text + spatial position) for structured forms.

**Effort estimate:** Short-term regex ~1 day. Custom model training ~2–4 weeks of data collection + iteration.

---

## Current Technology Stack

| Layer | Current State |
|-------|--------------|
| Database | SQLite (default) / PostgreSQL 16 (via `DATABASE_URL`) |
| File storage | DB blobs — **needs object storage** |
| Task queue | Celery 5 + Redis 7 (working) |
| Schema migrations | Raw DDL strings — **needs Alembic** |
| Session state | Redis with in-process fallback (working) |
| OCR engine | Tesseract |
| NLP model | `en_core_web_trf` preferred, `en_core_web_sm` fallback — not insurance-tuned |
| Underwriting | Data export stub — **engine not built** |
| Observability | structlog + Prometheus HTTP metrics — OpenTelemetry tracing incomplete |
| Auth | JWT + TOTP MFA + RBAC — SSO not implemented |
| Deployment | Docker Compose (working) — no Kubernetes, no CI/CD |
