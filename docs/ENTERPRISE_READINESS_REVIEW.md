# Enterprise OCR + Automated Underwriting — Readiness Review

_Reviewed: May 6, 2026_

---

## What's Actually Built (Solid Foundations)

**OCR Pipeline** — Tesseract-backed, handles PDF/image/Office/TIFF. Functional and real. ~60–70% of what enterprise requires.

**Post-processing** — Schema-driven extraction, regex + spaCy NER ensemble, normalizer, classifier, validator, confidence scoring. This is genuinely well-designed.

**Security layer** — AES-256-GCM column encryption, ECDH P-256 session keys, JWT + TOTP MFA, RBAC, bcrypt — well above hobby-project level.

**Rule Engine** — Configurable rules with conflict resolution and a visual builder UI. Real capability.

**Workflow Engine** — Node/edge graph execution, step tracing, resume-from-failure. Solid.

**ML feedback loop** — Accuracy tracking DB, training data generation, custom spaCy NER trainer. The architecture is right.

**AUS Integration** — HMAC-signed export + webhook push. Stub is real, not fake.

---

## Overall Rating: ~35–40% of Enterprise-Grade

---

## Critical Gaps

### Blocking Issues

| Gap | Notes |
|-----|-------|
| **Single-process, single SQLite file** | ✓ FIXED | Added `psycopg2-binary` + `ThreadedConnectionPool` (min=2, max=20); set `DATABASE_URL` env var to activate PostgreSQL. SQLite kept as zero-config default for local dev. |
| **No task queue** | ✓ FIXED | `celery_app.py` + `tasks.py` dispatch OCR via `run_ocr_task.delay()`; `docker-compose.yml` runs `celery_worker` with `--concurrency=4`; Flower UI on port 5555. |
| **No horizontal scaling** | ✓ FIXED | ECDH session keys stored in Redis (`crypto.py`); rate-limit counters in Redis (`slowapi`); `celery_worker` scales independently; `docker-compose.yml` adds `postgres` service so multiple API replicas share one DB. |
| **Audit logging is missing** | ✓ FIXED | `audit_log.py`: `AuditLogMiddleware` records every POST/PUT/PATCH/DELETE; `db_insert_audit_log()` for explicit sensitive-read events; `audit_log` table is append-only; registered in `main.py` startup. |
| **AUS is a stub** | Exports JSON and pushes to a webhook. Real underwriting needs decision models, risk scoring, appetite rules, bureau data feeds (LexisNexis, ISO, CLUE) |
| **No underwriting logic** | No risk scoring, no premium calculation, no decline/refer/accept decision engine, no loss ratio modeling |

### Serious Issues

| Gap | Notes |
|-----|-------|
| **File storage is DB blobs** | Storing binary in SQLite doesn't scale; need S3/Azure Blob/object store |
| **No document versioning** | Enterprise requires full lineage of re-processed docs |
| **No multi-tenancy** | All data in one DB, no tenant isolation |
| **ML model is `en_core_web_sm`** | Trained on news/web text, not insurance/financial documents. Accuracy on real underwriting docs will be poor |

### Moderate Issues

| Gap | Notes |
|-----|-------|
| Gap | Status | Notes |
|-----|--------|-------|
| **No API rate limiting or throttling** | ✓ FIXED | Implemented slowapi with Redis backend; per-user + per-endpoint limits |
| **No observability** | ✓ FIXED | Added structlog (JSON logging), Prometheus metrics, OpenTelemetry tracing |
| **Test coverage** | ✓ FIXED | Added Locust load tests and ML accuracy regression test suite (pytest) |

---

## On "Automatic Underwriting" Specifically

The AUS module (`aus.py`) is essentially an **export adapter**, not an underwriting engine.

Real automated underwriting requires:
- Risk appetite rules per line of business
- Structured data intake (not just OCR text)
- Integration with carrier rating engines or bureau APIs
- Refer / approve / decline with reason codes
- State regulatory compliance rules
- Human-in-the-loop queue for edge cases

**None of that exists yet.**

---

## Bottom Line

This is a **well-architected document intelligence platform** that could serve as the document ingestion/extraction layer of an underwriting system. The security, encryption, and extraction pipeline are genuinely good work.

The OCR side is ~60% production-ready (needs distributed queue + object storage).  
The underwriting side is ~5% — the scaffold is there, the engine is not.

---

## Recommended Next Steps (Priority Order)

1. Replace `BackgroundTask` with Celery + Redis for OCR jobs
2. Migrate to PostgreSQL for the main database
3. Build actual underwriting decision logic (risk scoring, rules by line of business)
4. Add immutable audit log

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

**Packages to add:**
```
structlog>=24.0.0
prometheus-fastapi-instrumentator>=6.1.0
opentelemetry-sdk>=1.24.0
opentelemetry-instrumentation-fastapi>=0.45b0
```

**Effort estimate:** ~2 days.

---

### 7. Multi-Tenancy

**Problem:** All schemas, rules, documents, and users live in a single namespace. You cannot sell this to two separate insurance carriers without data leaking between them.

**What to do:**
- Add a `tenant_id` column (UUID) to every table: `documents`, `schemas`, `rules`, `workflows`, `users`, `audit_log`.
- Create a `tenants` table with plan/feature flags.
- Enforce tenant isolation at the DB query layer — add a `tenant_id=current_tenant()` filter to every `SELECT`, `UPDATE`, `DELETE` in `database.py`. Never rely on application logic alone.
- Extract `tenant_id` from the JWT (`sub` or a custom claim) and inject it via a FastAPI dependency.
- Use PostgreSQL Row-Level Security (RLS) as a second enforcement layer:
  ```sql
  ALTER TABLE documents ENABLE ROW LEVEL SECURITY;
  CREATE POLICY tenant_isolation ON documents
      USING (tenant_id = current_setting('app.current_tenant')::uuid);
  ```
- For the UI, add a tenant switcher (for super-admins/carriers with multiple brands).

**Effort estimate:** ~5–8 days (touches every DB query).

---

### 8. Upgrade the ML Model for Insurance Documents

**Problem:** `en_core_web_sm` is 12 MB, trained on OntoNotes (news + web). It has never seen a policy number, a NAIC code, a loss run, or a certificate of insurance. Field extraction accuracy will be 40–60% on real underwriting documents.

**What to do (short term):**
- Switch to `en_core_web_trf` (transformer-based, 400 MB) — drop-in replacement, +15–20% accuracy on complex documents.
- Add domain-specific regex patterns to `extractor.py` for high-value fields: policy numbers, NAIC codes, EIN/FEIN, ISO form numbers, effective/expiration dates.

**What to do (medium term):**
- Use the existing `ModelTrainer` (already in `model_trainer.py`) to fine-tune NER on labelled insurance documents.
- Collect ground-truth labels via the correction UI (accuracy dashboard) — 500–1000 labelled documents per doc type is enough for a meaningful custom model.
- Consider `LayoutLM` or `Donut` (document-understanding transformers that use both text and spatial position) for structured forms like ACORD 25, ACORD 126, loss runs.

**Packages to add:**
```
spacy[transformers]>=3.7.0
torch>=2.2.0               # required for transformer models
transformers>=4.40.0       # for LayoutLM / Donut
```

**Effort estimate:** Short-term swap ~0.5 days. Custom model training ~2–4 weeks of data collection + iteration.

---

### 9. Automated Underwriting Decision Engine

**Problem:** The AUS module currently signs a JSON payload and pushes it to a webhook. That is a data export, not underwriting.

**What to build:**

**a) Risk Scoring Engine**
- Create `server/app/underwriting/` module.
- Define a `RiskScore` model: `{ score: float, tier: "standard"|"preferred"|"substandard"|"decline", factors: [...] }`.
- Score inputs: extracted fields (insured name, address, coverage amount, loss history, entity type, years in business, etc.).
- Rules are similar to the existing rule engine — extend it with numeric scoring functions (weighted additive model to start).

**b) Decision Engine**
- `DecisionEngine.evaluate(risk_score, product, state) -> Decision`
- Decision = `{ action: "approve"|"refer"|"decline", reason_codes: [...], conditions: [...], suggested_premium_modifier: float }`.
- Load appetite rules from DB (per carrier, per line of business, per state).
- Refer queue: if `action == "refer"`, insert into a `referrals` table and notify an underwriter via the existing notification system.

**c) Bureau Data Integration (future)**
- Plug in LexisNexis, ISO ClaimSearch, CLUE via their REST APIs.
- Add an async enrichment step in the workflow: after OCR extraction, call bureau APIs, merge results, then run the decision engine.

**d) Regulatory Compliance**
- Store state-specific filing rules (each US state has different minimum coverage requirements, rate filing requirements).
- Validate the proposed policy against state rules before issuing a decision.

**Effort estimate:** Core decision engine ~2–3 weeks. Bureau integrations ~1–2 weeks each. State compliance rules ~ongoing.

---

### 10. Document Versioning

**Problem:** When a document is re-uploaded or OCR is re-run, the previous extraction is silently overwritten. Regulators and E&O auditors will ask for the original.

**What to do:**
- Add a `document_versions` table:
  ```sql
  CREATE TABLE document_versions (
      version_id    UUID PRIMARY KEY,
      document_id   UUID NOT NULL REFERENCES documents(id),
      version_num   INTEGER NOT NULL,
      created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
      created_by    TEXT NOT NULL,
      ocr_text_key  TEXT,     -- S3 object key for this version's OCR output
      extract_data  JSONB,
      change_reason TEXT
  );
  ```
- On every re-process, insert a new version row rather than updating the document row.
- Expose `GET /documents/{id}/versions` and `GET /documents/{id}/versions/{n}` in the API.
- Add version diff view in the document viewer UI.

**Effort estimate:** ~2 days.

---

### 11. Horizontal Scaling

**Problem:** One uvicorn process cannot use more than one CPU core efficiently for CPU-bound OCR work. You cannot deploy two instances without session state conflicts.

**What to do:**
- Run `uvicorn` with `--workers 4` (or use `gunicorn -k uvicorn.workers.UvicornWorker`) behind an Nginx reverse proxy.
- Move all in-process state to external stores:
  - JWT secrets → environment variable or AWS Secrets Manager (already partially done)
  - ECDH session keys → Redis (currently stored in a Python dict — breaks across processes)
  - Rate limit counters → Redis (slowapi handles this automatically)
- Add a health check endpoint (already exists at `/health`) — wire it to your load balancer's health probe.
- Use Docker Compose (already present) or Kubernetes for orchestration, with `replicas: 3` for the API service.
- The Celery workers scale independently of the API — add more workers for OCR throughput without touching the API tier.

**Effort estimate:** ~2–3 days once Celery + Redis + PostgreSQL are in place.

---

## Suggested Technology Stack (Full Enterprise Target)

| Layer | Current | Target |
|-------|---------|--------|
| Database | SQLite | PostgreSQL 16 + Alembic |
| File storage | DB blobs | MinIO (dev) / S3 (prod) |
| Task queue | BackgroundTask | Celery 5 + Redis 7 |
| Session state | In-process dict | Redis |
| OCR engine | Tesseract | Tesseract + LayoutLM (forms) |
| NLP model | en_core_web_sm | en_core_web_trf + custom fine-tune |
| Underwriting | Export stub | Custom decision engine + bureau APIs |
| Observability | print() | structlog + Prometheus + OpenTelemetry |
| Auth | JWT + TOTP | JWT + TOTP + SSO (SAML/OIDC) |
| Deployment | Single process | Docker / Kubernetes + Nginx |
| CI/CD | None | GitHub Actions + pytest + k6 load tests |
