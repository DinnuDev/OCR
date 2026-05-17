import { encryptedFetch } from "../utils/crypto";

const API_BASE = "/api/trash";

// ── Recycle Bin ───────────────────────────────────────────────────────────────

export const getTrashItems = async () => {
  const res = await encryptedFetch(API_BASE);
  if (!res.ok) throw new Error("Failed to fetch recycle bin");
  return res.json(); // { folders: [...], documents: [...] }
};

// ── Folders ───────────────────────────────────────────────────────────────────

export const restoreFolder = async (folderId) => {
  const res = await encryptedFetch(`${API_BASE}/folders/${folderId}/restore`, {
    method: "POST",
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to restore folder");
  }
  return res.json();
};

export const permanentDeleteFolder = async (folderId) => {
  const res = await encryptedFetch(`${API_BASE}/folders/${folderId}`, {
    method: "DELETE",
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to permanently delete folder");
  }
  return res.json();
};

// ── Documents ─────────────────────────────────────────────────────────────────

export const restoreDocument = async (docId) => {
  const res = await encryptedFetch(`${API_BASE}/documents/${docId}/restore`, {
    method: "POST",
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to restore document");
  }
  return res.json();
};

export const permanentDeleteDocument = async (docId) => {
  const res = await encryptedFetch(`${API_BASE}/documents/${docId}`, {
    method: "DELETE",
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to permanently delete document");
  }
  return res.json();
};

// ── Empty trash ───────────────────────────────────────────────────────────────

export const emptyTrash = async () => {
  const res = await encryptedFetch(API_BASE, { method: "DELETE" });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to empty trash");
  }
  return res.json();
};
