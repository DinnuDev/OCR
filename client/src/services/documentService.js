/**
 * Document Service - Connects to FastAPI Backend OCR Engine
 */

import { decryptEnvelope, encryptedFetch, getSessionId, initSession } from "../utils/crypto";

const API_BASE = "/api";

/**
 * Upload a document to the OCR engine
 * @param {File} file - The file to upload
 * @param {function} onProgress - Progress callback (0-100)
 * @returns {Promise<{id: string, name: string, status: string}>}
 */
const _pollStatus = (id, onProgress) =>
  new Promise((resolve, reject) => {
    const INTERVAL = 800;
    const TIMEOUT = 300000; // 5-minute hard cap
    const start = Date.now();
    let pct = 55;

    const tick = async () => {
      try {
        const res = await encryptedFetch(`${API_BASE}/document/${id}`);
        if (!res.ok) throw new Error("Status check failed");
        const doc = await res.json();

        if (doc.status === "completed") {
          onProgress?.(100);
          resolve({ id: doc.id, name: doc.name, status: doc.status, url: `/viewer/${doc.id}` });
        } else if (doc.status === "failed") {
          reject(new Error(doc.error || "OCR processing failed"));
        } else {
          // Still processing — nudge progress bar
          pct = Math.min(pct + 5, 90);
          onProgress?.(pct);
          if (Date.now() - start > TIMEOUT) {
            reject(new Error("OCR processing timed out"));
          } else {
            setTimeout(tick, INTERVAL);
          }
        }
      } catch (err) {
        reject(err);
      }
    };

    // Start immediately — no initial delay
    tick();
  });

export const uploadDocument = async (file, onProgress, onFileCreated) => {
  // Ensure session is ready before upload so the XHR can carry the session header
  await initSession();

  const formData = new FormData();
  formData.append("file", file);

  const uploadResult = await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();

    xhr.upload.addEventListener("progress", (e) => {
      if (e.lengthComputable && onProgress) {
        // First 50% = upload transfer
        const percent = Math.round((e.loaded / e.total) * 50);
        onProgress(percent);
      }
    });

    xhr.addEventListener("load", async () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          let parsed = JSON.parse(xhr.responseText);
          // Decrypt if the server returned an encrypted envelope
          if (parsed.encrypted) {
            parsed = await decryptEnvelope(parsed);
          }
          onProgress?.(52); // file received — OCR starting
          // Notify caller so the document ID can be persisted before polling
          onFileCreated?.(parsed.id);
          resolve(parsed);
        } catch {
          reject(new Error("Invalid response from server"));
        }
      } else {
        try {
          const error = JSON.parse(xhr.responseText);
          reject(new Error(error.detail || "Upload failed"));
        } catch {
          reject(new Error(`Upload failed with status ${xhr.status}`));
        }
      }
    });

    xhr.addEventListener("error", () => {
      reject(new Error("Network error during upload"));
    });

    xhr.open("POST", `${API_BASE}/upload?process_ocr=true`);
    // Attach session ID so the upload response is also encrypted
    const sid = getSessionId();
    if (sid) xhr.setRequestHeader("X-Session-Id", sid);
    // Attach auth token so the server's _require_auth dependency passes
    const authToken = sessionStorage.getItem("auth_token");
    if (authToken) xhr.setRequestHeader("Authorization", `Bearer ${authToken}`);
    xhr.send(formData);
  });

  // If OCR is running in the background, poll until done (50→100%)
  if (uploadResult.status === "processing" || uploadResult.status === "pending") {
    return _pollStatus(uploadResult.id, onProgress);
  }

  onProgress?.(100);
  return {
    id: uploadResult.id,
    name: uploadResult.name,
    status: uploadResult.status,
    url: `/viewer/${uploadResult.id}`,
  };
};

/**
 * Resume OCR polling for a document that was already uploaded.
 * Used to recover in-progress sessions after a page refresh.
 */
export const pollDocumentStatus = (id, onProgress) =>
  _pollStatus(id, onProgress);

/**
 * Get all documents from the server
 * @returns {Promise<Array>} List of documents
 */
export const getDocuments = async () => {
  try {
    const response = await encryptedFetch(`${API_BASE}/documents`);
    if (!response.ok) {
      throw new Error("Failed to fetch documents");
    }
    const data = await response.json();
    // Convert server format to frontend format
    return data.documents.map((doc) => ({
      id: doc.id,
      name: doc.name,
      type: doc.type,
      size: doc.size,
      sizeBytes: doc.size_bytes,
      status: doc.status,
      uploadedAt: doc.uploaded_at,
      pages: doc.pages || 1,
      // preview omitted: /api/file/:id requires auth; browsers cannot attach
      // Authorization headers to <img src> attributes. Use fetchDocumentFile.
    }));
  } catch (error) {
    console.error("Error fetching documents:", error);
    return [];
  }
};

/**
 * Get a single document by ID
 * @param {string} id - Document ID
 * @returns {Promise<Object|null>} Document object or null
 */
export const getDocument = async (id) => {
  try {
    const response = await encryptedFetch(`${API_BASE}/document/${id}`);
    if (!response.ok) {
      return null;
    }
    const doc = await response.json();
    return {
      id: doc.id,
      name: doc.name,
      type: doc.type,
      size: doc.size,
      sizeBytes: doc.size_bytes,
      status: doc.status,
      uploadedAt: doc.uploaded_at,
      pages: doc.pages || 1,
      preview: `${API_BASE}/file/${doc.id}`,
    };
  } catch (error) {
    console.error("Error fetching document:", error);
    return null;
  }
};

/**
 * Fetch a document's raw file via authenticated request and return a
 * temporary Blob URL.  The caller is responsible for revoking it when done:
 *   URL.revokeObjectURL(blobUrl)
 *
 * @param {string} id - Document ID
 * @returns {Promise<string>} Temporary blob: URL
 */
export const fetchDocumentFile = async (id) => {
  const response = await encryptedFetch(`${API_BASE}/file/${id}`);
  if (!response.ok) {
    throw new Error(`Failed to fetch file (${response.status})`);
  }
  const blob = await response.blob();
  return URL.createObjectURL(blob);
};

/**
 * Get file URL for viewing (legacy — prefer fetchDocumentFile for auth-gated routes)
 * @param {string} id - Document ID
 * @returns {Promise<string>} Temporary blob: URL
 */
export const getFileUrl = fetchDocumentFile;

/**
 * Alias of fetchDocumentFile for backward compatibility.
 * Returns a temporary blob URL — caller must revokeObjectURL when done.
 *
 * @param {string} id - Document ID
 * @returns {Promise<string>} Temporary blob: URL
 */
export const getFileContent = fetchDocumentFile;

/**
 * Get OCR text for a document
 * @param {string} id - Document ID
 * @returns {Promise<{data: {text: string, status: string}}>}
 */
export const getOCR = async (id) => {
  try {
    const response = await encryptedFetch(`${API_BASE}/ocr/${id}`);
    const data = await response.json();
    return {
      data: {
        text: data.text || "",
        status: data.status,
        error: data.error,
        message: data.message,
      },
    };
  } catch (error) {
    console.error("Error fetching OCR:", error);
    return {
      data: {
        text: "",
        status: "error",
        error: "Failed to fetch OCR result",
      },
    };
  }
};

/**
 * Reprocess OCR for a document
 * @param {string} id - Document ID
 * @param {string} lang - Language code (default: 'eng')
 * @returns {Promise<{text: string, status: string}>}
 */
export const reprocessOCR = async (id, lang = "eng") => {
  const response = await encryptedFetch(`${API_BASE}/ocr/${id}/reprocess?lang=${lang}`, {
    method: "POST",
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.detail || "Failed to reprocess OCR");
  }

  return response.json();
};

/**
 * Delete a document
 * @param {string} id - Document ID
 * @returns {Promise<void>}
 */
export const deleteDocument = async (id) => {
  const response = await encryptedFetch(`${API_BASE}/document/${id}`, {
    method: "DELETE",
  });

  if (!response.ok) {
    const error = await response.json();
    throw new Error(error.detail || "Failed to delete document");
  }
};

/**
 * Bulk delete documents
 * @param {Array<string>} ids - Array of document IDs
 * @returns {Promise<void>}
 */
export const bulkDeleteDocuments = async (ids) => {
  await Promise.all(ids.map((id) => deleteDocument(id)));
};

/**
 * Get available OCR languages
 * @returns {Promise<Array<string>>}
 */
export const getLanguages = async () => {
  try {
    const response = await encryptedFetch(`${API_BASE}/languages`);
    const data = await response.json();
    return data.languages || [];
  } catch (error) {
    console.error("Error fetching languages:", error);
    return ["eng"];
  }
};

/**
 * Check server health
 * @returns {Promise<{status: string, tesseract_installed: boolean}>}
 */
export const checkHealth = async () => {
  try {
    const response = await fetch(`${API_BASE}/health`); // health is unauthenticated
    return response.json();
  } catch {
    return { status: "offline", tesseract_installed: false };
  }
};

/**
 * Save annotations for a document (stored locally)
 * @param {string} docId - Document ID
 * @param {Object} annotations - Annotations data
 * @returns {{success: boolean}}
 */
export const saveAnnotations = (docId, annotations) => {
  try {
    localStorage.setItem(`annotations_${docId}`, JSON.stringify(annotations));
    return { success: true };
  } catch (error) {
    console.error("Error saving annotations:", error);
    return { success: false, error: error.message };
  }
};

/**
 * Load annotations for a document (from local storage)
 * @param {string} docId - Document ID
 * @returns {Object|null} Annotations or null
 */
export const loadAnnotations = (docId) => {
  try {
    const saved = localStorage.getItem(`annotations_${docId}`);
    return saved ? JSON.parse(saved) : null;
  } catch (error) {
    console.error("Error loading annotations:", error);
    return null;
  }
};

/**
 * Get recent documents
 * @param {number} limit - Number of documents to return
 * @returns {Promise<Array>}
 */
export const getRecentDocuments = async (limit = 5) => {
  const documents = await getDocuments();
  return [...documents]
    .sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt))
    .slice(0, limit);
};

/**
 * Get document statistics
 * @returns {Promise<Object>}
 */
export const getDocumentStats = async () => {
  const documents = await getDocuments();
  const total = documents.length;
  const processed = documents.filter((d) => d.status === "completed").length;
  const pending = documents.filter(
    (d) => d.status === "pending" || d.status === "processing",
  ).length;
  const failed = documents.filter((d) => d.status === "failed").length;

  const oneWeekAgo = new Date();
  oneWeekAgo.setDate(oneWeekAgo.getDate() - 7);
  const thisWeek = documents.filter(
    (d) => new Date(d.uploadedAt) >= oneWeekAgo,
  ).length;

  const typeCounts = {};
  documents.forEach((doc) => {
    typeCounts[doc.type] = (typeCounts[doc.type] || 0) + 1;
  });
  const byType = Object.entries(typeCounts).map(([type, count]) => ({
    type,
    count,
  }));

  const totalSize = documents.reduce(
    (sum, doc) => sum + (doc.sizeBytes || 0),
    0,
  );
  const storageUsedMB = (totalSize / (1024 * 1024)).toFixed(1);

  return {
    total,
    processed,
    pending,
    failed,
    thisWeek,
    successRate: total > 0 ? Math.round((processed / total) * 100) : 0,
    storageUsed: parseFloat(storageUsedMB),
    byType,
  };
};

// ── Schema management ─────────────────────────────────────────────────────────

export const getSchemas = async () => {
  const res = await encryptedFetch(`${API_BASE}/schemas`);
  if (!res.ok) throw new Error("Failed to fetch schemas");
  return res.json(); // { doc_type: schemaObj, ... }
};

export const saveSchema = async (docType, schema) => {
  const res = await encryptedFetch(`${API_BASE}/schemas/${encodeURIComponent(docType)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(schema),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to save schema");
  }
  return res.json();
};

export const deleteSchema = async (docType) => {
  const res = await encryptedFetch(`${API_BASE}/schemas/${encodeURIComponent(docType)}`, {
    method: "DELETE",
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to delete schema");
  }
  return res.json();
};

export const postProcessText = async (text, documentType = null) => {
  const body = { text };
  if (documentType) body.document_type = documentType;
  const res = await encryptedFetch(`${API_BASE}/postprocess`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Post-processing failed");
  }
  return res.json(); // { document_type, data, valid, errors }
};

export const reloadSchemas = async () => {
  const res = await encryptedFetch(`${API_BASE}/schemas/reload`, { method: "POST" });
  if (!res.ok) throw new Error("Failed to reload schemas");
  return res.json();
};

export const postProcessDocument = async (documentId, documentType = null) => {
  const params = documentType ? `?document_type=${encodeURIComponent(documentType)}` : "";
  const res = await encryptedFetch(`${API_BASE}/postprocess/${documentId}${params}`, {
    method: "POST",
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Post-processing failed");
  }
  return res.json();
};

// ── Rule Engine ───────────────────────────────────────────────────────────────

export const getRules = async (params = {}) => {
  const qs = new URLSearchParams(
    Object.fromEntries(Object.entries(params).filter(([, v]) => v != null))
  ).toString();
  const res = await encryptedFetch(`${API_BASE}/rules${qs ? `?${qs}` : ""}`);
  if (!res.ok) throw new Error("Failed to fetch rules");
  return res.json(); // { rules, count }
};

export const createRule = async (rule) => {
  const res = await encryptedFetch(`${API_BASE}/rules`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(rule),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to create rule");
  }
  return res.json();
};

export const updateRule = async (id, updates) => {
  const res = await encryptedFetch(`${API_BASE}/rules/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(updates),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to update rule");
  }
  return res.json();
};

export const deleteRule = async (id) => {
  const res = await encryptedFetch(`${API_BASE}/rules/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to delete rule");
  }
};

export const toggleRule = async (id) => {
  const res = await encryptedFetch(`${API_BASE}/rules/${encodeURIComponent(id)}/toggle`, {
    method: "PATCH",
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to toggle rule");
  }
  return res.json(); // { rule_id, is_active }
};

export const seedGuidelines = async () => {
  const res = await encryptedFetch(`${API_BASE}/rules/seed/guidelines`, { method: "POST" });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to seed guidelines");
  }
  return res.json(); // { created_count, skipped_count, by_doc_type }
};

export const softDeleteDocType = async (docType) => {
  const res = await encryptedFetch(
    `${API_BASE}/rules/doctype/${encodeURIComponent(docType)}`,
    { method: "DELETE" }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to delete doc type rules");
  }
  return res.json(); // { doc_type, soft_deleted }
};

export const getDeletedRules = async (docType = null) => {
  const qs = docType ? `?doc_type=${encodeURIComponent(docType)}` : "";
  const res = await encryptedFetch(`${API_BASE}/rules/bin${qs}`);
  if (!res.ok) throw new Error("Failed to fetch recycle bin");
  return res.json(); // { rules, count, by_doc_type }
};

export const restoreDocType = async (docType) => {
  const res = await encryptedFetch(
    `${API_BASE}/rules/bin/${encodeURIComponent(docType)}/restore`,
    { method: "POST" }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to restore doc type");
  }
  return res.json(); // { doc_type, restored }
};

export const purgeDocType = async (docType) => {
  const res = await encryptedFetch(
    `${API_BASE}/rules/bin/${encodeURIComponent(docType)}`,
    { method: "DELETE" }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to purge doc type");
  }
  return res.json(); // { doc_type, purged }
};


export const testRules = async ({ document_type, extracted_fields, mode = "FIRST_MATCH", conflict_strategy = "PRIORITY_BASED" }) => {
  const res = await encryptedFetch(`${API_BASE}/rules/test`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ document_type, extracted_fields, mode, conflict_strategy }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to test rules");
  }
  return res.json();
};

export default {
  uploadDocument,
  getDocuments,
  getDocument,
  getFileUrl,
  getFileContent,
  getOCR,
  reprocessOCR,
  deleteDocument,
  bulkDeleteDocuments,
  getLanguages,
  checkHealth,
  getRecentDocuments,
  getDocumentStats,
  saveAnnotations,
  loadAnnotations,
  getSchemas,
  saveSchema,
  deleteSchema,
  reloadSchemas,
  postProcessText,
  postProcessDocument,
  getRules,
  createRule,
  updateRule,
  deleteRule,
  toggleRule,
  testRules,
  seedGuidelines,
  softDeleteDocType,
  getDeletedRules,
  restoreDocType,
  purgeDocType,
};
