import { encryptedFetch } from "../utils/crypto";

const API_BASE = "/api";

// ── Folder CRUD ───────────────────────────────────────────────────────────────

export const getFolders = async () => {
  const res = await encryptedFetch(`${API_BASE}/folders`);
  if (!res.ok) throw new Error("Failed to fetch folders");
  const data = await res.json();
  return data.folders ?? [];
};

export const createFolder = async ({ name, parent_id = null, color = "#1677ff", icon = "folder", sort_order = 0 }) => {
  const res = await encryptedFetch(`${API_BASE}/folders`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, parent_id, color, icon, sort_order }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to create folder");
  }
  return res.json();
};

export const updateFolder = async (folderId, updates) => {
  const res = await encryptedFetch(`${API_BASE}/folders/${folderId}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(updates),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to update folder");
  }
  return res.json();
};

export const deleteFolder = async (folderId) => {
  const res = await encryptedFetch(`${API_BASE}/folders/${folderId}`, {
    method: "DELETE",
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to delete folder");
  }
  return res.json();
};

export const moveFolder = async (folderId, newParentId) => {
  const res = await encryptedFetch(`${API_BASE}/folders/${folderId}/move`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ new_parent_id: newParentId ?? null }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to move folder");
  }
  return res.json();
};

// ── Document assignment ───────────────────────────────────────────────────────

export const assignDocumentToFolder = async (docId, folderId) => {
  const url = folderId
    ? `${API_BASE}/folders/documents/${docId}/folder?folder_id=${folderId}`
    : `${API_BASE}/folders/documents/${docId}/folder`;
  const res = await encryptedFetch(url, { method: "PUT" });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to assign document to folder");
  }
  return res.json();
};

export const bulkAssignDocumentsToFolder = async (docIds, folderId) => {
  const res = await encryptedFetch(`${API_BASE}/folders/documents/bulk-folder`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ doc_ids: docIds, folder_id: folderId ?? null }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to bulk assign documents");
  }
  return res.json();
};

// ── Folder document list ──────────────────────────────────────────────────────

export const getFolderDocuments = async (folderId, { recursive = false } = {}) => {
  const res = await encryptedFetch(`${API_BASE}/folders/${folderId}/documents?recursive=${recursive}`);
  if (!res.ok) throw new Error("Failed to fetch folder documents");
  const data = await res.json();
  return data.documents ?? [];
};

// ── Tree helpers ──────────────────────────────────────────────────────────────

/**
 * Convert a flat folder list (with parent_id) into a tree structure
 * compatible with Ant Design Tree's `treeData` format.
 */
export const buildFolderTree = (folders) => {
  const map = {};
  folders.forEach((f) => {
    map[f.id] = { ...f, children: [], key: f.id, title: f.name };
  });

  const roots = [];
  folders.forEach((f) => {
    if (f.parent_id && map[f.parent_id]) {
      map[f.parent_id].children.push(map[f.id]);
    } else {
      roots.push(map[f.id]);
    }
  });

  // Sort by sort_order, then name
  const sort = (nodes) => {
    nodes.sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name));
    nodes.forEach((n) => sort(n.children));
    return nodes;
  };

  return sort(roots);
};
