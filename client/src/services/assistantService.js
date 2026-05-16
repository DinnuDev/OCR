const API_BASE = "/api";

/**
 * Stream a chat message via SSE.
 * Yields parsed event objects: { type: 'text'|'tool_result'|'done'|'error', ... }
 */
export async function* streamChat(message, context, history, token, signal) {
  const res = await fetch(`${API_BASE}/assistant/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ message, context, history }),
    signal,
  });

  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Assistant error: ${res.status}`);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const parts = buffer.split("\n\n");
    buffer = parts.pop(); // keep incomplete trailing chunk

    for (const part of parts) {
      const line = part.trim();
      if (line.startsWith("data: ")) {
        try {
          yield JSON.parse(line.slice(6));
        } catch {
          // skip malformed chunk
        }
      }
    }
  }
}

/**
 * Non-streaming fallback.
 */
export async function syncChat(message, context, history, token) {
  const res = await fetch(`${API_BASE}/assistant/chat/sync`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ message, context, history }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Assistant error: ${res.status}`);
  }
  return res.json();
}

/**
 * Fetch context-aware quick suggestion chips for a given page.
 */
export async function getAssistantSuggestions(page, token) {
  const res = await fetch(
    `${API_BASE}/assistant/suggestions?page=${encodeURIComponent(page)}`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (!res.ok) return [];
  const data = await res.json().catch(() => ({}));
  return data.suggestions || [];
}

/**
 * Clear server-side conversation history.
 */
export async function clearAssistantHistory(token) {
  await fetch(`${API_BASE}/assistant/history`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${token}` },
  });
}

/**
 * Poll for proactive alerts.
 */
export async function pollAssistantAlerts(token) {
  const res = await fetch(`${API_BASE}/assistant/poll`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) return [];
  const data = await res.json().catch(() => ({}));
  return data.alerts || [];
}
