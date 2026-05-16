const API_BASE = "/api";

async function _handle(res) {
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Request failed (${res.status})`);
  }
  return res.json();
}

/** Fetch current LLM configuration (API key is masked). */
export async function getLLMConfig(token) {
  return _handle(
    await fetch(`${API_BASE}/llm/config`, {
      headers: { Authorization: `Bearer ${token}` },
    })
  );
}

/**
 * Save LLM configuration.
 * Pass `anthropic_api_key: null` (or omit) to keep the existing stored key.
 */
export async function saveLLMConfig(token, body) {
  return _handle(
    await fetch(`${API_BASE}/llm/config`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(body),
    })
  );
}

/** Test the configured LLM connection. */
export async function testLLMConnection(token) {
  return _handle(
    await fetch(`${API_BASE}/llm/test`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    })
  );
}

/** List available Ollama models.
 *  Pass `baseUrl` to probe a specific URL (e.g. current unsaved form value)
 *  without requiring the DB config to already be set to "ollama".
 */
export async function getOllamaModels(token, baseUrl = null) {
  const qs = baseUrl ? `?base_url=${encodeURIComponent(baseUrl)}` : "";
  return _handle(
    await fetch(`${API_BASE}/llm/models${qs}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
  );
}

/** Re-run LLM extraction on a stored document. */
export async function reextractWithLLM(token, docId) {
  return _handle(
    await fetch(`${API_BASE}/llm/extract/${encodeURIComponent(docId)}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    })
  );
}
