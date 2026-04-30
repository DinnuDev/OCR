import { encryptedFetch } from "../utils/crypto";

const API_BASE = "/api/accuracy";

/**
 * Submit user corrections for ML learning
 * @param {Object} feedback - Feedback data
 * @param {string} feedback.document_id - Document ID
 * @param {string} feedback.document_type - Document type
 * @param {Array} feedback.corrections - Array of corrections
 * @returns {Promise<Object>} Feedback response
 */
export const submitFeedback = async (feedback) => {
  const res = await encryptedFetch(`${API_BASE}/feedback`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(feedback),
  });
  
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to submit feedback");
  }
  
  return res.json();
};

/**
 * Get accuracy report for a document type
 * @param {string} documentType - Optional document type filter
 * @returns {Promise<Array>} Accuracy metrics
 */
export const getAccuracyReport = async (documentType = null) => {
  const params = documentType ? `?document_type=${encodeURIComponent(documentType)}` : "";
  const res = await encryptedFetch(`${API_BASE}/report${params}`);
  
  if (!res.ok) {
    throw new Error("Failed to fetch accuracy report");
  }
  
  return res.json();
};

/**
 * Get dashboard analytics data
 * @returns {Promise<Object>} Dashboard data with overall stats and field performance
 */
export const getAccuracyDashboard = async () => {
  const res = await encryptedFetch(`${API_BASE}/dashboard`);
  
  if (!res.ok) {
    throw new Error("Failed to fetch accuracy dashboard");
  }
  
  return res.json();
};

/**
 * Get low-performing fields
 * @param {number} threshold - Accuracy threshold (default 70)
 * @returns {Promise<Array>} Low performing fields
 */
export const getLowPerformingFields = async (threshold = 70) => {
  const res = await encryptedFetch(`${API_BASE}/low-performing?threshold=${threshold}`);
  
  if (!res.ok) {
    throw new Error("Failed to fetch low-performing fields");
  }
  
  return res.json();
};

/**
 * Get detailed field accuracy
 * @param {string} documentType - Document type
 * @param {string} fieldName - Field name
 * @returns {Promise<Object>} Field accuracy details
 */
export const getFieldAccuracy = async (documentType, fieldName) => {
  const res = await encryptedFetch(
    `${API_BASE}/field/${encodeURIComponent(documentType)}/${encodeURIComponent(fieldName)}`
  );
  
  if (!res.ok) {
    throw new Error("Failed to fetch field accuracy");
  }
  
  return res.json();
};

/**
 * Generate training data from high-confidence extractions
 * @param {Object} params - Training data parameters
 * @param {string} params.document_type - Optional document type
 * @param {number} params.min_confidence - Minimum confidence threshold
 * @param {number} params.limit - Maximum number of samples
 * @returns {Promise<Object>} Training data response
 */
export const generateTrainingData = async (params = {}) => {
  const res = await encryptedFetch(`${API_BASE}/training-data`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(params),
  });
  
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || "Failed to generate training data");
  }
  
  return res.json();
};

/**
 * Get confidence level color for UI display
 * @param {number} confidence - Confidence score (0-1)
 * @returns {string} Color name for Ant Design
 */
export const getConfidenceColor = (confidence) => {
  if (confidence >= 0.9) return "success";
  if (confidence >= 0.7) return "blue";
  if (confidence >= 0.5) return "warning";
  return "error";
};

/**
 * Get confidence level label
 * @param {number} confidence - Confidence score (0-1)
 * @returns {string} Confidence label
 */
export const getConfidenceLabel = (confidence) => {
  if (confidence >= 0.9) return "Very High";
  if (confidence >= 0.7) return "Good";
  if (confidence >= 0.5) return "Uncertain";
  return "Low";
};

/**
 * Format confidence score as percentage
 * @param {number} confidence - Confidence score (0-1)
 * @returns {string} Formatted percentage
 */
export const formatConfidence = (confidence) => {
  return `${(confidence * 100).toFixed(0)}%`;
};
