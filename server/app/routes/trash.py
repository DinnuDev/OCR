"""
Recycle Bin routes — list, restore, and permanently delete trashed items.

Soft-deleted folders and documents land here.  Permanent deletion cleans up
both the database rows and any associated object-storage files.
"""
from fastapi import APIRouter, Depends, HTTPException, Request

from ..database import (
    db_empty_trash,
    db_get_document,
    db_get_folder,
    db_list_trash,
    db_permanent_delete_document,
    db_permanent_delete_folder_tree,
    db_restore_document,
    db_restore_folder_tree,
)
from ..rate_limiter import limiter
from ..storage import delete_document_object
from ..tenants import require_tenant_id

router = APIRouter(prefix="/trash", tags=["trash"])


@router.get("")
@limiter.limit("60/minute")
async def list_trash(
    request: Request,
    tenant_id: str = Depends(require_tenant_id),
):
    """Return all top-level trashed folders and documents for the current tenant."""
    return db_list_trash(tenant_id)


# ── Folders ───────────────────────────────────────────────────────────────────

@router.post("/folders/{folder_id}/restore")
@limiter.limit("30/minute")
async def restore_folder(
    request: Request,
    folder_id: str,
    tenant_id: str = Depends(require_tenant_id),
):
    """Restore a trashed folder and all its descendants."""
    folder = db_get_folder(folder_id, tenant_id)
    if not folder:
        raise HTTPException(status_code=404, detail="Folder not found in trash")
    if not folder.get("deleted_at"):
        raise HTTPException(status_code=400, detail="Folder is not in the recycle bin")
    db_restore_folder_tree(folder_id, tenant_id)
    return {"message": "Folder restored", "id": folder_id}


@router.delete("/folders/{folder_id}")
@limiter.limit("20/minute")
async def permanent_delete_folder(
    request: Request,
    folder_id: str,
    tenant_id: str = Depends(require_tenant_id),
):
    """Permanently delete a trashed folder and all its contents."""
    folder = db_get_folder(folder_id, tenant_id)
    if not folder:
        raise HTTPException(status_code=404, detail="Folder not found in trash")
    if not folder.get("deleted_at"):
        raise HTTPException(status_code=400, detail="Folder is not in the recycle bin")
    storage_keys = db_permanent_delete_folder_tree(folder_id, tenant_id)
    for key in storage_keys:
        delete_document_object(key)
    return {"message": "Folder permanently deleted", "id": folder_id}


# ── Documents ─────────────────────────────────────────────────────────────────

@router.post("/documents/{doc_id}/restore")
@limiter.limit("30/minute")
async def restore_document(
    request: Request,
    doc_id: str,
    tenant_id: str = Depends(require_tenant_id),
):
    """Restore a trashed document."""
    doc = db_get_document(doc_id, tenant_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found in trash")
    if not doc.get("deleted_at"):
        raise HTTPException(status_code=400, detail="Document is not in the recycle bin")
    db_restore_document(doc_id, tenant_id)
    return {"message": "Document restored", "id": doc_id}


@router.delete("/documents/{doc_id}")
@limiter.limit("20/minute")
async def permanent_delete_document(
    request: Request,
    doc_id: str,
    tenant_id: str = Depends(require_tenant_id),
):
    """Permanently delete a trashed document."""
    doc = db_get_document(doc_id, tenant_id)
    if not doc:
        raise HTTPException(status_code=404, detail="Document not found in trash")
    if not doc.get("deleted_at"):
        raise HTTPException(status_code=400, detail="Document is not in the recycle bin")
    storage_key = db_permanent_delete_document(doc_id, tenant_id)
    if storage_key:
        delete_document_object(storage_key)
    return {"message": "Document permanently deleted", "id": doc_id}


# ── Empty trash ───────────────────────────────────────────────────────────────

@router.delete("")
@limiter.limit("10/minute")
async def empty_trash(
    request: Request,
    tenant_id: str = Depends(require_tenant_id),
):
    """Permanently delete ALL trashed items for the current tenant."""
    result = db_empty_trash(tenant_id)
    for key in result.get("storage_keys", []):
        delete_document_object(key)
    return {
        "message": "Trash emptied",
        "deleted_folders":   result["deleted_folders"],
        "deleted_documents": result["deleted_documents"],
    }
