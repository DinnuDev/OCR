import { encryptedFetch, getSessionId } from "../utils/crypto";

const BASE = "/api/training";

// ── Sessions ──────────────────────────────────────────────────────────────

export const createSession = async ({ name, description = "" }) => {
  const res = await encryptedFetch(`${BASE}/sessions`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name, description }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to create training session");
  }
  return res.json();
};

export const listSessions = async () => {
  const res = await encryptedFetch(`${BASE}/sessions`);
  if (!res.ok) throw new Error("Failed to list training sessions");
  return res.json();
};

export const getSession = async (sessionId) => {
  const res = await encryptedFetch(`${BASE}/sessions/${sessionId}`);
  if (!res.ok) throw new Error("Session not found");
  return res.json();
};

export const getSessionStatus = async (sessionId) => {
  const res = await encryptedFetch(`${BASE}/sessions/${sessionId}/status`);
  if (!res.ok) throw new Error("Failed to get session status");
  return res.json();
};

// ── Documents ─────────────────────────────────────────────────────────────

export const uploadTrainingDocument = async (sessionId, file, onProgress) => {
  const formData = new FormData();
  formData.append("file", file);

  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const token = sessionStorage.getItem("auth_token") || "";
    const sessionIdHeader = getSessionId() || "";

    xhr.upload.addEventListener("progress", (e) => {
      if (e.lengthComputable && onProgress) {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    });

    xhr.addEventListener("load", async () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          let parsed = JSON.parse(xhr.responseText);
          if (parsed.encrypted) {
            const { decryptEnvelope } = await import("../utils/crypto");
            parsed = await decryptEnvelope(parsed);
          }
          resolve(parsed);
        } catch {
          reject(new Error("Invalid response from server"));
        }
      } else {
        try {
          const error = JSON.parse(xhr.responseText);
          reject(new Error(error.detail || `Upload failed (${xhr.status})`));
        } catch {
          reject(new Error(`Upload failed with status ${xhr.status}`));
        }
      }
    });

    xhr.addEventListener("error", () => reject(new Error("Network error during upload")));

    xhr.open("POST", `${BASE}/sessions/${sessionId}/upload`);
    if (token) xhr.setRequestHeader("Authorization", `Bearer ${token}`);
    if (sessionIdHeader) xhr.setRequestHeader("X-Session-Id", sessionIdHeader);
    xhr.send(formData);
  });
};

export const listTrainingDocuments = async (sessionId) => {
  const res = await encryptedFetch(`${BASE}/sessions/${sessionId}/documents`);
  if (!res.ok) throw new Error("Failed to list documents");
  return res.json();
};

export const getTrainingDocument = async (sessionId, tdocId) => {
  const res = await encryptedFetch(`${BASE}/sessions/${sessionId}/documents/${tdocId}`);
  if (!res.ok) throw new Error("Document not found");
  return res.json();
};

export const submitLabels = async (sessionId, tdocId, labelData) => {
  const res = await encryptedFetch(
    `${BASE}/sessions/${sessionId}/documents/${tdocId}/labels`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(labelData),
    }
  );
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to save labels");
  }
  return res.json();
};

// ── Training Run ──────────────────────────────────────────────────────────

export const startTraining = async (sessionId, options = {}) => {
  const body = {
    epochs: options.epochs ?? 20,
    dropout: options.dropout ?? 0.3,
    min_confidence: options.minConfidence ?? 0.7,
    update_classifier: options.updateClassifier ?? true,
  };
  const res = await encryptedFetch(`${BASE}/sessions/${sessionId}/run`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to start training");
  }
  return res.json();
};

/**
 * Poll training status until completed / failed or timeout.
 * Calls onStatus(status) on each poll.
 */
export const pollTrainingStatus = (sessionId, onStatus, intervalMs = 3000, timeoutMs = 600000) =>
  new Promise((resolve, reject) => {
    const start = Date.now();
    const tick = async () => {
      try {
        const status = await getSessionStatus(sessionId);
        onStatus(status);
        if (status.status === "completed") return resolve(status);
        if (status.status === "failed") return reject(new Error(status.error_message || "Training failed"));
        if (Date.now() - start > timeoutMs) return reject(new Error("Training timed out"));
        setTimeout(tick, intervalMs);
      } catch (err) {
        reject(err);
      }
    };
    tick();
  });
