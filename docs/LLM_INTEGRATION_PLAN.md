# LLM Integration Plan (Ollama + Claude) — UI-Driven Configuration

## Overview

Integrate Ollama (local models) and Anthropic Claude as optional extraction backends alongside Tesseract OCR. Providers are configured and monitored entirely through the admin UI — no environment variable editing required.

**How it fits into the pipeline:**
```
Tesseract OCR → text
    └─► regex / spaCy NER / alias strategies  (per field)
            └─► LLM backfill  (fields still missing or confidence < threshold)
                    └─► final extracted fields
```

---

## Phase 1 — Database: Persist LLM Settings

### 1.1 New table `llm_settings`

| Column | Type | Notes |
|--------|------|-------|
| `id` | INTEGER PK | always 1 (single-row config) |
| `provider` | TEXT | `"none"` \| `"ollama"` \| `"claude"` |
| `ollama_base_url` | TEXT | default `http://localhost:11434` |
| `ollama_model` | TEXT | e.g. `llama3.2`, `mistral`, `phi3` |
| `anthropic_model` | TEXT | e.g. `claude-3-5-haiku-20241022` |
| `anthropic_api_key_enc` | TEXT | AES-256-GCM encrypted via `crypto.py` |
| `fallback_threshold` | REAL | fields below this confidence go to LLM (default `0.5`) |
| `confidence_score` | REAL | score assigned to LLM results (default `0.8`) |
| `timeout_seconds` | INTEGER | HTTP timeout (default `30`) |
| `max_tokens` | INTEGER | default `2048` |
| `updated_at` | DATETIME | |
| `updated_by` | TEXT | username |

### 1.2 Migration

Add migration in `server/app/database.py` (or an Alembic migration file) to `CREATE TABLE IF NOT EXISTS llm_settings (...)`.

---

## Phase 2 — Backend: `llm_extractor.py`

### 2.1 Create `server/app/postprocessing/llm_extractor.py`

Responsibilities:
- Read config from DB at call time (60-second in-memory cache); fall back to env vars if no DB row exists.
- Build a structured JSON-extraction prompt from schema fields + OCR text.
- Call Ollama (`POST /api/chat`) or Claude (Anthropic SDK / raw httpx).
- Parse and return `Dict[str, Optional[str]]`.

Key functions:
```python
def llm_extract_fields(text, schema, document_type) -> Dict[str, Optional[str]]
def is_available() -> bool        # True when provider != "none" and key is set
def provider_name() -> str        # e.g. "ollama/llama3.2"
def test_connection() -> dict     # {"ok": bool, "latency_ms": int, "model": str}
```

### 2.2 Wire into `enhanced_extractor.py`

After the per-field ensemble loop inside `extract_fields_with_confidence()`, add an LLM backfill pass:

```python
if llm_is_available():
    weak = {f for f, m in metadata.items() if m["confidence"] < threshold}
    if weak:
        llm_results = llm_extract_fields(text, sub_schema(weak), document_type)
        # merge results into data / metadata with method="llm"
```

---

## Phase 3 — Backend: API Routes

New file: `server/app/routes/llm.py`  
Register in `server/app/main.py` under prefix `/api/llm`.  
All endpoints require **admin** role.

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/api/llm/config` | Return current config (API key masked as `"••••••"`) |
| `PUT` | `/api/llm/config` | Save provider + all settings; encrypts API key before storing |
| `POST` | `/api/llm/test` | Test live connection → `{ok, latency_ms, model, error?}` |
| `GET` | `/api/llm/models` | Fetch available Ollama models via `GET /api/tags`; returns `["llama3.2", ...]` |
| `POST` | `/api/llm/extract/{doc_id}` | Re-run LLM extraction on a specific document |

Request/response shapes:

```json
// PUT /api/llm/config
{
  "provider": "ollama",
  "ollama_base_url": "http://localhost:11434",
  "ollama_model": "llama3.2",
  "anthropic_api_key": "sk-ant-...",   // omit or "" to keep existing
  "anthropic_model": "claude-3-5-haiku-20241022",
  "fallback_threshold": 0.5,
  "confidence_score": 0.8,
  "timeout_seconds": 30,
  "max_tokens": 2048
}

// GET /api/llm/config response
{
  "provider": "ollama",
  "ollama_base_url": "http://localhost:11434",
  "ollama_model": "llama3.2",
  "anthropic_api_key": "••••••",        // always masked
  "anthropic_model": "claude-3-5-haiku-20241022",
  "fallback_threshold": 0.5,
  "confidence_score": 0.8,
  "timeout_seconds": 30,
  "max_tokens": 2048
}

// POST /api/llm/test response
{ "ok": true, "latency_ms": 312, "model": "llama3.2" }
// or on failure:
{ "ok": false, "error": "Cannot reach Ollama at http://localhost:11434" }
```

---

## Phase 4 — Frontend: Service Layer

New file: `client/src/services/llmService.js`

```js
export const getLLMConfig    = ()       => api.get('/llm/config')
export const saveLLMConfig   = (body)   => api.put('/llm/config', body)
export const testLLMConfig   = ()       => api.post('/llm/test')
export const getLLMModels    = ()       => api.get('/llm/models')
export const reextractWithLLM = (docId) => api.post(`/llm/extract/${docId}`)
```

---

## Phase 5 — Frontend: LLM Settings Page

New page: `client/src/pages/llm-settings/`

```
client/src/pages/llm-settings/
    LLMSettingsPage.jsx     ← main page component
    LLMSettingsPage.css
    useLLMSettings.js       ← state hook (form dirty tracking, save/test)
```

### UI Layout

```
┌─ LLM Extraction Settings ──────────────────────────────────────────┐
│                                                                      │
│  Provider                                                            │
│  ○ None (disabled)    ● Ollama (local)    ○ Claude (Anthropic API)  │
│                                                                      │
│  ── Ollama Settings ──────────────────────────────────────────────  │
│  Base URL   [http://localhost:11434          ]                       │
│  Model      [llama3.2 ▾] (dropdown, fetched from /api/llm/models)   │
│             [↻ Refresh models]                                       │
│  [ Test Connection ]  ✓ Connected · llama3.2 · 312ms                │
│                                                                      │
│  ── Advanced ▸ (collapsed by default) ─────────────────────────────  │
│  Fallback threshold   [0.5]  (fields below this go to LLM)          │
│  LLM confidence score [0.8]  (score assigned to LLM results)        │
│  Timeout (seconds)    [30 ]                                          │
│  Max tokens           [2048]                                         │
│                                                                      │
│  [ Save Settings ]                                                   │
└──────────────────────────────────────────────────────────────────────┘
```

When **Claude** is selected instead of Ollama:
- Replace Base URL + Model dropdown with:
  - **API Key** — password input; shows `●●●●●● saved` if key is already stored
  - **Model** — static dropdown: `claude-3-5-haiku-20241022` / `claude-3-5-sonnet-20241022` / `claude-opus-4-5`

---

## Phase 6 — Frontend: Document Viewer Enhancements

### 6.1 Method badge on extracted fields

In the document viewer field list, show a small badge on fields extracted by the LLM:

```jsx
{field.method === 'llm' && (
  <Badge variant="purple" title="Extracted by LLM">LLM</Badge>
)}
```

### 6.2 "Re-extract with LLM" button

On the document detail / viewer page, add a button in the actions bar:

```jsx
<Button onClick={() => reextractWithLLM(docId)} disabled={!llmAvailable}>
  Re-extract with LLM
</Button>
```

- Disabled with tooltip `"LLM provider not configured"` when no provider is active.
- On success: refreshes field values in the viewer.

---

## Phase 7 — Navigation & RBAC

### 7.1 Route

Add to `client/src/app/router.jsx`:
```jsx
{ path: '/settings/llm', element: <LLMSettingsPage /> }
```

### 7.2 Admin sidebar link

In `client/src/pages/admin-panel/`, add a **"LLM Settings"** link inside the existing sidebar navigation, behind a `<PermissionGate permission="llm:config:read">` guard.

### 7.3 Permissions

Add to `client/src/constants/` and server RBAC:
- `llm:config:read` — view provider status and settings
- `llm:config:write` — save settings, run test connection
- `llm:extract` — trigger manual LLM re-extraction

---

## Phase 8 — Dependencies

### Backend (`server/requirements.txt`)

```
anthropic>=0.40.0   # optional: only needed when LLM_PROVIDER=claude
                    # if not installed, falls back to raw httpx
```

### Ollama

No Python package needed — communicates via HTTP. User installs Ollama separately:
```bash
# macOS / Linux
curl -fsSL https://ollama.com/install.sh | sh
ollama pull llama3.2   # or mistral, phi3, gemma2, …
```

---

## Implementation Order

```
1.  DB migration          → llm_settings table
2.  llm_extractor.py      → core module (Ollama + Claude + DB config)
3.  enhanced_extractor.py → LLM backfill pass after ensemble
4.  routes/llm.py         → 5 API endpoints
5.  main.py               → register /api/llm router
6.  llmService.js         → frontend API wrapper
7.  useLLMSettings.js     → form state hook
8.  LLMSettingsPage.jsx   → settings UI
9.  router.jsx            → add /settings/llm route
10. admin-panel sidebar   → "LLM Settings" link + PermissionGate
11. document viewer       → LLM badge on fields
12. document detail       → "Re-extract with LLM" button
13. requirements.txt      → anthropic optional dep
```

---

## Environment Variable Fallbacks

DB settings override env vars. If no DB row exists, the module falls back to:

| Variable | Default | Purpose |
|----------|---------|---------|
| `LLM_PROVIDER` | `none` | `ollama` \| `claude` \| `none` |
| `OLLAMA_BASE_URL` | `http://localhost:11434` | Ollama server URL |
| `OLLAMA_MODEL` | `llama3.2` | Model name |
| `ANTHROPIC_API_KEY` | _(empty)_ | Anthropic secret key |
| `ANTHROPIC_MODEL` | `claude-3-5-haiku-20241022` | Claude model |
| `LLM_TIMEOUT` | `30` | HTTP timeout in seconds |
| `LLM_MAX_TOKENS` | `2048` | Max response tokens |
| `LLM_CONFIDENCE` | `0.80` | Score assigned to LLM results |
| `LLM_FALLBACK_THRESHOLD` | `0.50` | Confidence below which LLM is tried |
