# Document Folders & Classification Navigation — Implementation Plan

**Date:** May 17, 2026  
**Scope:** Add a Windows Explorer-style two-panel layout to the Documents page with a deeply-nested folder tree on the left, file grid on the right, and folder-level batch operations (extract, workflow).

---

## 1. Current State Assessment

### What Already Exists

| Feature | State |
|---------|-------|
| `doc_type` column on `documents` | ✅ Set by post-processing classifier (`classifier.py`) |
| Keyword-based classifier | ✅ Handles "invoice", "receipt", "form"; extensible via `register_keywords()` |
| NER extraction model | ✅ `ml_extractor.py` — also identifies doc type |
| Type filter on Documents page | ✅ Flat `<Select>` dropdown only |
| Folder hierarchy | ❌ Does not exist anywhere |
| Tree navigation | ❌ Does not exist |
| Folder-level bulk operations | ❌ Does not exist |
| Document-to-folder assignment | ❌ Does not exist |

### What Classification Does Today

`classifier.py` keyword-scores OCR text and writes the result (e.g. `"invoice"`, `"receipt"`, `"form"`, `"unknown"`) to `documents.doc_type` during post-processing. The `doc_type` field exists in the DB and is returned by `GET /documents`, but the frontend only exposes it as a flat dropdown filter — it is never shown as a badge, a group, or a hierarchy.

---

## 2. Architecture Overview

```
Documents Page
├── Left Panel (~260px) — FolderTree
│   ├── 📁 All Documents            (virtual — shows every doc)
│   ├── 📁 Unclassified             (virtual — folder_id IS NULL AND doc_type = 'unknown')
│   ├── 📂 By Type                  (virtual root — derived from doc_type values)
│   │   ├── 📄 invoice  (12)
│   │   ├── 📄 receipt  (5)
│   │   └── 📄 form     (3)
│   └── 📁 My Folders               (user-created root)
│       ├── 📁 Q1 2026
│       │   ├── 📁 Invoices
│       │   └── 📁 Receipts
│       └── 📁 Claims
│           └── 📁 Pending Review
│               └── 📁 Escalated
└── Right Panel (flex) — DocumentGrid
    ├── Breadcrumb: My Folders / Q1 2026 / Invoices
    ├── Toolbar: [Upload Here] [New Subfolder] [Extract All] [Run Workflow] [⋮]
    └── Card grid / Table view (existing)
        ├── doc card with type badge
        └── right-click: Move to Folder, Extract, View, Delete…
```

---

## 3. Database Changes

### 3.1 New table: `document_folders`

```sql
CREATE TABLE IF NOT EXISTS document_folders (
    id         TEXT PRIMARY KEY,
    tenant_id  TEXT NOT NULL DEFAULT 'default',
    parent_id  TEXT REFERENCES document_folders(id) ON DELETE CASCADE,
    name       TEXT NOT NULL,
    color      TEXT NOT NULL DEFAULT '#1677ff',
    icon       TEXT NOT NULL DEFAULT 'folder',
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    created_by TEXT NOT NULL DEFAULT 'system',
    updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_folders_parent   ON document_folders(parent_id);
CREATE INDEX IF NOT EXISTS idx_folders_tenant   ON document_folders(tenant_id);
```

- `parent_id = NULL` → root-level folder
- Depth is unlimited; cycle-prevention is enforced at the API layer (cannot make a folder its own ancestor)
- `ON DELETE CASCADE` automatically removes all descendant folders when a parent is deleted

### 3.2 Migration: add `folder_id` to `documents`

```sql
ALTER TABLE documents ADD COLUMN folder_id TEXT REFERENCES document_folders(id) ON DELETE SET NULL;
```

Added via `_safe_add_column()` in `init_db()`. NULL means the document sits at the root (unfoldered).

### 3.3 Index

```sql
CREATE INDEX IF NOT EXISTS idx_docs_folder ON documents(folder_id);
```

---

## 4. Backend — New Folder Routes (`server/app/routes/folders.py`)

All endpoints require authentication (inherited from `main.py`). Mutating endpoints additionally validate the `tenant_id` header via `Depends(require_tenant_id)`.

### 4.1 Endpoint Reference

| Method | Path | Description |
|--------|------|-------------|
| `GET` | `/folders` | Return entire folder tree for the tenant |
| `POST` | `/folders` | Create a new folder |
| `PUT` | `/folders/{id}` | Rename / recolor / reorder a folder |
| `DELETE` | `/folders/{id}` | Delete folder; docs move to parent (or root) |
| `POST` | `/folders/{id}/move` | Move folder to a new parent |
| `GET` | `/folders/{id}/documents` | List docs directly in folder (shallow); `?recursive=true` for all descendants |
| `POST` | `/folders/{id}/extract` | Bulk extract all completed docs in folder |
| `POST` | `/folders/{id}/workflow` | Bulk run a workflow on all completed docs in folder |
| `PUT` | `/documents/{id}/folder` | Move a single document into a folder (or to root) |
| `POST` | `/documents/bulk-folder` | Move multiple documents into a folder |

### 4.2 Folder Tree Response Shape

`GET /folders` returns a flat list; the frontend builds the tree:

```json
[
  {
    "id": "f-uuid-1",
    "parent_id": null,
    "name": "Q1 2026",
    "color": "#1677ff",
    "icon": "folder",
    "sort_order": 0,
    "doc_count": 15,
    "created_at": "2026-05-01T10:00:00Z"
  },
  {
    "id": "f-uuid-2",
    "parent_id": "f-uuid-1",
    "name": "Invoices",
    ...
    "doc_count": 8
  }
]
```

`doc_count` is resolved by a `COUNT(*)` join on `documents.folder_id` at query time (or a subtree count when `recursive=true`).

### 4.3 Bulk Extract / Workflow Response

```json
{
  "folder_id": "f-uuid-2",
  "total": 8,
  "queued": 6,
  "skipped": 2,
  "skipped_reason": "status != completed"
}
```

The endpoint iterates all docs in the folder (respecting `recursive`), calls `postProcessDocument()` or enqueues a workflow execution for each completed one, and returns the summary. Long-running batches run in a `BackgroundTask` so the HTTP response is immediate.

### 4.4 Key Implementation Notes

**Cycle prevention** when moving folders:

```python
def _is_ancestor(folder_id: str, candidate_parent_id: str, conn) -> bool:
    """Return True if folder_id is an ancestor of candidate_parent_id."""
    node = candidate_parent_id
    while node is not None:
        if node == folder_id:
            return True
        row = conn.execute(
            "SELECT parent_id FROM document_folders WHERE id=?", [node]
        ).fetchone()
        node = row["parent_id"] if row else None
    return False
```

Called before any `move` operation; returns 400 if a cycle would be created.

**Subtree doc count** (for recursive counts):

```sql
-- Collect all descendant folder IDs using a recursive CTE
WITH RECURSIVE subtree AS (
    SELECT id FROM document_folders WHERE id = ?
    UNION ALL
    SELECT f.id FROM document_folders f
    JOIN subtree s ON f.parent_id = s.id
)
SELECT COUNT(*) FROM documents
WHERE folder_id IN (SELECT id FROM subtree)
  AND tenant_id = ?;
```

SQLite supports recursive CTEs since version 3.8.3 (2013); PostgreSQL supports them natively.

---

## 5. Backend — Changes to Existing Files

### 5.1 `database.py`

- Add `db_create_folder()`, `db_get_folder()`, `db_list_folders()`, `db_update_folder()`, `db_delete_folder()`, `db_move_folder()`, `db_get_folder_tree()` helper functions.
- Add `db_assign_document_folder()` helper.
- Add `_safe_add_column("ALTER TABLE documents ADD COLUMN folder_id TEXT")` in `init_db()`.
- Add `CREATE TABLE IF NOT EXISTS document_folders` DDL in `init_db()`.

### 5.2 `main.py`

```python
from .routes import folders as folders_routes
app.include_router(folders_routes.router, dependencies=[Depends(_require_auth)])
```

### 5.3 `routes/documents.py`

- `db_list_documents()` gains an optional `folder_id` query param. When `folder_id` is omitted, returns all docs for the tenant (existing behaviour). When supplied, returns only docs in that folder.
- `db_insert_document()` gains an optional `folder_id` parameter; when an upload is made inside a folder context, the frontend passes `?folder_id=<id>` on the upload URL and the route stores it.

---

## 6. Frontend — Component Map

```
client/src/
├── pages/documents/
│   ├── Documents.jsx          ← refactored: two-panel layout
│   ├── Documents.css          ← updated
│   ├── FolderTree.jsx         ← NEW
│   ├── FolderTree.css         ← NEW
│   ├── FolderContextMenu.jsx  ← NEW (right-click menu for folder nodes)
│   ├── FolderBulkModal.jsx    ← NEW (Extract All / Run Workflow on folder)
│   ├── MoveDocModal.jsx       ← NEW (move doc(s) to folder picker)
│   ├── ExtractModal.jsx       ← unchanged
│   └── WorkflowRunModal.jsx   ← unchanged
└── services/
    └── folderService.js       ← NEW
```

---

## 7. Frontend — Detailed Component Specs

### 7.1 `Documents.jsx` (refactored layout)

Replace the single-panel layout with a two-panel `Layout` from Ant Design:

```jsx
<Layout style={{ height: '100%' }}>
  <Sider width={260} theme="light" style={{ borderRight: '1px solid #f0f0f0' }}>
    <FolderTree
      selectedNode={selectedNode}
      onSelect={setSelectedNode}
      onRefresh={loadFolders}
    />
  </Sider>
  <Content style={{ padding: 16, overflow: 'auto' }}>
    <FolderBreadcrumb node={selectedNode} />
    <DocumentToolbar node={selectedNode} ... />
    {/* existing card grid / table view */}
  </Content>
</Layout>
```

`selectedNode` is one of:
- `{ type: 'all' }` → show all documents
- `{ type: 'unclassified' }` → show docs with no folder AND doc_type = 'unknown'
- `{ type: 'by-type', docType: 'invoice' }` → show docs where doc_type = 'invoice'
- `{ type: 'folder', id: 'f-uuid-1', name: 'Q1 2026', path: [...] }` → folder from DB

### 7.2 `FolderTree.jsx`

Uses Ant Design `Tree` with `draggable` for reordering:

```jsx
<Tree
  treeData={treeData}
  draggable
  onDrop={handleDrop}          // move folder or document
  selectedKeys={[selectedKey]}
  onSelect={handleSelect}
  onRightClick={showContextMenu}
  showIcon
  titleRender={(node) => (
    <span>
      {node.title}
      <Badge count={node.docCount} size="small" style={{ marginLeft: 6 }} />
    </span>
  )}
/>
```

**Tree structure:**

```
All Documents (virtual, always first)
Unclassified  (virtual)
By Type       (virtual, expandable)
  ├── invoice (12)
  ├── receipt (5)
  └── form    (3)
My Folders    (virtual group header, not selectable)
  ├── 📁 Q1 2026
  │   └── 📁 Invoices
  └── 📁 Claims
```

Virtual nodes have `isVirtual: true` in `treeData`; only real folder nodes have `id`.

**Context menu** (right-click on folder):
- New Subfolder
- Rename
- Change Color
- Extract All in Folder
- Run Workflow on Folder
- Move to…
- ─────────
- Delete Folder

**Context menu** (right-click on document in right panel):
- Open Viewer
- Extract
- Run Workflow
- Move to Folder…
- ─────────
- Download
- Delete

### 7.3 `FolderTree.jsx` — Inline Rename

Double-click a folder name → `<Input>` replaces the label inline; Enter/blur calls `PUT /folders/{id}`.

### 7.4 `MoveDocModal.jsx`

Presents a `TreeSelect` (Ant Design) of all user folders plus "Root (no folder)" so the user can pick a destination. Handles single or multi-selection.

### 7.5 `FolderBulkModal.jsx`

Triggered from folder context menu or toolbar "Extract All":
- Shows folder name, doc count, recursive toggle
- Schema selector (for extract)
- Workflow selector (for workflow run)
- Progress bar: polls `/folders/{id}/extract` result
- Final summary: "6 extracted, 2 skipped (not yet completed)"

### 7.6 `folderService.js`

```js
export const getFolders = () => ...                          // GET /folders
export const createFolder = (name, parentId, color) => ...  // POST /folders
export const updateFolder = (id, patch) => ...              // PUT /folders/{id}
export const deleteFolder = (id) => ...                     // DELETE /folders/{id}
export const moveFolder = (id, newParentId) => ...          // POST /folders/{id}/move
export const getFolderDocuments = (id, recursive) => ...    // GET /folders/{id}/documents
export const extractFolder = (id, schemaId, recursive) => ... // POST /folders/{id}/extract
export const runWorkflowOnFolder = (id, wfId, recursive) => ... // POST /folders/{id}/workflow
export const assignDocumentFolder = (docId, folderId) => ...   // PUT /documents/{docId}/folder
export const bulkAssignFolder = (docIds, folderId) => ...      // POST /documents/bulk-folder
```

---

## 8. Upload "Into Folder" Flow

When a user has a folder selected in the tree and clicks **Upload Here** (or uses the Upload page):

1. Frontend reads `selectedNode.id` from the Documents page state.
2. Upload request becomes `POST /upload?process_ocr=true&folder_id=<id>`.
3. `documents.py` reads `folder_id` from the query param and passes it to `db_insert_document()`.
4. After upload, the document appears in that folder immediately.

---

## 9. Auto-Classification Into Folders (Optional Feature)

A toggleable setting ("Auto-sort by document type") in the Settings panel:

When enabled, after post-processing completes and `doc_type` is set:
1. Look up (or create) a root-level folder matching the `doc_type` name (e.g. "Invoices", "Receipts").
2. Move the document into that folder via `db_assign_document_folder()`.
3. This is a `BackgroundTask` triggered at the end of the OCR/postprocess pipeline.

This is implemented as a flag in `system_settings` table: `key='auto_classify_folders', value='false'`.

---

## 10. Implementation Phases

### Phase 1 — Backend Foundation (2–3 days)

1. **`database.py`**
   - Add `document_folders` DDL + indices to `_DDL` and `_DDL_PG`
   - Add `_safe_add_column("ALTER TABLE documents ADD COLUMN folder_id TEXT")` in `init_db()`
   - Implement all DB helper functions (`db_create_folder`, `db_list_folders`, etc.)
   - Implement recursive CTE for subtree queries

2. **`server/app/routes/folders.py`** — new file
   - All 9 endpoints listed in §4.1
   - Cycle-prevention guard for move operations
   - Background task for bulk extract/workflow

3. **`routes/documents.py`**
   - Add `folder_id` query param to `GET /documents`
   - Add `folder_id` query param to `POST /upload`
   - Add `POST /documents/bulk-folder` endpoint

4. **`main.py`** — register `folders_routes.router`

5. **Tests** — add `tests/test_folders.py` for CRUD, move, cycle-prevention, bulk ops

---

### Phase 2 — Core UI (3–4 days)

1. **`folderService.js`** — all API calls with auth headers
2. **`FolderTree.jsx`** — tree component with virtual nodes, doc counts, context menu
3. **`Documents.jsx`** — refactor to two-panel layout; left panel = FolderTree, right = existing grid
4. **`MoveDocModal.jsx`** — TreeSelect folder picker
5. **Wire up** selectedNode → `GET /folders/{id}/documents` or `GET /documents` filtered
6. **Breadcrumb** component at top of right panel
7. **Toolbar** changes: "Upload Here" button, "New Subfolder" button

---

### Phase 3 — Batch Operations & Polish (2 days)

1. **`FolderBulkModal.jsx`** — Extract All / Run Workflow on folder with progress
2. **Drag-and-drop** documents from right panel into folder nodes in the tree
3. **Multi-select** in right panel → "Move selected (N) to Folder…"
4. **Inline rename** on folder nodes (double-click)
5. **Color picker** in folder context menu (changes folder icon color)
6. **Document type badge** on each card (surface `doc_type` as a small Tag)

---

### Phase 4 — Auto-Classification (1 day, optional)

1. `system_settings` flag `auto_classify_folders`
2. Hook into post-processing pipeline (`tasks.py` / `postprocess.py`) — after `doc_type` is set, call `db_assign_document_folder()` to auto-file the document
3. Admin toggle in Settings page

---

## 11. UI Mockup (ASCII)

```
┌────────────────────────────────────────────────────────────────────────┐
│ Documents                                          [Upload] [New Folder]│
├──────────────────┬─────────────────────────────────────────────────────┤
│ 📋 All Documents │ My Folders / Q1 2026 / Invoices              (8 docs)│
│ 📂 Unclassified  │ [Upload Here] [New Subfolder] [Extract All] [⋮]     │
│ ▼ 📂 By Type     │─────────────────────────────────────────────────────│
│   📄 invoice (12)│ 🔍 Search…          [List] [Cards]  Status▾ Type▾   │
│   📄 receipt  (5)│─────────────────────────────────────────────────────│
│   📄 form     (3)│ ┌──────────┐ ┌──────────┐ ┌──────────┐             │
│ ─────────────── │ │ 📄invoice │ │ 📄invoice │ │ 📄invoice│             │
│ ▼ 📁 My Folders  │ │ inv_2026  │ │ inv_march │ │ aws_bill │             │
│   ▼ 📁 Q1 2026   │ │ ✅ done   │ │ ✅ done   │ │ 🔄 proc  │             │
│     📁 Invoices  │ │ 1.2 MB    │ │ 840 KB    │ │ 2.1 MB   │             │
│     📁 Receipts  │ └──────────┘ └──────────┘ └──────────┘             │
│   ▼ 📁 Claims    │ ┌──────────┐ ┌──────────┐                           │
│     📁 Pending   │ │ 📄receipt │ │ 📄form   │                           │
│       📁 Escalat │ │ receipt01 │ │ acord25  │                           │
│                  │ │ ✅ done   │ │ ✅ done   │                           │
│                  │ │ 230 KB    │ │ 1.8 MB   │                           │
│                  │ └──────────┘ └──────────┘                           │
└──────────────────┴─────────────────────────────────────────────────────┘
```

---

## 12. Key Technical Decisions

| Decision | Choice | Rationale |
|----------|--------|-----------|
| Folder storage | New `document_folders` table | Clean separation; supports arbitrary depth via adjacency list |
| Depth traversal | Recursive CTE (SQLite 3.8.3+ / PostgreSQL) | No application-level recursion needed for counts/queries |
| Virtual nodes | Client-side only | "All Documents", "By Type", "Unclassified" don't need DB rows |
| Drag-and-drop | `onDrop` from Ant Design `Tree` + `POST /folders/{id}/move` | Native support, no extra library |
| Bulk ops | `BackgroundTask` in FastAPI | Returns immediately; frontend polls or shows a toast on completion |
| Cycle check | Walk parent chain in Python before write | Simpler than a DB constraint; max depth in practice is <10 |
| Auto-classify | Optional (`system_settings` flag) | Non-destructive; users may prefer manual organisation |
| Upload into folder | `?folder_id=` query param | Minimal change to existing upload endpoint |

---

## 13. Files Created / Modified

### New files
| File | Description |
|------|-------------|
| `server/app/routes/folders.py` | All folder API endpoints |
| `client/src/pages/documents/FolderTree.jsx` | Left-panel tree component |
| `client/src/pages/documents/FolderTree.css` | Tree styles |
| `client/src/pages/documents/FolderContextMenu.jsx` | Right-click menu |
| `client/src/pages/documents/FolderBulkModal.jsx` | Batch extract / workflow modal |
| `client/src/pages/documents/MoveDocModal.jsx` | Move document(s) to folder modal |
| `client/src/services/folderService.js` | Frontend folder API client |
| `server/tests/test_folders.py` | Backend unit tests |

### Modified files
| File | Change |
|------|--------|
| `server/app/database.py` | New table DDL, `folder_id` migration, DB helpers |
| `server/app/main.py` | Register `folders_routes.router` |
| `server/app/routes/documents.py` | `folder_id` param on upload + list |
| `client/src/pages/documents/Documents.jsx` | Two-panel layout, wire FolderTree |
| `client/src/pages/documents/Documents.css` | Layout styles |
| `client/src/services/documentService.js` | Pass `folder_id` on upload; include `folder_id` in doc response |

---

## 14. Risks & Mitigations

| Risk | Mitigation |
|------|------------|
| Large folder trees causing slow `GET /folders` | Add `doc_count` as a cached integer column on `document_folders`, updated by a trigger or on write |
| Recursive CTE unsupported on very old SQLite | SQLite 3.8.3 is from 2013; add a version check in `database.py` and fall back to a two-query loop if needed |
| Cycle creation on folder move | Mandatory ancestry walk before write; returns 400 with clear message |
| `ON DELETE CASCADE` on `document_folders` deleting nested folders | Expected behaviour; UI warns "This will also delete N sub-folders and their contents" with doc count |
| Existing docs have `folder_id = NULL` | They appear under "All Documents" and "Unclassified"; no migration of existing data required |
