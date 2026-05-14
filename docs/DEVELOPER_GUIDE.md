# OCR Engine - Developer Guide

**Version:** 2.0  
**Last Updated:** May 14, 2026  
**Audience:** Software Developers

---

## Table of Contents

1. [Getting Started](#getting-started)
2. [Development Environment Setup](#development-environment-setup)
3. [Running the Application](#running-the-application)
4. [API Reference](#api-reference)
5. [Database Operations](#database-operations)
6. [Adding New Features](#adding-new-features)
7. [Testing](#testing)
8. [Deployment](#deployment)
9. [Troubleshooting](#troubleshooting)

---

## Getting Started

### Prerequisites

**Backend Requirements:**
- Python 3.11 or higher
- Tesseract OCR 5.x+ installed
- Poppler utils (for PDF processing)
- Virtual environment (venv or similar)
- Docker + Docker Compose (recommended for PostgreSQL, Redis, MinIO)

**Frontend Requirements:**
- Node.js 20+ and npm
- Modern web browser

**Development Tools:**
- Git
- VS Code (recommended) or your preferred IDE
- Docker and Docker Compose (for containerized development)

### Quick Start

```bash
# Clone the repository
git clone <repository-url>
cd OCR

# Start backing services (PostgreSQL, Redis, MinIO)
docker-compose -f docker-compose.dev.yml up -d postgres redis minio

# Backend setup
cd server
python -m venv .venv
source .venv/bin/activate  # On Windows: .venv\Scripts\activate
pip install -r requirements.txt

# Run Alembic migrations
alembic upgrade head

# Download spaCy model (optional, for ML-based extraction)
python -m spacy download en_core_web_sm

# Frontend setup
cd ../client
npm install

# Run all services
# Terminal 1 (Backend)
cd server
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000

# Terminal 2 (Celery worker)
cd server
celery -A app.celery_app worker --loglevel=info

# Terminal 3 (Frontend)
cd client
npm run dev
```

Access the application at `http://localhost:5173` (Vite dev server).

---

## Development Environment Setup

### Windows Setup

**1. Install Tesseract OCR:**
```powershell
# Download from: https://github.com/UB-Mannheim/tesseract/wiki
# Install to: C:\Program Files\Tesseract-OCR

# Verify installation
tesseract --version
```

**2. Install Poppler:**
```powershell
# Download from: https://github.com/oschwartz10612/poppler-windows/releases
# Extract to: C:\poppler-25.12.0

# Add to PATH or set environment variable
$env:POPPLER_PATH = "C:\poppler-25.12.0\Library\bin"
```

**3. Set up Python environment:**
```powershell
# Navigate to server directory
cd server

# Create virtual environment
python -m venv .venv

# Activate virtual environment
.venv\Scripts\Activate.ps1

# Install dependencies
pip install -r requirements.txt
```

### Linux/macOS Setup

**1. Install Tesseract:**
```bash
# Ubuntu/Debian
sudo apt-get update
sudo apt-get install tesseract-ocr tesseract-ocr-eng

# macOS
brew install tesseract
```

**2. Install Poppler:**
```bash
# Ubuntu/Debian
sudo apt-get install poppler-utils

# macOS
brew install poppler
```

**3. Set up Python environment:**
```bash
cd server
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

### Environment Variables

Create a `.env` file in the `server` directory (or export directly):

```bash
# Security (required in production)
STORAGE_ENCRYPTION_KEY=<64-hex-characters>  # 32 bytes; generate: openssl rand -hex 32
STORAGE_ENCRYPTION_ENABLED=1
JWT_SECRET_KEY=<random-secret-string>

# Database (defaults to SQLite when unset — local dev only)
DATABASE_URL=postgresql://ocr:password@localhost:5432/ocrengine

# Redis / Celery
REDIS_URL=redis://localhost:6379/0

# Object Storage (MinIO / S3)
OBJECT_STORAGE_ENABLED=1
AWS_ENDPOINT_URL=http://localhost:9000        # omit for AWS S3
AWS_ACCESS_KEY_ID=minioadmin
AWS_SECRET_ACCESS_KEY=minioadmin
AWS_S3_BUCKET=ocr-documents

# Admin defaults
DEFAULT_ADMIN_USER=admin
DEFAULT_ADMIN_PASS=Admin@changeme!

# OIDC SSO (optional)
OIDC_PROVIDER_URL=https://idp.example.com
OIDC_CLIENT_ID=<client-id>
OIDC_CLIENT_SECRET=<client-secret>
OIDC_REDIRECT_URI=http://localhost:5173/auth/sso/callback

# Observability (optional)
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4317

# Paths (auto-detected)
TESSERACT_CMD=/usr/bin/tesseract
POPPLER_PATH=/usr/bin
```

### VS Code Configuration

Create `.vscode/settings.json`:

```json
{
  "python.defaultInterpreterPath": "${workspaceFolder}/server/.venv/Scripts/python.exe",
  "python.analysis.extraPaths": [
    "${workspaceFolder}/server"
  ],
  "python.linting.enabled": true,
  "python.linting.pylintEnabled": false,
  "python.linting.flake8Enabled": true,
  "editor.formatOnSave": true,
  "python.formatting.provider": "black"
}
```

---

## Running the Application

### Development Mode

**Start backing services:**
```bash
docker-compose -f docker-compose.dev.yml up -d postgres redis minio
```

**Run Alembic migrations (first time and after schema changes):**
```bash
cd server
alembic upgrade head
```

**Backend (FastAPI with hot reload):**
```bash
cd server
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

**Celery worker (OCR background jobs):**
```bash
cd server
celery -A app.celery_app worker --loglevel=info
```

**Frontend (Vite with HMR):**
```bash
cd client
npm run dev
```

**Flower (Celery monitoring UI, optional):**
```bash
cd server
celery -A app.celery_app flower
# Open http://localhost:5555
```

### Production Mode

**Using Docker Compose:**
```bash
# Build and start all services
docker-compose up --build

# Run in detached mode
docker-compose up -d

# View logs
docker-compose logs -f

# Stop services
docker-compose down
```

**Manual Production Build:**

Backend:
```bash
cd server
pip install -r requirements.txt
uvicorn app.main:app --host 0.0.0.0 --port 8000 --workers 4
```

Frontend:
```bash
cd client
npm run build
# Serve the 'dist' folder with nginx or similar
```

### Environment-Specific Configuration

**Development (`docker-compose.dev.yml`):**
```bash
docker-compose -f docker-compose.dev.yml up
```

**Production (`docker-compose.yml`):**
```bash
docker-compose up -d
```

---

## API Reference

### Authentication Endpoints

#### 1. Check System Status
```http
GET /auth/status
```

**Response:**
```json
{
  "configured": true,
  "first_run": false
}
```

#### 2. Create First Admin (First-Run Setup)
```http
POST /auth/setup
Content-Type: application/json

{
  "username": "admin",
  "password": "SecurePassword123!",
  "email": "admin@example.com",
  "first_name": "Admin",
  "last_name": "User"
}
```

**Response:**
```json
{
  "message": "Admin user created successfully",
  "username": "admin"
}
```

#### 3. Login
```http
POST /auth/login
Content-Type: application/json

{
  "username": "admin",
  "password": "SecurePassword123!"
}
```

**Response:**
```json
{
  "temp_token": "<jwt-temp-token>",
  "requires_mfa_setup": true,
  "requires_mfa_verification": false
}
```

#### 4. MFA Setup (First-Time)
```http
GET /auth/mfa/setup
Authorization: Bearer <temp-token>
```

**Response:**
```json
{
  "secret": "BASE32ENCODEDSECRET",
  "qr_uri": "otpauth://totp/OCR%20Engine:admin?secret=..."
}
```

#### 5. MFA Confirmation
```http
POST /auth/mfa/confirm
Content-Type: application/json
Authorization: Bearer <temp-token>

{
  "code": "123456"
}
```

**Response:**
```json
{
  "access_token": "<jwt-access-token>",
  "user": {
    "username": "admin",
    "roles": ["admin"],
    "first_name": "Admin",
    "last_name": "User"
  }
}
```

#### 6. MFA Verification (Subsequent Logins)
```http
POST /auth/mfa/validate
Content-Type: application/json
Authorization: Bearer <temp-token>

{
  "code": "123456"
}
```

**Response:** Same as MFA confirmation

#### 7. Get Current User
```http
GET /auth/me
Authorization: Bearer <access-token>
```

**Response:**
```json
{
  "username": "admin",
  "roles": ["admin"],
  "first_name": "Admin",
  "last_name": "User",
  "email": "admin@example.com",
  "mfa_confirmed": 1
}
```

### Document Management Endpoints

#### 8. Upload Document
```http
POST /upload?process_ocr=true&lang=eng
Authorization: Bearer <access-token>
Content-Type: multipart/form-data

file: <binary-file-data>
```

**Response:**
```json
{
  "id": "doc-uuid",
  "name": "invoice.pdf",
  "status": "processing",
  "size_bytes": 1024000,
  "size_display": "1.00 MB",
  "uploaded_at": "2026-04-29T10:00:00Z",
  "url": "/api/document/doc-uuid"
}
```

#### 9. List Documents
```http
GET /documents
Authorization: Bearer <access-token>
```

**Response:**
```json
{
  "documents": [
    {
      "id": "doc-uuid",
      "name": "invoice.pdf",
      "doc_type": "invoice",
      "status": "completed",
      "size_display": "1.00 MB",
      "uploaded_at": "2026-04-29T10:00:00Z"
    }
  ]
}
```

#### 10. Get Document Details
```http
GET /document/{id}
Authorization: Bearer <access-token>
```

**Response:**
```json
{
  "id": "doc-uuid",
  "name": "invoice.pdf",
  "doc_type": "invoice",
  "mime_type": "application/pdf",
  "status": "completed",
  "size_bytes": 1024000,
  "size_display": "1.00 MB",
  "uploaded_at": "2026-04-29T10:00:00Z",
  "lang": "eng",
  "extract_data": {
    "invoice_number": "INV-001",
    "amount": 1500.00,
    "date": "2026-04-29"
  }
}
```

#### 11. Get OCR Text
```http
GET /ocr/{id}
Authorization: Bearer <access-token>
```

**Response:**
```json
{
  "id": "doc-uuid",
  "text": "Full extracted OCR text content..."
}
```

#### 12. Download Original File
```http
GET /file/{id}
Authorization: Bearer <access-token>
```

**Response:** Binary file download

#### 13. Reprocess OCR
```http
POST /ocr/{id}/reprocess?lang=eng
Authorization: Bearer <access-token>
```

**Response:**
```json
{
  "message": "OCR reprocessing started",
  "job_id": "job-uuid"
}
```

#### 14. Delete Document
```http
DELETE /document/{id}
Authorization: Bearer <access-token>
```

**Response:**
```json
{
  "message": "Document deleted successfully"
}
```

### Post-Processing Endpoints

#### 15. Process Document
```http
POST /postprocess/{id}?doc_type=invoice
Authorization: Bearer <access-token>
```

**Response:**
```json
{
  "document_type": "invoice",
  "data": {
    "invoice_number": "INV-001",
    "amount": 1500.00,
    "date": "2026-04-29"
  },
  "candidates": {
    "invoice_number": ["INV-001", "INV001"]
  },
  "valid": true,
  "errors": []
}
```

#### 16. List Schemas
```http
GET /schemas
Authorization: Bearer <access-token>
```

**Response:**
```json
{
  "schemas": [
    {
      "doc_type": "invoice",
      "updated_at": "2026-04-29T10:00:00Z"
    }
  ]
}
```

#### 17. Get Schema
```http
GET /schemas/{doc_type}
Authorization: Bearer <access-token>
```

**Response:**
```json
{
  "doc_type": "invoice",
  "fields": {
    "invoice_number": {
      "type": "string",
      "aliases": ["invoice no", "inv #"],
      "regex": "INV[0-9]{6}"
    },
    "amount": {
      "type": "number",
      "aliases": ["total", "amount due"]
    }
  }
}
```

#### 18. Create/Update Schema
```http
PUT /schemas/{doc_type}
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "doc_type": "invoice",
  "fields": {
    "invoice_number": {
      "type": "string",
      "aliases": ["invoice no"],
      "regex": "INV[0-9]{6}"
    }
  }
}
```

**Response:**
```json
{
  "message": "Schema saved successfully",
  "doc_type": "invoice"
}
```

### Rules Engine Endpoints

#### 19. List Rules
```http
GET /rules?document_type=invoice&active_only=true
Authorization: Bearer <access-token>
```

**Response:**
```json
{
  "rules": [
    {
      "id": "rule-uuid",
      "name": "High Amount Alert",
      "document_type": "invoice",
      "priority": 10,
      "is_active": 1,
      "created_at": "2026-04-29T10:00:00Z"
    }
  ]
}
```

#### 20. Create Rule
```http
POST /rules
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "name": "High Amount Alert",
  "document_type": "invoice",
  "priority": 10,
  "conditions": {
    "mode": "all",
    "children": [
      {"field": "amount", "operator": ">=", "value": 5000}
    ]
  },
  "actions": {
    "flag": true,
    "notify": "admin"
  }
}
```

**Response:**
```json
{
  "id": "rule-uuid",
  "name": "High Amount Alert",
  "created_at": "2026-04-29T10:00:00Z"
}
```

#### 21. Test Rules
```http
POST /rules/test
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "document_type": "invoice",
  "data": {
    "amount": 6000,
    "status": "pending"
  }
}
```

**Response:**
```json
{
  "matched_rules": [
    {
      "rule_id": "rule-uuid",
      "rule_name": "High Amount Alert",
      "actions": {"flag": true, "notify": "admin"}
    }
  ],
  "actions_applied": ["flag", "notify"]
}
```

### Workflow Engine Endpoints

#### 22. Create Workflow
```http
POST /workflows
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "name": "Invoice Processing",
  "document_type": "invoice",
  "definition": {
    "nodes": [
      {
        "id": "n1",
        "type": "rule_check",
        "name": "Check Amount",
        "config": {"rules": ["rule-uuid"]}
      }
    ],
    "edges": [
      {"from": "n1", "to": "n2"}
    ],
    "start_node": "n1"
  }
}
```

**Response:**
```json
{
  "id": "workflow-uuid",
  "name": "Invoice Processing",
  "created_at": "2026-04-29T10:00:00Z"
}
```

#### 23. Execute Workflow
```http
POST /workflows/execute
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "workflow_id": "workflow-uuid",
  "input_data": {
    "document_id": "doc-uuid",
    "amount": 1500
  }
}
```

**Response:**
```json
{
  "execution_id": "exec-uuid",
  "status": "completed",
  "final_result": {
    "approved": true,
    "routing": "standard_queue"
  }
}
```

### Admin Endpoints

#### 24. List Users
```http
GET /admin/users
Authorization: Bearer <access-token>
```

**Response:**
```json
{
  "users": [
    {
      "username": "john.doe",
      "roles": ["user"],
      "is_active": 1,
      "email": "john@example.com",
      "created_at": "2026-04-29T10:00:00Z"
    }
  ]
}
```

#### 25. Create User
```http
POST /admin/users
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "username": "john.doe",
  "password": "SecurePass123!",
  "roles": ["user"],
  "email": "john@example.com",
  "first_name": "John",
  "last_name": "Doe"
}
```

**Response:**
```json
{
  "username": "john.doe",
  "created_at": "2026-04-29T10:00:00Z"
}
```

### New Endpoints in v2.0

#### SSO Endpoints
```http
GET /auth/sso/login
# Redirects browser to OIDC provider

GET /auth/sso/callback?code=<code>&state=<state>
# Called by OIDC provider; returns access_token

GET /auth/sso/providers
# Returns list of configured OIDC providers
```

#### Document Version History
```http
GET /documents/{id}/versions
Authorization: Bearer <access-token>
# Returns list of versions

GET /documents/{id}/versions/{version_num}
Authorization: Bearer <access-token>
# Returns specific version's OCR text and extracted data
```

#### Underwriting
```http
POST /underwriting/evaluate
Authorization: Bearer <access-token>
Content-Type: application/json

{
  "document_id": "doc-uuid",
  "insured_name": "Acme Corp",
  "coverage_type": "GL",
  "coverage_amount": 1000000,
  "years_in_business": 8,
  "annual_revenue": 2500000,
  "prior_loss_ratio": 0.35,
  "state": "TX"
}
```

**Response:**
```json
{
  "decision": "APPROVE",
  "risk_score": 72.4,
  "risk_tier": "STANDARD",
  "reason_codes": [],
  "premium_indication": {
    "min": 12500,
    "max": 15000
  },
  "factors": {
    "years_in_business": 0.85,
    "loss_ratio": 0.90,
    "revenue": 0.78
  }
}
```

```http
GET  /underwriting/appetite-rules
POST /underwriting/appetite-rules
PUT  /underwriting/appetite-rules/{rule_id}
DELETE /underwriting/appetite-rules/{rule_id}
```

#### Tenant Management
```http
GET    /tenants              # List tenants (admin only)
POST   /tenants              # Create tenant
GET    /tenants/{id}
PUT    /tenants/{id}
DELETE /tenants/{id}
```

The application uses PostgreSQL 16 in production (SQLite when `DATABASE_URL` is not set). Schema migrations are managed by **Alembic**.

### Running Migrations

```bash
cd server

# Apply all pending migrations
alembic upgrade head

# Create a new migration (after changing database.py DDL)
alembic revision --autogenerate -m "add_my_column"

# Rollback one revision
alembic downgrade -1
```

### Accessing the Database

```python
from app.database import get_db

# Query documents for a tenant
with get_db() as conn:
    cursor = conn.execute(
        "SELECT id, name, status FROM documents WHERE tenant_id = ? AND status = ?",
        (tenant_id, "completed")
    )
    docs = cursor.fetchall()
    for doc in docs:
        print(doc['name'], doc['uploaded_at'])
```

### Common Queries

**Get all documents for a tenant:**
```python
with get_db() as conn:
    docs = conn.execute(
        "SELECT id, name, status FROM documents WHERE tenant_id = ? ORDER BY uploaded_at DESC",
        (tenant_id,)
    ).fetchall()
```

**Get failed OCR jobs:**
```python
with get_db() as conn:
    failed_jobs = conn.execute(
        "SELECT * FROM ocr_jobs WHERE status = 'failed'"
    ).fetchall()
```

**Get active rules for a document type:**
```python
with get_db() as conn:
    rules = conn.execute(
        "SELECT * FROM rules WHERE tenant_id = ? AND document_type = ? AND is_active = 1 ORDER BY priority",
        (tenant_id, "invoice")
    ).fetchall()
```

### Encryption Helpers

```python
from app.crypto import encrypt_bytes, decrypt_bytes

# Encrypt file before storing
file_data = b"File content here"
encrypted = encrypt_bytes(file_data)   # nonce(12) + tag(16) + ciphertext

# Decrypt after retrieving
decrypted = decrypt_bytes(encrypted)
```

### Object Storage

```python
from app.storage import put_document, get_document_object, delete_document_object

# Store encrypted file in MinIO/S3
object_key = await put_document(doc_id, encrypted_bytes)

# Retrieve
encrypted = await get_document_object(object_key)
raw = decrypt_bytes(encrypted)

# Delete
await delete_document_object(object_key)
```

---

## Adding New Features

### Adding a New Route

1. **Create route file** in `server/app/routes/`:

```python
# server/app/routes/my_feature.py
from fastapi import APIRouter, Depends
from typing import Dict
from ..auth import require_auth

router = APIRouter(prefix="/api/my-feature", tags=["My Feature"])

@router.get("/items")
async def list_items(user: Dict = Depends(require_auth)):
    """List items for authenticated user."""
    return {"items": []}

@router.post("/items")
async def create_item(data: dict, user: Dict = Depends(require_auth)):
    """Create a new item."""
    return {"id": "item-uuid", "created": True}
```

2. **Register in main.py**:

```python
# server/app/main.py
from .routes import my_feature

app.include_router(my_feature.router)
```

### Adding a New Schema Field Type

Edit `server/app/postprocessing/extractor.py`:

```python
def extract_custom_type(text: str, field_config: Dict) -> Optional[str]:
    """Extract custom field type."""
    # Your extraction logic
    return extracted_value

# Register in extract_field() method
if field_type == "custom_type":
    return extract_custom_type(text, field_config)
```

### Adding a New Workflow Node Type

Edit `server/app/workflows/engine.py`:

```python
def execute_custom_node(self, node: Dict, state: Dict) -> Dict:
    """Execute custom node type."""
    # Your node logic
    return {
        "status": "success",
        "output": result_data
    }

# Register in execute_node() method
if node_type == "custom_node":
    return self.execute_custom_node(node, state)
```

### Adding a Frontend Page

1. **Create page component**:

```jsx
// client/src/pages/my-feature/MyFeature.jsx
import React from 'react';
import { Card, Button } from 'antd';

export default function MyFeature() {
  return (
    <Card title="My Feature">
      <p>Feature content here</p>
    </Card>
  );
}
```

2. **Add route**:

```jsx
// client/src/app/router.jsx
import MyFeature from '../pages/my-feature/MyFeature';

// Inside routes
<Route path="my-feature" element={
  <PermissionGate routeKey="my_feature">
    <MyFeature />
  </PermissionGate>
} />
```

3. **Add to navigation** (if needed):

```jsx
// client/src/app/AppLayout.jsx
const menuItems = [
  // ...
  {
    key: 'my_feature',
    label: 'My Feature',
    icon: <IconComponent />,
    onClick: () => navigate('/my-feature')
  }
];
```

---

## Testing

### Backend Testing

**Unit Tests:**
```bash
cd server
pytest tests/

# Run specific test file
pytest tests/test_ocr.py

# Run with coverage
pytest --cov=app tests/
```

**Example Test:**
```python
# server/tests/test_ocr.py
import pytest
from app.ocr.engine import run_ocr

def test_ocr_image():
    result = run_ocr("test_files/sample.png", lang="eng")
    assert result is not None
    assert len(result) > 0
```

### Frontend Testing

**Run Tests:**
```bash
cd client
npm test

# Run with coverage
npm test -- --coverage
```

### API Testing with cURL

**Login:**
```bash
curl -X POST http://localhost:8000/auth/login \
  -H "Content-Type: application/json" \
  -d '{"username":"admin","password":"password"}'
```

**Upload Document:**
```bash
curl -X POST http://localhost:8000/upload \
  -H "Authorization: Bearer <token>" \
  -F "file=@document.pdf"
```

### Load Testing

Use tools like Apache Bench or Locust:

```bash
# Install locust
pip install locust

# Run load test
locust -f tests/load_test.py --host=http://localhost:8000
```

---

## Deployment

### Docker Production Build

```bash
# Build images
docker-compose build

# Run in production
docker-compose up -d

# Check logs
docker-compose logs -f backend

# Scale backend
docker-compose up -d --scale backend=3
```

### Manual Deployment

**Backend:**
```bash
# Install dependencies
pip install -r requirements.txt

# Run with gunicorn (production WSGI server)
gunicorn app.main:app \
  --workers 4 \
  --worker-class uvicorn.workers.UvicornWorker \
  --bind 0.0.0.0:8000
```

**Frontend:**
```bash
# Build production bundle
npm run build

# Serve with nginx
cp -r dist/* /var/www/html/
nginx -s reload
```

### Environment Setup for Production

```bash
# Generate secrets
export STORAGE_ENCRYPTION_KEY=$(openssl rand -hex 32)
export JWT_SECRET_KEY=$(openssl rand -hex 32)
export DB_PASSWORD=$(openssl rand -hex 16)
export FLOWER_PASSWORD=$(openssl rand -hex 12)

# Database
export DATABASE_URL=postgresql://ocr:${DB_PASSWORD}@postgres/ocrengine

# Redis
export REDIS_URL=redis://redis:6379/0

# Object Storage
export OBJECT_STORAGE_ENABLED=1
export AWS_ACCESS_KEY_ID=<minio-key>
export AWS_SECRET_ACCESS_KEY=<minio-secret>
export AWS_S3_BUCKET=ocr-documents

# Storage encryption (always on in production)
export STORAGE_ENCRYPTION_ENABLED=1

# Paths
export TESSERACT_CMD=/usr/bin/tesseract
export POPPLER_PATH=/usr/bin
```

---

## Troubleshooting

### Common Issues

**1. Tesseract not found:**
```
Error: Tesseract not found
```

**Solution:**
- Install Tesseract OCR
- Set `TESSERACT_CMD` environment variable
- Update `_TESSERACT_CANDIDATES` in `server/app/ocr/engine.py`

**2. Poppler not found (PDF processing fails):**
```
Error: Unable to convert PDF
```

**Solution:**
- Install Poppler utils
- Set `POPPLER_PATH` environment variable
- Update `_POPPLER_CANDIDATES` in `server/app/ocr/engine.py`

**3. Redis / Celery not reachable:**
```
Kombu error: [Errno 111] Connection refused
```

**Solution:**
- Start Redis: `docker-compose -f docker-compose.dev.yml up -d redis`
- Verify: `redis-cli ping` should return PONG
- Check `REDIS_URL` environment variable

**4. PostgreSQL connection refused:**
```
OperationalError: could not connect to server
```

**Solution:**
- Start PostgreSQL: `docker-compose -f docker-compose.dev.yml up -d postgres`
- Verify `DATABASE_URL` is set; SQLite fallback is used when unset
- Run `alembic upgrade head` after first start

**5. MFA setup issues:**
```
Invalid TOTP code
```

**Solution:**
- Ensure system clock is synchronized
- Check TOTP window (default: ±1 step)
- Verify secret is correctly base32-encoded

**5. Frontend can't connect to backend:**
```
Network Error: Failed to fetch
```

**Solution:**
- Check CORS configuration in `server/app/main.py`
- Verify backend is running: `curl http://localhost:8000/health`
- Check Vite proxy configuration in `client/vite.config.js`

### Debug Mode

**Enable FastAPI debug logging:**
```python
# server/app/main.py
import logging
logging.basicConfig(level=logging.DEBUG)
```

**Enable React DevTools:**
```bash
cd client
npm run dev  # DevTools automatically enabled in development
```

### Logs

**Backend logs:**
```bash
# Development
tail -f server/app.log

# Docker
docker-compose logs -f backend
```

**Frontend logs:**
- Open browser DevTools (F12)
- Check Console tab for errors

### Performance Profiling

**Python profiling:**
```python
import cProfile
import pstats

with cProfile.Profile() as pr:
    # Your code here
    run_ocr("large_file.pdf")

stats = pstats.Stats(pr)
stats.sort_stats('cumulative')
stats.print_stats(20)
```

**Database query profiling:**
```python
import time

start = time.time()
with get_db() as conn:
    result = conn.execute("SELECT * FROM documents").fetchall()
print(f"Query took {time.time() - start:.2f}s")
```

---

## Best Practices

### Code Style

**Python:**
- Follow PEP 8
- Use type hints
- Document functions with docstrings
- Use Black formatter

```python
def process_document(doc_id: str, lang: str = "eng") -> Dict[str, Any]:
    """Process a document with OCR and extraction.
    
    Args:
        doc_id: Document UUID
        lang: OCR language code (default: "eng")
        
    Returns:
        ProcessResult dictionary with extracted data
    """
    pass
```

**JavaScript/React:**
- Use ESLint
- Follow Airbnb style guide
- Use functional components with hooks
- PropTypes or TypeScript for type checking

```jsx
import PropTypes from 'prop-types';

function DocumentCard({ document, onDelete }) {
  // Component logic
}

DocumentCard.propTypes = {
  document: PropTypes.object.isRequired,
  onDelete: PropTypes.func.isRequired,
};
```

### Security

- Never commit secrets to Git
- Use environment variables for sensitive data
- Validate all user input
- Sanitize file uploads
- Implement rate limiting on authentication endpoints
- Regular dependency updates for security patches

### Performance

- Use background tasks for long-running operations
- Implement pagination for large lists
- Cache frequently accessed data
- Optimize database queries with indexes
- Compress large responses

---

## Additional Resources

- **FastAPI Documentation:** https://fastapi.tiangolo.com
- **React Documentation:** https://react.dev
- **Tesseract OCR:** https://github.com/tesseract-ocr/tesseract
- **SQLCipher:** https://www.zetetic.net/sqlcipher/
- **Ant Design:** https://ant.design

---

**Document Version:** 1.0  
**Last Updated:** April 29, 2026  
**Maintained By:** Development Team
