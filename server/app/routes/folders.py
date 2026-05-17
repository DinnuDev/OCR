"""
Folder management routes — CRUD, tree navigation, and batch document operations.

Folders form a tree (arbitrary depth).  The flat list returned by GET /folders
is assembled into a tree on the client side.

All endpoints require the caller to supply a valid tenant context via the
X-Tenant-Id header (enforced by the require_tenant_id dependency).
"""
from typing import Optional

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Request
from pydantic import BaseModel, Field

from ..database import (
    db_assign_document_folder,
    db_bulk_assign_document_folder,
    db_create_folder,
    db_delete_folder,
    db_get_document,
    db_get_folder,
    db_is_ancestor,
    db_list_documents,
    db_list_documents_in_folder_tree,
    db_list_folders,
    db_move_folder,
    db_soft_delete_folder_tree,
    db_update_folder,
    db_get_folder_doc_count,
)
from ..rate_limiter import limiter
from ..tenants import require_tenant_id

router = APIRouter(prefix="/folders", tags=["folders"])


# ── Request / Response models ─────────────────────────────────────────────────

class FolderCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=255)
    parent_id: Optional[str] = None
    color: str = "#1677ff"
    icon: str = "folder"
    sort_order: int = 0


class FolderUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=255)
    color: Optional[str] = None
    icon: Optional[str] = None
    sort_order: Optional[int] = None


class FolderMove(BaseModel):
    new_parent_id: Optional[str] = None


class BulkFolderAssign(BaseModel):
    doc_ids: list[str]
    folder_id: Optional[str] = None


# ── Helper — build flat list with doc_count ───────────────────────────────────

def _enrich_folders(folders: list, tenant_id: str) -> list:
    """Attach direct document count to each folder dict."""
    enriched = []
    for f in folders:
        count = db_get_folder_doc_count(f["id"], tenant_id, recursive=False)
        enriched.append({**f, "doc_count": count})
    return enriched


# ── Routes ────────────────────────────────────────────────────────────────────

@router.get("")
@limiter.limit("100/minute")
async def list_folders(
    request: Request,
    tenant_id: str = Depends(require_tenant_id),
):
    """Return all folders for the current tenant (flat list; tree is assembled client-side)."""
    folders = db_list_folders(tenant_id)
    return {"folders": _enrich_folders(folders, tenant_id), "total": len(folders)}


@router.post("")
@limiter.limit("30/minute")
async def create_folder(
    request: Request,
    body: FolderCreate,
    tenant_id: str = Depends(require_tenant_id),
):
    """Create a new folder (optionally nested under parent_id)."""
    if body.parent_id:
        parent = db_get_folder(body.parent_id, tenant_id)
        if not parent:
            raise HTTPException(status_code=404, detail="Parent folder not found")

    # Prevent duplicate names within the same parent
    siblings = db_list_folders(tenant_id)
    name_lower = body.name.strip().lower()
    for s in siblings:
        if (s.get("parent_id") or None) == (body.parent_id or None) and s["name"].lower() == name_lower:
            raise HTTPException(status_code=409, detail=f"A folder named \"{body.name}\" already exists here.")

    folder = db_create_folder(
        name=body.name,
        tenant_id=tenant_id,
        parent_id=body.parent_id,
        color=body.color,
        icon=body.icon,
        sort_order=body.sort_order,
        created_by="api",
    )
    return folder


@router.put("/{folder_id}")
@limiter.limit("30/minute")
async def update_folder(
    request: Request,
    folder_id: str,
    body: FolderUpdate,
    tenant_id: str = Depends(require_tenant_id),
):
    """Rename, recolor, or reorder a folder."""
    folder = db_get_folder(folder_id, tenant_id)
    if not folder:
        raise HTTPException(status_code=404, detail="Folder not found")

    updates = body.model_dump(exclude_none=True)
    if not updates:
        return folder

    updated = db_update_folder(folder_id, tenant_id, **updates)
    return updated


@router.delete("/{folder_id}")
@limiter.limit("20/minute")
async def delete_folder(
    request: Request,
    folder_id: str,
    tenant_id: str = Depends(require_tenant_id),
):
    """Move a folder and all its contents to the Recycle Bin."""
    folder = db_get_folder(folder_id, tenant_id)
    if not folder:
        raise HTTPException(status_code=404, detail="Folder not found")

    db_soft_delete_folder_tree(folder_id, tenant_id)
    return {"message": "Folder moved to recycle bin", "id": folder_id}


@router.post("/{folder_id}/move")
@limiter.limit("30/minute")
async def move_folder(
    request: Request,
    folder_id: str,
    body: FolderMove,
    tenant_id: str = Depends(require_tenant_id),
):
    """Move a folder to a different parent (or to root if new_parent_id is null).

    Returns 409 if the move would create a cycle.
    """
    folder = db_get_folder(folder_id, tenant_id)
    if not folder:
        raise HTTPException(status_code=404, detail="Folder not found")

    if body.new_parent_id:
        new_parent = db_get_folder(body.new_parent_id, tenant_id)
        if not new_parent:
            raise HTTPException(status_code=404, detail="Target parent folder not found")

    try:
        updated = db_move_folder(folder_id, body.new_parent_id, tenant_id)
    except ValueError as exc:
        raise HTTPException(status_code=409, detail=str(exc))

    return updated


@router.get("/{folder_id}/documents")
@limiter.limit("100/minute")
async def list_folder_documents(
    request: Request,
    folder_id: str,
    recursive: bool = Query(False, description="Include documents in sub-folders"),
    tenant_id: str = Depends(require_tenant_id),
):
    """List documents inside a folder (optionally recursive across all descendants)."""
    folder = db_get_folder(folder_id, tenant_id)
    if not folder:
        raise HTTPException(status_code=404, detail="Folder not found")

    if recursive:
        docs = db_list_documents_in_folder_tree(folder_id, tenant_id)
    else:
        docs = db_list_documents(tenant_id, folder_id=folder_id)

    return {"documents": docs, "total": len(docs), "folder": folder}


# ── Document-folder assignment ────────────────────────────────────────────────

@router.put("/documents/{doc_id}/folder")
@limiter.limit("30/minute")
async def assign_document_to_folder(
    request: Request,
    doc_id: str,
    folder_id: Optional[str] = Query(None, description="Target folder ID; omit or null to move to root"),
    tenant_id: str = Depends(require_tenant_id),
):
    """Assign a single document to a folder (or move to root)."""
    doc = db_get_document(doc_id, tenant_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found")

    if folder_id:
        folder = db_get_folder(folder_id, tenant_id)
        if not folder:
            raise HTTPException(status_code=404, detail="Folder not found")

    db_assign_document_folder(doc_id, folder_id, tenant_id)
    return {"message": "Document moved", "doc_id": doc_id, "folder_id": folder_id}


@router.post("/documents/bulk-folder")
@limiter.limit("20/minute")
async def bulk_assign_documents_to_folder(
    request: Request,
    body: BulkFolderAssign,
    tenant_id: str = Depends(require_tenant_id),
):
    """Move multiple documents to a folder (or root if folder_id is null)."""
    if not body.doc_ids:
        raise HTTPException(status_code=400, detail="No document IDs provided")

    if body.folder_id:
        folder = db_get_folder(body.folder_id, tenant_id)
        if not folder:
            raise HTTPException(status_code=404, detail="Folder not found")

    count = db_bulk_assign_document_folder(body.doc_ids, body.folder_id, tenant_id)
    return {"message": f"Moved {count} document(s)", "count": count, "folder_id": body.folder_id}


# ── Batch operations (extract / workflow) ─────────────────────────────────────

@router.post("/{folder_id}/extract")
@limiter.limit("10/minute")
async def bulk_extract_folder(
    request: Request,
    folder_id: str,
    background_tasks: BackgroundTasks,
    recursive: bool = Query(False),
    schema: Optional[str] = Query(None, description="Schema/doc_type to use for extraction"),
    tenant_id: str = Depends(require_tenant_id),
):
    """Enqueue extraction for all completed documents in a folder."""
    folder = db_get_folder(folder_id, tenant_id)
    if not folder:
        raise HTTPException(status_code=404, detail="Folder not found")

    if recursive:
        docs = db_list_documents_in_folder_tree(folder_id, tenant_id)
    else:
        docs = db_list_documents(tenant_id, folder_id=folder_id)

    completed_docs = [d for d in docs if d["status"] == "completed"]
    if not completed_docs:
        return {"message": "No completed documents to extract", "count": 0}

    async def _run_extractions():
        from ..postprocessing import engine as postprocess_engine
        from ..database import db_get_document
        for doc in completed_docs:
            try:
                postprocess_engine.process_document(doc["id"], schema or doc.get("type"), tenant_id)
            except Exception:
                pass

    background_tasks.add_task(_run_extractions)
    return {
        "message": f"Extraction queued for {len(completed_docs)} document(s)",
        "count": len(completed_docs),
        "folder_id": folder_id,
    }
