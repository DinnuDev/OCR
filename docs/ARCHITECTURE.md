# OCR Engine - System Architecture Documentation

**Version:** 3.0  
**Last Updated:** May 17, 2026  
**Document Type:** Technical Architecture Guide

---

## Table of Contents

1. [Executive Summary](#executive-summary)
2. [System Overview](#system-overview)
3. [Backend Architecture](#backend-architecture)
4. [Frontend Architecture](#frontend-architecture)
5. [Security Architecture](#security-architecture)
6. [Data Flow](#data-flow)
7. [Technology Stack](#technology-stack)
8. [Deployment Architecture](#deployment-architecture)
9. [Scalability & Performance](#scalability--performance)

---

## Executive Summary

The **OCR Engine** is a full-stack document processing platform built for enterprise-grade document management, OCR processing, and intelligent automation. The system combines state-of-the-art OCR technology with sophisticated post-processing, rule-based automation, and workflow orchestration capabilities.

### Key Characteristics

- **Architecture Pattern:** Microservices with containerized deployment
- **Backend:** FastAPI (Python 3.11)
- **Frontend:** React 19.2.0 with Redux state management, Ant Design v6
- **Database:** PostgreSQL 16 (SQLite fallback for local dev)
- **File Storage:** MinIO / S3-compatible object storage (boto3)
- **Task Queue:** Celery 5 + Redis 7 (distributed async processing)
- **Schema Migrations:** Alembic (versioned, auto-run at container start)
- **Multi-Tenancy:** `tenant_id`-scoped data with JWT-embedded tenant context
- **Security:** Multi-layer encryption (TLS, session-level ECDH, column-level AES-256-GCM)
- **Authentication:** JWT + TOTP MFA + RBAC + OIDC SSO
- **OCR Engine:** Tesseract OCR with 100+ language support
- **Processing:** Celery distributed job queue with Redis broker
- **Underwriting:** Risk scoring, appetite rules, bureau stubs, decision engine, premium indication
- **Observability:** structlog JSON logging + Prometheus metrics + OpenTelemetry tracing

---

## System Overview

### High-Level Architecture Diagram

```
┌──────────────────────────────────────────────────────────────┐
│                     CLIENT LAYER                              │
│  
  │
│  │  React Application (Vite)                              │  │
│  │  - Redux Store (State Management)                      │  │
│  │  - React Router (SPA Navigation)                       │  │
│  │  - Ant Design UI Components                            │  │
│  │  - ECDH P-256 Session Encryption                       │  │
│  └────────────────────────────────────────────────────────┘  │
└─────────────────────────┬────────────────────────────────────┘
                          │ HTTPS + AES-256-GCM
                          ↓
┌──────────────────────────────────────────────────────────────┐
│                    API GATEWAY LAYER                          │
│  ┌────────────────────────────────────────────────────────┐  │
│  │  FastAPI Application                                   │  │
│  │  - CORS Middleware                                     │  │
│  │  - Response Encryption Middleware                      │  │
│  │  - JWT Authentication Dependency                       │  │
│  └────────────────────────────────────────────────────────┘  │
└─────────────────────────┬────────────────────────────────────┘
                          │
        ┌─────────────────┼─────────────────┐
        ↓                 ↓                 ↓
┌───────────────┐ ┌──────────────┐ ┌───────────────┐
│  OCR Engine   │ │   Rules      │ │  Workflows    │
│  Module       │ │   Engine     │ │  Engine       │
│               │ │              │ │               │
│  - Tesseract  │ │  - Condition │ │  - Graph      │
│  - pdf2image  │ │    Tree      │ │    Traversal  │
│  - Office     │ │  - Actions   │ │  - Node       │
│    Parsers    │ │  - Priority  │ │    Execution  │
└───────┬───────┘ └──────┬───────┘ └───────┬───────┘
        │                │                 │
        └────────────────┼─────────────────┘
                         ↓
┌──────────────────────────────────────────────────────────────┐
│                   PROCESSING LAYER                            │
│  ┌────────────────────────────────────────────────────────┐  │
│  │  Post-Processing Pipeline                              │  │
│  │  1. Normalization    → Text cleaning                   │  │
│  │  2. Classification   → Document type detection         │  │
│  │  3. Extraction       → Schema-based field extraction   │  │
│  │  4. Cleaning         → Type conversion & formatting    │  │
│  │  5. Validation       → JSONSchema compliance           │  │
│  └────────────────────────────────────────────────────────┘  │
└─────────────────────────┬────────────────────────────────────┘
                          │
                          ↓
┌──────────────────────────────────────────────────────────────┐
│                    DATA LAYER                                 │
│  ┌────────────────────────────────────────────────────────┐  │
│  │  SQLCipher Database (AES-256-CBC file encryption)     │  │
│  │                                                         │  │
│  │  Tables:                                                │  │
│  │  - documents (with AES-256-GCM column encryption)      │  │
│  │  - users (bcrypt passwords, encrypted TOTP secrets)    │  │
│  │  - schemas (JSONSchema definitions)                    │  │
│  │  - rules (condition trees + actions)                   │  │
│  │  - workflows (node/edge graph definitions)             │  │
│  │  - workflow_executions (execution state & history)     │  │
│  │  - ocr_jobs (background processing queue)              │  │
│  │  - notifications (user notifications)                  │  │
│  └────────────────────────────────────────────────────────┘  │
└──────────────────────────────────────────────────────────────┘
```

---

## Backend Architecture

### Core Components

#### 1. FastAPI Application Layer

**Location:** `server/app/main.py`

**Responsibilities:**
- HTTP request routing and handling
- Middleware chain execution
- Dependency injection for authentication
- Response encryption coordination
- Background task scheduling

**Key Middleware:**
```python
# Response encryption for secure sessions
_EncryptResponseMiddleware
  - Intercepts all JSON responses
  - Encrypts with session-specific AES-256-GCM key
  - Returns: {"encrypted": true, "iv": "<base64>", "ciphertext": "<base64>"}

# CORS handling
CORSMiddleware
  - Configured from ALLOWED_ORIGINS env var
  - Defaults: ["http://localhost:5173", "http://localhost:3000"]

# Structured logging + OpenTelemetry tracing
ObservabilityMiddleware
  - Per-request span creation (OTLP export when OTEL_EXPORTER_OTLP_ENDPOINT set)
  - structlog request/response logging with trace IDs

# Immutable audit trail
AuditLogMiddleware
  - Logs every state-mutating request (POST/PUT/PATCH/DELETE) to audit_log table
  - Captures actor, method, path, status code, and timestamp

# Rate limiting
slowapi RateLimiter
  - Per-user limits keyed on JWT sub claim (stable across workers)
  - 429 responses with Retry-After header
```

**Route Modules:**
- `documents.py` — Document CRUD + version history
- `ocr.py` — OCR processing endpoints
- `auth_routes.py` — Authentication & MFA
- `sso.py` — OIDC Authorization Code flow (SSO)
- `postprocess.py` — Post-processing pipeline
- `rules.py` — Rule management & execution
- `workflows.py` — Workflow management & execution
- `admin_routes.py` — User management, RBAC, tenant admin
- `aus.py` — AUS data export (Fannie Mae/Freddie Mac webhook)
- `underwriting.py` — Underwriting decision engine + appetite rules CRUD
- `accuracy_routes.py` — ML accuracy dashboard & labelling
- `training_routes.py` — Model fine-tuning pipeline
- `crypto_routes.py` — ECDH key exchange

#### 2. OCR Processing Engine

**Location:** `server/app/ocr/engine.py`

**Supported Formats:**

| Category | Formats | Processing Method |
|----------|---------|-------------------|
| **Images** | PNG, JPG, JPEG, TIFF, BMP, GIF, WEBP | Direct Tesseract OCR |
| **Documents** | PDF | pdf2image → Tesseract |
| **Office** | DOCX, XLSX, PPTX, DOC, XLS, PPT | Native parsers (python-docx, openpyxl, python-pptx) |
| **Text** | TXT, CSV, RTF | Direct text extraction |
| **Other** | ODT, ODS, ODP | Fallback text extraction |

**Key Functions:**
```python
run_ocr(file_path: str, lang: str = "eng") -> str
  - Dispatches to appropriate OCR method based on extension
  - Returns raw OCR text

ocr_pdf(file_path: str, lang: str, dpi: int = 300) -> str
  - Converts PDF pages to images via pdf2image
  - Runs Tesseract on each page
  - Concatenates results

ocr_region(file_path: str, page: int, x: int, y: int, 
           width: int, height: int) -> str
  - Extracts text from specific coordinates
  - Used for manual field extraction
```

**Language Support:**
- Detects installed Tesseract language packs
- 100+ languages available (eng, spa, fra, deu, chi_sim, etc.)
- Configurable per-document OCR language

#### 3. Post-Processing Pipeline

**Location:** `server/app/postprocessing/pipeline.py`

**Five-Stage Process:**

```
Stage 1: Normalization (normalizer.py)
  ├─ Lowercase conversion
  ├─ Whitespace normalization
  ├─ Special character handling
  └─ Output: Cleaned text

Stage 2: Classification (classifier.py)
  ├─ Keyword-based document type detection
  ├─ Built-in hints: invoice, receipt, form
  ├─ Extensible keyword registration
  └─ Output: document_type (or "unknown")

Stage 3: Field Extraction (extractor.py)
  ├─ Strategy 1: Custom regex patterns
  ├─ Strategy 2: ML NER (spaCy, optional)
  ├─ Strategy 3: Alias matching ("field: value")
  └─ Output: {field_name: extracted_value}

Stage 4: Data Cleaning (cleaner.py)
  ├─ Type conversion (string → number, date)
  ├─ Format standardization
  ├─ Schema-enforced transformations
  └─ Output: Cleaned & typed data

Stage 5: Validation (validator.py)
  ├─ JSONSchema constraint checking
  ├─ Required field presence
  ├─ Type coercion & validation
  └─ Output: {valid: bool, errors: []}
```

**ProcessResult Model:**
```python
@dataclass
class ProcessResult:
    document_type: str              # Classified or forced type
    data: Dict[str, Any]            # Extracted & cleaned fields
    candidates: Dict[str, List]     # Alternative extraction candidates
    valid: bool                     # Schema compliance status
    errors: List[str]               # Validation error messages
    rule_result: Optional[Dict]     # Rule execution results
```

#### 4. Rules Engine

**Location:** `server/app/rules/engine.py`

**Architecture:**
- Condition tree evaluation (recursive)
- Priority-based execution ordering
- Multiple execution modes
- Conflict resolution strategies

**Condition Structure:**
```python
# Leaf Condition
{
    "field": "amount",
    "operator": ">=",
    "value": 1000
}

# Group Condition (AND/OR)
{
    "mode": "all",  # or "any"
    "children": [
        {"field": "status", "operator": "==", "value": "approved"},
        {"field": "amount", "operator": ">", "value": 500}
    ]
}
```

**Execution Modes:**
- `FIRST_MATCH` - Execute first matching rule and stop
- `ALL_MATCHING` - Execute all matching rules (priority order)
- `HIGHEST_PRIORITY` - Execute only the highest-priority match

**Supported Operators:**
- Comparison: `>`, `<`, `==`, `!=`, `>=`, `<=`
- Membership: `in`, `not_in`
- String: `contains`, `starts_with`, `ends_with`, `matches` (regex)

#### 5. Workflow Engine

**Location:** `server/app/workflows/engine.py`

**Node Types:**
- `rule_check` - Execute rules against data
- `data_transform` - Apply transformations
- `conditional` - Branch based on conditions
- `parallel` - Execute multiple paths simultaneously
- `manual_review` - Pause for human intervention

**Execution Features:**
```python
class WorkflowExecutor:
    max_steps: int = 200          # Cycle detection
    execution_trace: List[Dict]   # Complete history
    current_node: str             # Current position
    state: Dict[str, Any]         # Execution state
    
    def execute(workflow_id, input_data) -> Dict:
        """Execute workflow from start_node to completion"""
        
    def resume(execution_id, additional_input) -> Dict:
        """Resume paused workflow at current_node"""
```

**Graph Model:**
```python
{
    "nodes": [
        {
            "id": "node_1",
            "type": "rule_check",
            "name": "Validate Amount",
            "config": {"rules": ["rule_id_1", "rule_id_2"]}
        }
    ],
    "edges": [
        {
            "from": "node_1",
            "to": "node_2",
            "condition": "amount_valid"  # Optional
        }
    ],
    "start_node": "node_1"
}
```

#### 6. Background Job Processing

**Broker / Backend:** Redis 7 (AOF persistence enabled)

**Celery Application:** `server/app/celery_app.py`  
**Task definitions:** `server/app/tasks.py`

**Job Queue Model:**
```sql
ocr_jobs
  ├─ id (UUID)
  ├─ document_id (FK → documents.id)
  ├─ status (queued|processing|done|failed)
  ├─ lang (OCR language)
  ├─ created_at
  ├─ started_at
  ├─ completed_at
  └─ error
```

**Processing Flow:**
```python
1. Upload enqueues run_ocr_task.delay(doc_id, job_id, lang) via Celery
2. Celery worker picks up task from Redis queue
3. Task processor:
   - Fetches object from MinIO (or DB blob fallback)
   - Decrypts to temp file
   - Runs OCR (Tesseract / pdf2image / docx parser)
   - Records ocr_job_duration_seconds Prometheus metric
   - Encrypts result; stores back to object storage
   - Updates document.ocr_text + status = 'completed'
   - Marks ocr_jobs row as 'done'
4. Cleanup temp file
5. Standalone worker.py polls for missed jobs (fallback when Celery
   broker is unreachable); exits when broker is available
```

**Monitoring:** Flower UI at port 5555 (basic-auth via `FLOWER_PASSWORD` env var)

### Database Schema

**Primary Database:** PostgreSQL 16 (SQLite when `DATABASE_URL` is not set — local dev only)  
**Migrations:** Alembic — `server/alembic.ini` + `server/migrations/`; runs `alembic upgrade head` at container startup

**Core Tables:**

```sql
-- Tenant registry (multi-tenancy)
CREATE TABLE tenants (
    id         TEXT PRIMARY KEY,
    name       TEXT NOT NULL,
    plan       TEXT DEFAULT 'standard',
    is_active  INTEGER DEFAULT 1,
    created_at TEXT NOT NULL
);

-- Document storage — files in MinIO; blobs as fallback
CREATE TABLE documents (
    id           TEXT PRIMARY KEY,
    tenant_id    TEXT NOT NULL REFERENCES tenants(id),
    name         TEXT NOT NULL,
    doc_type     TEXT DEFAULT '',
    mime_type    TEXT DEFAULT '',
    size_bytes   INTEGER DEFAULT 0,
    status       TEXT DEFAULT 'pending',
    uploaded_at  TEXT NOT NULL,
    lang         TEXT DEFAULT 'eng',
    storage_key  TEXT,              -- MinIO/S3 object key
    file_data    BLOB,              -- AES-256-GCM encrypted (fallback)
    ocr_text     BLOB,              -- AES-256-GCM encrypted
    extract_data TEXT,              -- JSON extracted fields
    error        TEXT
);

-- Immutable document version history
CREATE TABLE document_versions (
    version_id    TEXT PRIMARY KEY,
    document_id   TEXT NOT NULL REFERENCES documents(id),
    tenant_id     TEXT NOT NULL,
    version_num   INTEGER NOT NULL,
    created_at    TEXT NOT NULL,
    created_by    TEXT NOT NULL,
    ocr_text_key  TEXT,
    extract_data  TEXT,
    change_reason TEXT
);

-- User accounts with MFA, RBAC, and tenant scoping
CREATE TABLE users (
    username      TEXT PRIMARY KEY,
    tenant_id     TEXT NOT NULL REFERENCES tenants(id),
    password_hash TEXT NOT NULL,    -- bcrypt (12 rounds)
    totp_secret   TEXT,             -- AES-256-GCM encrypted
    mfa_confirmed INTEGER DEFAULT 0,
    mfa_enabled   INTEGER DEFAULT 1,
    roles         TEXT DEFAULT '["user"]',
    permissions   TEXT DEFAULT '[]',
    is_active     INTEGER DEFAULT 1,
    first_name    TEXT DEFAULT '',
    last_name     TEXT DEFAULT '',
    email         TEXT DEFAULT '',
    created_at    TEXT NOT NULL
);

-- JSONSchema definitions for extraction
CREATE TABLE schemas (
    doc_type    TEXT NOT NULL,
    tenant_id   TEXT NOT NULL,
    schema_data TEXT NOT NULL,
    updated_at  TEXT NOT NULL,
    PRIMARY KEY (doc_type, tenant_id)
);

-- Business rules with condition trees
CREATE TABLE rules (
    id            TEXT PRIMARY KEY,
    tenant_id     TEXT NOT NULL,
    name          TEXT NOT NULL,
    document_type TEXT NOT NULL,
    conditions    TEXT NOT NULL,
    actions       TEXT NOT NULL,
    priority      INTEGER DEFAULT 100,
    is_active     INTEGER DEFAULT 1,
    version       INTEGER DEFAULT 0,
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL,
    deleted_at    TEXT
);

-- Workflow definitions (node/edge graphs)
CREATE TABLE workflows (
    id            TEXT PRIMARY KEY,
    tenant_id     TEXT NOT NULL,
    name          TEXT NOT NULL,
    document_type TEXT DEFAULT '',
    definition    TEXT NOT NULL,
    is_active     INTEGER DEFAULT 1,
    version       INTEGER DEFAULT 1,
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL
);

-- Workflow execution state & history
CREATE TABLE workflow_executions (
    id              TEXT PRIMARY KEY,
    tenant_id       TEXT NOT NULL,
    workflow_id     TEXT REFERENCES workflows(id),
    status          TEXT DEFAULT 'pending',
    current_node    TEXT,
    input_data      TEXT DEFAULT '{}',
    execution_trace TEXT DEFAULT '[]',
    final_result    TEXT,
    error           TEXT,
    created_at      TEXT NOT NULL,
    updated_at      TEXT NOT NULL
);

-- Background OCR job queue
CREATE TABLE ocr_jobs (
    id           TEXT PRIMARY KEY,
    document_id  TEXT REFERENCES documents(id),
    status       TEXT DEFAULT 'queued',
    lang         TEXT DEFAULT 'eng',
    created_at   TEXT NOT NULL,
    started_at   TEXT,
    completed_at TEXT,
    error        TEXT
);

-- User notifications
CREATE TABLE notifications (
    id          TEXT PRIMARY KEY,
    username    TEXT NOT NULL,
    tenant_id   TEXT NOT NULL,
    type        TEXT DEFAULT 'info',
    title       TEXT NOT NULL,
    message     TEXT DEFAULT '',
    link_type   TEXT,
    link_id     TEXT,
    is_read     INTEGER DEFAULT 0,
    created_at  TEXT NOT NULL
);

-- Immutable audit trail (append-only)
CREATE TABLE audit_log (
    id         TEXT PRIMARY KEY,
    tenant_id  TEXT,
    actor      TEXT,
    method     TEXT,
    path       TEXT,
    status     INTEGER,
    ts         TEXT NOT NULL
);
```

---

## Frontend Architecture

### Component Structure

```
client/src/
├── main.jsx                      # React entry point
├── app/
│   ├── AppLayout.jsx            # Main layout — sidebar nav, FAB, theme, Amy
│   ├── AppLayout.css
│   └── router.jsx               # Route definitions + RBAC guard
├── components/
│   ├── PermissionGate.jsx       # RBAC wrapper component
│   ├── assistant/
│   │   ├── AssistantPanel.jsx   # Ask Amy AI chat panel
│   │   └── MessageList.jsx
│   ├── common/
│   │   ├── AuthHeader.jsx       # Header with user menu
│   │   ├── OTPInput.jsx         # TOTP input
│   │   └── ErrorAlert.jsx       # Error display
│   └── viewer/
│       ├── UnifiedViewer.jsx    # Multi-format document viewer
│       ├── ViewerToolbar.jsx    # Zoom/rotate controls
│       ├── ThumbnailSidebar.jsx # Page thumbnails
│       ├── SearchPanel.jsx      # Full-text search
│       └── renderers/
│           ├── PdfRenderer.jsx
│           ├── ImageRenderer.jsx
│           ├── TiffRenderer.jsx
│           └── OfficeRenderer.jsx
├── pages/
│   ├── login/Login.jsx                        # JWT login form
│   ├── register/Register.jsx                  # First-run account creation
│   ├── mfa-setup/MfaSetup.jsx                # TOTP QR code + confirmation
│   ├── mfa-verify/MfaVerify.jsx              # TOTP code entry
│   ├── sso-callback/SsoCallback.jsx          # OIDC callback handler
│   ├── no-access/NoAccess.jsx                # 403 / permission denied
│   ├── dashboard/Dashboard.jsx               # Analytics overview
│   ├── upload/Upload.jsx                     # Drag-drop upload + queue
│   ├── documents/
│   │   ├── Documents.jsx                     # Document list + filter
│   │   ├── FolderTree.jsx                    # Left sidebar folder tree
│   │   └── Documents.css
│   ├── viewer/Viewer.jsx                     # Full document viewer
│   ├── schema-builder/SchemaBuilder.jsx      # JSONSchema field editor
│   ├── rule-builder/RuleBuilder.jsx          # Visual rule condition editor
│   ├── workflow-builder/WorkflowBuilder.jsx  # Node/edge workflow canvas
│   ├── training/Training.jsx                 # ML model training pipeline
│   ├── accuracy-dashboard/AccuracyDashboard.jsx  # ML accuracy & labelling
│   ├── llm-settings/LLMSettings.jsx         # OCR language + AI config
│   └── admin-panel/AdminPanel.jsx            # User/tenant/RBAC admin
├── contexts/
│   ├── AuthContext.jsx          # Authentication state
│   ├── AssistantContext.jsx     # Ask Amy state
│   ├── RBACContext.jsx          # Role-based permissions
│   └── ThemeContext.jsx         # Theme (light/dark)
├── services/
│   ├── authService.js
│   ├── documentService.js
│   ├── folderService.js         # Folder CRUD + tree builder
│   ├── trashService.js          # Recycle bin — restore / permanent delete
│   └── adminService.js
├── store/
│   ├── index.js                 # Redux store
│   └── uploadSlice.js           # Upload queue state
└── utils/
    └── crypto.js                # ECDH P-256 + AES-GCM
```

### State Management

**Redux Store:**
```javascript
{
  upload: {
    queue: [
      {
        uid: string,
        name: string,
        status: "uploading|processing|done|error",
        percent: number,
        documentId: string
      }
    ]
  }
}
```

**Redux Persist Configuration:**
- Storage: localStorage
- Whitelist: `["upload"]` (only persist upload queue)
- Version: 1

**Context Providers:**
```javascript
// AuthContext
{
  user: {username, roles, first_name, ...},
  token: string,              // JWT access token
  loading: boolean,
  signIn(token): void,
  signOut(): void
}

// RBACContext
{
  activeRole: string,
  allowedRoutes: [{key, path, label}],
  hasPermission(routeKey): boolean,
  switchRole(role): void
}
```

### Routing Architecture

**Page Flow Diagram:**

```
                      ┌─────────────────────────────────────────┐
                      │           First-Run / Auth Flow          │
                      └─────────────────────────────────────────┘

  [No Users in DB]          [Returning User]         [SSO Provider]
        │                         │                         │
        ▼                         ▼                         ▼
  ┌──────────┐             ┌──────────┐             ┌─────────────┐
  │ Register │             │  Login   │             │ /sso-callback│
  │ /register│             │  /login  │             │ (OIDC code) │
  └────┬─────┘             └────┬─────┘             └──────┬──────┘
       │ Create account         │ Password OK               │
       ▼                        ▼                           │
                         ┌─────────────┐                   │
                         │  MFA Check  │                   │
                         └──────┬──────┘                   │
                    ┌───────────┼───────────┐              │
                    ▼           ▼           ▼              │
             ┌───────────┐ ┌────────┐ ┌────────┐          │
             │ MFA Setup │ │  MFA   │ │  Skip  │          │
             │/mfa-setup │ │Verify  │ │(if off)│          │
             └─────┬─────┘ │/mfa-   │ └───┬────┘          │
                   │       │verify  │     │               │
                   └───────┴────────┴─────┴───────────────┘
                                    │
                                    ▼
              ┌─────────────────────────────────────────────┐
              │              AppLayout (authenticated)       │
              │                                             │
              │  Sidebar nav (collapsed: icon+label below)  │
              │  FAB: Activity, Theme, Ask Amy              │
              │  Breadcrumb bar                             │
              └────────────────────┬────────────────────────┘
                                   │ Routes (RBAC-gated)
       ┌───────────────────────────┼────────────────────────────┐
       │           │           │           │          │          │
       ▼           ▼           ▼           ▼          ▼          ▼
 ┌──────────┐ ┌────────┐ ┌──────────┐ ┌──────┐ ┌────────┐ ┌────────┐
 │Dashboard │ │Upload  │ │Documents │ │Viewer│ │Schemas │ │ Rules  │
 │    /     │ │/upload │ │/documents│ │/view │ │/schemas│ │/rules  │
 └──────────┘ └───┬────┘ └────┬─────┘ │ /:id │ └────────┘ └────────┘
                  │           │       └──────┘
                  │           │  Left sidebar:
                  │           │  ┌─────────────────┐
                  │           │  │ FolderTree      │
                  │           │  │ ├─ All Docs     │
                  │           │  │ ├─ Unclassified │
                  │           │  │ ├─ By Type      │
                  │           │  │ ├─ My Folders   │
                  │           │  │ │   └─ (nested) │
                  │           │  │ └─ Recycle Bin  │
                  │           │  └─────────────────┘
                  │
                  └── Upload queue tracked in Redux
                      Status polling → /viewer/:id on complete

       ┌───────────────┬─────────────────┬───────────────┐
       ▼               ▼                 ▼               ▼
 ┌──────────┐   ┌──────────────┐  ┌──────────┐  ┌──────────────┐
 │Workflows │   │ Rule Engine  │  │Training  │  │  ML Accuracy │
 │/workflows│   │  /rules      │  │/training │  │  /accuracy   │
 └──────────┘   └──────────────┘  └──────────┘  └──────────────┘

       ┌──────────────────────┬──────────────────────┐
       ▼                      ▼                      ▼
 ┌──────────────┐    ┌───────────────────┐   ┌──────────┐
 │ LLM Settings │    │   Admin Panel     │   │No Access │
 │/llm-settings │    │  /admin (admin    │   │/no-access│
 │ OCR lang,    │    │  role required)   │   │  (403)   │
 │ AI config    │    │  Users/Tenants/   │   └──────────┘
 └──────────────┘    │  RBAC/Audit log   │
                     └───────────────────┘
```

**Protected Routes:**
```javascript
<Route path="/" element={<AuthGuard />}>
  <Route index element={<Dashboard />} />
  
  <Route path="upload" element={
    <PermissionGate routeKey="upload">
      <Upload />
    </PermissionGate>
  } />
  
  <Route path="documents" element={
    <PermissionGate routeKey="documents">
      <Documents />
    </PermissionGate>
  } />
  
  <Route path="admin" element={
    <PermissionGate routeKey="admin">
      <AdminPanel />
    </PermissionGate>
  } />
</Route>
```

**AuthGuard Flow:**
```
1. Check sessionStorage for JWT token
2. If missing → redirect to /login
3. If present → validate token format
4. Render protected routes
```

### Document Viewer

**Multi-Format Support:**
- **PDF:** pdf.js integration with text layer overlay
- **Images:** Canvas rendering with zoom/pan
- **TIFF:** Multi-page canvas with page selector
- **Office:** DOCX/XLSX/PPTX parsing and rendering

**Interactive Features:**
- Zoom (in/out/fit-to-width/fit-to-page)
- Rotation (90° increments)
- Full-text search with highlighting
- Annotation layer (drawing/markup)
- Text selection with copy-paste
- Thumbnail navigation

---

## Security Architecture

### Multi-Layer Defense

```
┌─────────────────────────────────────────────────────────┐
│ Layer 1: Transport Security                             │
│ - HTTPS/TLS (production deployment)                    │
│ - ECDH P-256 session key exchange                      │
│ - HKDF-SHA-256 key derivation                          │
│ - AES-256-GCM response encryption                      │
│ - Per-session keys (1-hour TTL)                        │
└─────────────────────────────────────────────────────────┘
                          ↓
┌─────────────────────────────────────────────────────────┐
│ Layer 2: Application Security                           │
│ - JWT access tokens (HS256, 8-hour TTL)                │
│ - TOTP MFA (pyotp, ±1 step window)                     │
│ - RBAC permission checks (route-level)                 │
│ - Bcrypt password hashing (12 rounds)                  │
│ - Dependency injection auth validation                 │
└─────────────────────────────────────────────────────────┘
                          ↓
┌─────────────────────────────────────────────────────────┐
│ Layer 3: Data-at-Rest Security                          │
│ - File-level: SQLCipher AES-256-CBC                    │
│ - Column-level: AES-256-GCM (file_data, ocr_text)     │
│ - Master key: env → file → generated                   │
│ - OS-restricted file permissions                        │
└─────────────────────────────────────────────────────────┘
```

### Authentication Flow

```
┌────────────────────────────────────────────────────────┐
│ 1. POST /auth/login {username, password}              │
│    - Verify bcrypt password hash                      │
│    - Check user.is_active                             │
│    - Generate temp_token (5-min TTL)                  │
└──────────────────┬─────────────────────────────────────┘
                   ↓
┌────────────────────────────────────────────────────────┐
│ 2. Check MFA Status                                    │
├────────────┬───────────────────────────────────────────┤
│ Never      │ Already                                   │
│ Setup      │ Configured                                │
└────┬───────┴──────┬────────────────────────────────────┘
     ↓              ↓
┌─────────────┐ ┌──────────────────────────────────────┐
│ MFA Setup   │ │ MFA Verify                           │
│             │ │                                      │
│ GET         │ │ POST /auth/mfa/validate             │
│ /mfa/setup  │ │   {code, temp_token}                │
│             │ │                                      │
│ POST        │ │ - Verify TOTP code                  │
│ /mfa/confirm│ │ - Generate access_token (8h)        │
│   {code}    │ │ - Return {access_token, user}       │
└─────────────┘ └──────────────────────────────────────┘
```

### RBAC Model

**Roles:**
- `admin` - Full system access
- `user` - Standard user access
- Custom roles (extensible)

**Permissions:**
```javascript
{
  username: "john.doe",
  roles: ["admin", "user"],
  permissions: [
    "dashboard",
    "upload",
    "documents",
    "schemas",
    "rules",
    "workflows",
    "admin"
  ],
  is_active: 1
}
```

**Permission Check Flow:**
```python
@require_auth
@require_permission("admin")
def admin_endpoint(user: Dict):
    # Only admins can access
    pass
```

### Encryption Details

**Session Encryption (ECDH P-256):**
```
1. Client generates ephemeral P-256 keypair
2. POST /key-exchange {client_public_key}
3. Server generates ephemeral P-256 keypair
4. Server responds {session_id, server_public_key}
5. Both derive shared secret via ECDH
6. Both derive AES key via HKDF:
   - Salt: 32 zero bytes
   - Info: "ocr-session-v1"
   - Hash: SHA-256
   - Output: 32 bytes (256 bits)
7. Server encrypts JSON responses:
   {
     "encrypted": true,
     "iv": "<base64>",
     "ciphertext": "<base64>"
   }
```

**Column Encryption (AES-256-GCM):**
```python
def encrypt_bytes(data: bytes) -> bytes:
    nonce = secrets.token_bytes(12)  # 96-bit random
    cipher = Cipher(
        algorithms.AES(storage_key),
        modes.GCM(nonce)
    )
    encryptor = cipher.encryptor()
    ciphertext = encryptor.update(data) + encryptor.finalize()
    return nonce + encryptor.tag + ciphertext

def decrypt_bytes(encrypted: bytes) -> bytes:
    nonce = encrypted[:12]
    tag = encrypted[12:28]
    ciphertext = encrypted[28:]
    cipher = Cipher(
        algorithms.AES(storage_key),
        modes.GCM(nonce, tag)
    )
    decryptor = cipher.decryptor()
    return decryptor.update(ciphertext) + decryptor.finalize()
```

---

## Data Flow

### Document Upload & OCR Flow

```
┌─────────────────────────────────────────────────────────┐
│ 1. Client: File Selection                              │
│    - User selects file (drag-drop or file picker)      │
│    - Validate MIME type against SUPPORTED_FORMATS       │
└──────────────────┬──────────────────────────────────────┘
                   ↓
┌─────────────────────────────────────────────────────────┐
│ 2. Client: Upload Request                              │
│    - Initialize ECDH session (if not exists)           │
│    - XHR POST /api/upload?process_ocr=true             │
│    - Headers: X-Session-Id, Authorization              │
│    - Body: FormData with file                          │
│    - Progress callback: onProgress(0-50%)              │
└──────────────────┬──────────────────────────────────────┘
                   ↓
┌─────────────────────────────────────────────────────────┐
│ 3. Server: Upload Handler                              │
│    POST /upload route:                                 │
│    - Parse file from request                           │
│    - Validate extension & size                         │
│    - Encrypt file bytes (AES-256-GCM)                 │
│    - INSERT documents row (status='processing')        │
│    - INSERT ocr_jobs row (status='queued')            │
│    - Add BackgroundTask: run_ocr_background()         │
│    - Response: {id, name, status, url}                │
│    - Encrypt response (if session active)              │
└──────────────────┬──────────────────────────────────────┘
                   ↓
┌─────────────────────────────────────────────────────────┐
│ 4. Background: OCR Processing                          │
│    run_ocr_background(file_id, job_id, lang):         │
│    - Fetch encrypted file from documents.file_data     │
│    - Decrypt to temp file                              │
│    - Call run_ocr(tmp_path, lang)                     │
│      a. Dispatch by extension (.pdf, .jpg, etc.)      │
│      b. Run Tesseract/pdf2image/docx parser           │
│      c. Return raw OCR text                            │
│    - Encrypt OCR text (AES-256-GCM)                   │
│    - UPDATE documents SET:                             │
│        ocr_text = encrypted_text,                      │
│        status = 'completed'                            │
│    - UPDATE ocr_jobs SET status = 'done'              │
│    - Cleanup: Delete temp file                         │
└──────────────────┬──────────────────────────────────────┘
                   ↓
┌─────────────────────────────────────────────────────────┐
│ 5. Client: Status Polling                              │
│    pollDocumentStatus(id, onProgress):                │
│    - GET /api/document/:id every 800ms                │
│    - Check status field                                │
│    - If 'completed': onProgress(100), return          │
│    - If 'failed': reject with error                    │
│    - Else: onProgress(55-99%), continue polling        │
│    - Timeout: 300 seconds                              │
└──────────────────┬──────────────────────────────────────┘
                   ↓
┌─────────────────────────────────────────────────────────┐
│ 6. Client: Completion                                  │
│    - Navigate to /viewer/:id                           │
│    - Display document with OCR text overlay            │
│    - Enable post-processing actions                    │
└─────────────────────────────────────────────────────────┘
```

### Post-Processing Flow

```
┌─────────────────────────────────────────────────────────┐
│ 1. Extract OCR Text                                    │
│    - Fetch documents.ocr_text (encrypted)              │
│    - Decrypt to plain text                             │
└──────────────────┬──────────────────────────────────────┘
                   ↓
┌─────────────────────────────────────────────────────────┐
│ 2. Normalize Text                                      │
│    - Lowercase conversion                              │
│    - Whitespace normalization                          │
│    - Special character handling                        │
└──────────────────┬──────────────────────────────────────┘
                   ↓
┌─────────────────────────────────────────────────────────┐
│ 3. Classify Document Type                              │
│    - Keyword scoring (invoice, receipt, form, etc.)   │
│    - Return detected doc_type or "unknown"            │
└──────────────────┬──────────────────────────────────────┘
                   ↓
┌─────────────────────────────────────────────────────────┐
│ 4. Load Schema                                         │
│    - Fetch schemas WHERE doc_type = detected_type      │
│    - Parse JSONSchema definition                       │
│    - Extract field definitions (name, type, aliases)   │
└──────────────────┬──────────────────────────────────────┘
                   ↓
┌─────────────────────────────────────────────────────────┐
│ 5. Extract Fields                                      │
│    For each field in schema:                           │
│    - Try regex pattern matching                        │
│    - Try ML NER (spaCy, if available)                 │
│    - Try alias matching ("field: value")              │
│    - Collect candidates (all matches)                  │
│    - Select best match                                 │
└──────────────────┬──────────────────────────────────────┘
                   ↓
┌─────────────────────────────────────────────────────────┐
│ 6. Clean Data                                          │
│    - Type conversion (string → number, date)          │
│    - Format standardization                            │
│    - Apply schema constraints                          │
└──────────────────┬──────────────────────────────────────┘
                   ↓
┌─────────────────────────────────────────────────────────┐
│ 7. Validate                                            │
│    - JSONSchema constraint checking                    │
│    - Required field presence                           │
│    - Type coercion                                     │
│    - Collect validation errors                         │
└──────────────────┬──────────────────────────────────────┘
                   ↓
┌─────────────────────────────────────────────────────────┐
│ 8. Return Result                                       │
│    ProcessResult {                                     │
│      document_type: str,                               │
│      data: {field: value},                            │
│      candidates: {field: [alternatives]},             │
│      valid: bool,                                      │
│      errors: [error_messages]                         │
│    }                                                   │
│    - Store in documents.extract_data (JSON)           │
└─────────────────────────────────────────────────────────┘
```

---

## Technology Stack

### Backend Stack

| Component | Technology | Version | Purpose |
|-----------|------------|---------|--------|
| **Runtime** | Python | 3.11 | Application runtime |
| **Web Framework** | FastAPI | 0.109.2 | REST API server |
| **ASGI Server** | Uvicorn | 0.27.1 | HTTP/WSGI server |
| **Database** | PostgreSQL 16 / SQLite (dev) | 16 / 3.x | Primary / fallback storage |
| **DB Migrations** | Alembic | 1.13+ | Versioned schema migrations |
| **Object Storage** | boto3 (S3/MinIO) | 1.34+ | Document file storage |
| **Task Queue** | Celery | 5.x | Distributed async jobs |
| **Message Broker** | Redis | 7.x | Celery broker + session store |
| **Task Monitor** | Flower | 2.x | Celery UI (basic-auth) |
| **OCR Engine** | Tesseract OCR | 5.x+ | Text extraction |
| **Image Processing** | Pillow | 10.2.0 | Image manipulation |
| **PDF Processing** | pdf2image | 1.17.0 | PDF to image conversion |
| **Office Parsing** | python-docx, openpyxl, python-pptx | Latest | Office document parsing |
| **ML/NER** | spaCy | 3.7.0 | Named entity recognition |
| **Schema Validation** | jsonschema | 4.0.0+ | JSONSchema validation |
| **Cryptography** | cryptography | 41.0.0+ | AES, ECDH, HKDF |
| **Password Hashing** | bcrypt | 4.0.0+ | Password security |
| **JWT** | PyJWT | 2.8.0+ | Token handling |
| **TOTP/MFA** | pyotp | 2.9.0+ | Two-factor authentication |
| **OIDC SSO** | authlib | 1.3.0+ | OIDC Authorization Code flow |
| **Rate Limiting** | slowapi | 0.1.9+ | Per-user rate limits (Redis) |
| **Observability** | opentelemetry-sdk + otlp exporter | 1.x | Distributed tracing |
| **Metrics** | prometheus-fastapi-instrumentator | 6.x | Prometheus /metrics endpoint |
| **Logging** | structlog | 23.x+ | Structured JSON logging |
| **HTTP Client** | httpx | 0.26.0+ | External API calls |
| **Runtime** | Python | 3.11 | Application runtime |
| **Web Framework** | FastAPI | 0.109.2 | REST API server |
| **ASGI Server** | Uvicorn | 0.27.1 | HTTP/WSGI server |
| **Database** | SQLCipher3 | 0.5.7 | Encrypted SQLite |
| **OCR Engine** | Tesseract OCR | 5.x+ | Text extraction |
| **Image Processing** | Pillow | 10.2.0 | Image manipulation |
| **PDF Processing** | pdf2image | 1.17.0 | PDF to image conversion |
| **Office Parsing** | python-docx, openpyxl, python-pptx | Latest | Office document parsing |
| **ML/NER (Optional)** | spaCy | 3.7.0 | Named entity recognition |
| **Schema Validation** | jsonschema | 4.0.0+ | JSONSchema validation |
| **Cryptography** | cryptography | 41.0.0+ | AES, ECDH, HKDF |
| **Password Hashing** | bcrypt | 4.0.0+ | Password security |
| **JWT** | PyJWT | 2.8.0+ | Token handling |
| **TOTP/MFA** | pyotp | 2.9.0+ | Two-factor authentication |
| **Async I/O** | aiofiles | 23.2.1 | Async file operations |
| **HTTP Client** | httpx | 0.26.0+ | External API calls |

### Frontend Stack

| Component | Technology | Version | Purpose |
|-----------|------------|---------|---------|
| **Runtime** | Node.js | 20+ | JavaScript runtime |
| **Framework** | React | 18+ | UI library |
| **Build Tool** | Vite | Latest | Fast bundler |
| **Router** | React Router | 6+ | Client-side routing |
| **State Management** | Redux | Latest | Global state |
| **State Persistence** | Redux Persist | Latest | LocalStorage persistence |
| **UI Library** | Ant Design | 5+ | Component library |
| **Icons** | Ant Design Icons | Latest | Icon set |
| **PDF Viewer** | pdfjs-dist | Latest | PDF rendering |
| **Office Parser** | xlsx, docx-preview | Latest | Office file parsing |
| **HTTP Client** | Fetch API | Native | HTTP requests |
| **Crypto** | Web Crypto API | Native | ECDH, AES-GCM |

### Infrastructure Stack

| Component | Technology | Purpose |
|-----------|------------|---------|
| **Containerization** | Docker | Application packaging |
| **Orchestration** | Docker Compose | Multi-container deployment |
| **Web Server** | Nginx | Static file serving (frontend) |
| **Reverse Proxy** | Nginx (optional) | Load balancing, SSL termination |
| **CI/CD** | GitHub Actions | Automated test + lint on every PR |

---

## Deployment Architecture

### Docker Compose Deployment

The production `docker-compose.yml` defines six services:

```yaml
services:
  postgres:
    image: postgres:16-alpine
    environment:
      POSTGRES_DB: ocrengine
      POSTGRES_USER: ${DB_USER:-ocr}
      POSTGRES_PASSWORD: ${DB_PASSWORD:?required}
    volumes:
      - pg_data:/var/lib/postgresql/data

  redis:
    image: redis:7-alpine
    command: redis-server --appendonly yes --appendfsync everysec
    volumes:
      - redis_data:/data

  minio:
    image: minio/minio
    command: server /data --console-address ":9001"
    environment:
      MINIO_ROOT_USER: ${MINIO_ACCESS_KEY:?required}
      MINIO_ROOT_PASSWORD: ${MINIO_SECRET_KEY:?required}
    volumes:
      - minio_data:/data

  backend:
    build: ./server
    depends_on: [postgres, redis, minio]
    ports: ["8000:8000"]
    environment:
      DATABASE_URL: postgresql://${DB_USER}:${DB_PASSWORD}@postgres/ocrengine
      REDIS_URL: redis://redis:6379/0
      OBJECT_STORAGE_ENABLED: "1"
      AWS_ENDPOINT_URL: http://minio:9000
      AWS_ACCESS_KEY_ID: ${MINIO_ACCESS_KEY}
      AWS_SECRET_ACCESS_KEY: ${MINIO_SECRET_KEY}
      STORAGE_ENCRYPTION_ENABLED: "1"
      STORAGE_ENCRYPTION_KEY: ${STORAGE_ENCRYPTION_KEY:?required}
      JWT_SECRET_KEY: ${JWT_SECRET_KEY:?required}

  celery-worker:
    build: ./server
    command: celery -A app.celery_app worker --loglevel=info
    depends_on: [redis, postgres, minio]
    environment: *backend-env  # same env block as backend

  flower:
    build: ./server
    command: celery -A app.celery_app flower --basic_auth=${FLOWER_USER:-flower}:${FLOWER_PASSWORD:?required}
    ports: ["5555:5555"]
    depends_on: [redis]

  frontend:
    build: ./client
    ports: ["3000:80"]
    depends_on:
      backend:
        condition: service_healthy
    environment:
      VITE_API_URL: http://backend:8000

volumes:
  pg_data:
  redis_data:
  minio_data:
```

### Production Deployment Recommendations

**SSL/TLS Termination:**
```nginx
server {
    listen 443 ssl http2;
    server_name ocr.example.com;

    ssl_certificate /etc/ssl/certs/ocr.crt;
    ssl_certificate_key /etc/ssl/private/ocr.key;

    location /api {
        proxy_pass http://backend:8000;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header Host $host;
    }

    location / {
        proxy_pass http://frontend:80;
    }
}
```

**Required Environment Variables (production):**
```bash
# Security
STORAGE_ENCRYPTION_KEY=<64-hex-chars>   # 32 bytes AES key
STORAGE_ENCRYPTION_ENABLED=1
JWT_SECRET_KEY=<random-secret>

# Database
DATABASE_URL=postgresql://ocr:<password>@postgres/ocrengine

# Redis
REDIS_URL=redis://redis:6379/0

# Object Storage (MinIO / S3)
OBJECT_STORAGE_ENABLED=1
AWS_ENDPOINT_URL=http://minio:9000       # omit for AWS S3
AWS_ACCESS_KEY_ID=<key>
AWS_SECRET_ACCESS_KEY=<secret>
AWS_S3_BUCKET=ocr-documents

# Admin defaults (printed warning if default-only fallback is used)
DEFAULT_ADMIN_USER=admin
DEFAULT_ADMIN_PASS=<secure-password>

# Celery / Flower
FLOWER_PASSWORD=<secure-password>

# OIDC SSO (optional)
OIDC_PROVIDER_URL=https://idp.example.com
OIDC_CLIENT_ID=<client-id>
OIDC_CLIENT_SECRET=<client-secret>
OIDC_REDIRECT_URI=https://ocr.example.com/auth/sso/callback

# Observability (optional)
OTEL_EXPORTER_OTLP_ENDPOINT=http://jaeger:4317

# Paths (auto-detected in Docker image)
TESSERACT_CMD=/usr/bin/tesseract
POPPLER_PATH=/usr/bin
```

---

## Scalability & Performance

### Current Architecture

The system is fully stateless at the API layer — all session state is in Redis, all files are in MinIO, and the database is PostgreSQL. This means **horizontal scaling of both the API and the worker tier is already supported without code changes**.

```
┌──────────────────────────────────────────────────┐
│           Load Balancer (Nginx)                  │
└────────────┬─────────────────────────────────────┘
             │
       ┌─────┴─────┬─────────┐
       ↓           ↓         ↓
┌────────────┐ ┌────────────┐ ┌────────────────────┐
│ FastAPI    │ │ FastAPI    │ │ Celery Workers     │
│ Instance 1 │ │ Instance N │ │ (scale separately) │
└──────┬─────┘ └──────┬─────┘ └────────┬───────────┘
       │              │                │
       └──────────────┴────────────────┘
                      ↓
┌─────────────────────────────────────────────────┐
│  PostgreSQL 16   │  Redis 7   │  MinIO / S3     │
│  (app data)      │  (broker,  │  (document      │
│                  │   sessions)│   files)        │
└─────────────────────────────────────────────────┘
```

### Remaining Scaling Bottlenecks

| Bottleneck | Notes |
|------------|-------|
| **Kubernetes / Helm** | Current deployment is Docker Compose. For auto-scaling worker pods based on queue depth, a Helm chart + KEDA is the next step. |
| **PostgreSQL connection pooling** | Under high concurrency, add PgBouncer in front of PostgreSQL. |
| **CDN for static assets** | Frontend `dist/` is served by Nginx; a CDN improves global latency. |
| **OCR throughput** | Each document is CPU-bound. Scale Celery workers horizontally; consider GPU-accelerated OCR for high volume. |
- SQLite database (single-writer)
- File-based storage (local volumes)
- Synchronous OCR processing per document

**Bottlenecks:**
- OCR processing (CPU-intensive)
- Large PDF files (memory-intensive)
- Concurrent uploads (single background worker)

### Scalability Recommendations

**Horizontal Scaling:**
```
┌──────────────────────────────────────────────────┐
│             Load Balancer (Nginx)                │
└────────────┬─────────────────────────────────────┘
             │
       ┌─────┴─────┬─────────┬─────────┐
       ↓           ↓         ↓         ↓
┌────────────┐ ┌────────────┐ ┌────────────┐
│ FastAPI    │ │ FastAPI    │ │ FastAPI    │
│ Instance 1 │ │ Instance 2 │ │ Instance N │
└──────┬─────┘ └──────┬─────┘ └──────┬─────┘
       │              │              │
       └──────────────┴──────────────┘
                      ↓
       ┌──────────────────────────────┐
       │  Shared Storage (NFS/S3)     │
       │  Shared Database (PostgreSQL)│
       │  Message Queue (RabbitMQ)    │
       └──────────────────────────────┘
```

**Database Migration:**
- Replace SQLite with PostgreSQL
- Maintain encryption with pgcrypto extension
- Enable connection pooling

**Object Storage:**
- Move file_data to S3/MinIO
- Store encryption keys in secure key vault
- Maintain metadata in database

**Job Queue:**
- Implement RabbitMQ/Celery for OCR jobs
- Horizontal scaling of worker processes
- Priority queues for different document types

**Caching:**
- Redis for session storage
- CDN for static assets
- Query result caching

---

## Appendices

### A. API Endpoint Reference

See `DEVELOPER_GUIDE.md` for complete API documentation.

### B. Database Migrations

Schema changes are managed via Alembic. Revision files live in `server/migrations/versions/`. The Docker entrypoint runs `alembic upgrade head` before starting Uvicorn. To create a new revision:

```bash
cd server
alembic revision --autogenerate -m "add_my_column"
alembic upgrade head
```

### C. Security Considerations

- Always deploy with HTTPS in production
- Rotate JWT secret keys periodically
- Monitor failed authentication attempts
- Implement rate limiting on authentication endpoints
- Regular security audits of dependencies
- Backup encryption keys securely

### D. Performance Tuning

- Adjust Tesseract DPI based on document quality (default: 300)
- Configure SQLite WAL mode for better concurrency
- Tune background worker count based on CPU cores
- Implement document size limits for uploads
- Consider OCR result caching for identical documents

---

**Document Version:** 2.0  
**Last Updated:** May 14, 2026  
**Maintained By:** Development Team
