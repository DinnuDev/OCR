import { decryptEnvelope, encryptedFetch, getSessionId, initSession } from "../utils/crypto";

const API_BASE = "/api";

const _pollStatus = (id, onProgress) =>
  new Promise((resolve, reject) => {
    const INTERVAL = 800;
    const TIMEOUT = 300000; 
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

    tick();
  });

export const uploadDocument = async (file, onProgress, onFileCreated, folderId = null) => {

  await initSession();

  const formData = new FormData();
  formData.append("file", file);

  const uploadResult = await new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();

    xhr.upload.addEventListener("progress", (e) => {
      if (e.lengthComputable && onProgress) {

        const percent = Math.round((e.loaded / e.total) * 50);
        onProgress(percent);
      }
    });

    xhr.addEventListener("load", async () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          let parsed = JSON.parse(xhr.responseText);

          if (parsed.encrypted) {
            parsed = await decryptEnvelope(parsed);
          }
          onProgress?.(52); 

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

    xhr.open("POST", `${API_BASE}/upload?process_ocr=true${folderId ? `&folder_id=${encodeURIComponent(folderId)}` : ""}`);

    const sid = getSessionId();
    if (sid) xhr.setRequestHeader("X-Session-Id", sid);

    const authToken = sessionStorage.getItem("auth_token");
    if (authToken) xhr.setRequestHeader("Authorization", `Bearer ${authToken}`);
    xhr.send(formData);
  });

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

export const pollDocumentStatus = (id, onProgress) =>
  _pollStatus(id, onProgress);

export const getDocuments = async () => {
  try {
    const response = await encryptedFetch(`${API_BASE}/documents`);
    if (!response.ok) {
      throw new Error("Failed to fetch documents");
    }
    const data = await response.json();

    return data.documents.map((doc) => ({
      id: doc.id,
      name: doc.name,
      type: doc.type,
      size: doc.size,
      sizeBytes: doc.size_bytes,
      status: doc.status,
      uploadedAt: doc.uploaded_at,
      pages: doc.pages || 1,
      extractionModel: doc.extraction_model || "",
      folderId: doc.folder_id ?? null,
    }));
  } catch (error) {
    console.error("Error fetching documents:", error);
    return [];
  }
};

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

export const fetchDocumentFile = async (id) => {
  const response = await encryptedFetch(`${API_BASE}/file/${id}`);
  if (!response.ok) {
    throw new Error(`Failed to fetch file (${response.status})`);
  }
  const blob = await response.blob();
  return URL.createObjectURL(blob);
};

export const getFileUrl = fetchDocumentFile;

export const getFileContent = fetchDocumentFile;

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

export const reprocessOCR = async (id, lang = "eng") => {
  const response = await encryptedFetch(`${API_BASE}/ocr/${id}/reprocess?lang=${lang}`, {
    method: "POST",
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.detail || `Reprocess failed (${response.status})`);
  }

  return response.json();
};

export const deleteDocument = async (id) => {
  const response = await encryptedFetch(`${API_BASE}/document/${id}`, {
    method: "DELETE",
  });

  if (!response.ok) {
    const error = await response.json().catch(() => ({}));
    throw new Error(error.detail || `Delete failed (${response.status})`);
  }
};

export const bulkDeleteDocuments = async (ids) => {
  await Promise.all(ids.map((id) => deleteDocument(id)));
};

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

export const checkHealth = async () => {
  try {
    const response = await fetch(`${API_BASE}/health`); 
    return response.json();
  } catch {
    return { status: "offline", tesseract_installed: false };
  }
};

export const saveAnnotations = (docId, annotations) => {
  try {
    localStorage.setItem(`annotations_${docId}`, JSON.stringify(annotations));
    return { success: true };
  } catch (error) {
    console.error("Error saving annotations:", error);
    return { success: false, error: error.message };
  }
};

export const loadAnnotations = (docId) => {
  try {
    const saved = localStorage.getItem(`annotations_${docId}`);
    return saved ? JSON.parse(saved) : null;
  } catch (error) {
    console.error("Error loading annotations:", error);
    return null;
  }
};

export const getRecentDocuments = async (limit = 5) => {
  const documents = await getDocuments();
  return [...documents]
    .sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt))
    .slice(0, limit);
};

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

  const last7Days = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const label    = d.toLocaleDateString("en-US", { weekday: "short" });
    const dayStart = new Date(d); dayStart.setHours(0, 0, 0, 0);
    const dayEnd   = new Date(d); dayEnd.setHours(23, 59, 59, 999);
    const count = documents.filter((doc) => {
      const dt = new Date(doc.uploadedAt);
      return dt >= dayStart && dt <= dayEnd;
    }).length;
    last7Days.push({ day: label, count });
  }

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
    last7Days,
    successRate: total > 0 ? Math.round((processed / total) * 100) : 0,
    storageUsed: parseFloat(storageUsedMB),
    byType,
  };
};

export const getSchemas = async () => {
  const res = await encryptedFetch(`${API_BASE}/schemas`);
  if (!res.ok) throw new Error("Failed to fetch schemas");
  return res.json(); 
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
  return res.json(); 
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

export const getRules = async (params = {}) => {
  const qs = new URLSearchParams(
    Object.fromEntries(Object.entries(params).filter(([, v]) => v != null))
  ).toString();
  const res = await encryptedFetch(`${API_BASE}/rules${qs ? `?${qs}` : ""}`);
  if (!res.ok) throw new Error("Failed to fetch rules");
  return res.json(); 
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
  return res.json(); 
};

export const seedGuidelines = async () => {
  const res = await encryptedFetch(`${API_BASE}/rules/seed/guidelines`, { method: "POST" });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to seed guidelines");
  }
  return res.json(); 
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
  return res.json(); 
};

export const getDeletedRules = async (docType = null) => {
  const qs = docType ? `?doc_type=${encodeURIComponent(docType)}` : "";
  const res = await encryptedFetch(`${API_BASE}/rules/bin${qs}`);
  if (!res.ok) throw new Error("Failed to fetch recycle bin");
  return res.json(); 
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
  return res.json(); 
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
  return res.json(); 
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

export const getWorkflows = async (params = {}) => {
  const qs = new URLSearchParams(
    Object.fromEntries(Object.entries(params).filter(([, v]) => v != null))
  ).toString();
  const res = await encryptedFetch(`${API_BASE}/workflows${qs ? `?${qs}` : ""}`);
  if (!res.ok) throw new Error("Failed to fetch workflows");
  return res.json();
};

export const getWorkflow = async (id) => {
  const res = await encryptedFetch(`${API_BASE}/workflows/${encodeURIComponent(id)}`);
  if (!res.ok) throw new Error("Workflow not found");
  return res.json();
};

export const createWorkflow = async (workflow) => {
  const res = await encryptedFetch(`${API_BASE}/workflows`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(workflow),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to create workflow");
  }
  return res.json();
};

export const updateWorkflow = async (id, updates) => {
  const res = await encryptedFetch(`${API_BASE}/workflows/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(updates),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to update workflow");
  }
  return res.json();
};

export const deleteWorkflow = async (id) => {
  const res = await encryptedFetch(`${API_BASE}/workflows/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to delete workflow");
  }
};

export const executeWorkflow = async ({ workflow_id, definition, data = {}, username }) => {
  const body = { workflow_id, definition, data };
  if (username) body.username = username;
  const res = await encryptedFetch(`${API_BASE}/workflows/execute`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Workflow execution failed");
  }
  return res.json();
};

export const getWorkflowExecutions = async (workflowId) => {
  const res = await encryptedFetch(`${API_BASE}/workflows/${encodeURIComponent(workflowId)}/executions`);
  if (!res.ok) throw new Error("Failed to fetch executions");
  return res.json();
};

export const getExecution = async (execId) => {
  const res = await encryptedFetch(`${API_BASE}/workflows/executions/${encodeURIComponent(execId)}`);
  if (!res.ok) throw new Error("Execution not found");
  return res.json();
};

export const resumeExecution = async (execId, data = {}) => {
  const res = await encryptedFetch(`${API_BASE}/workflows/executions/${encodeURIComponent(execId)}/resume`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ data }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to resume execution");
  }
  return res.json();
};

export const seedDemoWorkflow = async () => {
  const res = await encryptedFetch(`${API_BASE}/workflows/seed/demo`, { method: "POST" });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to seed demo workflow");
  }
  return res.json();
};

export const seedFreddieMacWorkflow = async () => {
  const res = await encryptedFetch(`${API_BASE}/workflows/seed/freddie-mac`, { method: "POST" });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to seed Freddie Mac workflow");
  }
  return res.json();
};

export const seedFannieMaeWorkflow = async () => {
  const res = await encryptedFetch(`${API_BASE}/workflows/seed/fannie-mae`, { method: "POST" });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to seed Fannie Mae workflow");
  }
  return res.json();
};

export const seedResumeWorkflow = async () => {
  const res = await encryptedFetch(`${API_BASE}/workflows/seed/resume`, { method: "POST" });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to seed Resume Evaluation Pipeline");
  }
  return res.json();
};

export const seedResumeSchema = async () => {
  const res = await encryptedFetch(`${API_BASE}/schemas/seed/resume`, { method: "POST" });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to seed resume schema");
  }
  return res.json();
};
