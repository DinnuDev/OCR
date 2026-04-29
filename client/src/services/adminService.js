const API_BASE = "/api";

async function _handle(res) {
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Request failed (${res.status})`);
  }
  return res.json();
}

/** Fetch the allowed routes for a given role. */
export async function getRoutes(token, role = "user") {
  return _handle(
    await fetch(`${API_BASE}/admin/routes?role=${encodeURIComponent(role)}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
  );
}

/** List all users (admin only). */
export async function listUsers(token) {
  return _handle(
    await fetch(`${API_BASE}/admin/users`, {
      headers: { Authorization: `Bearer ${token}` },
    })
  );
}

/** Create a new user (admin only). */
export async function createUser(token, user) {
  return _handle(
    await fetch(`${API_BASE}/admin/users`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(user),
    })
  );
}

/** Update a user's roles, permissions, password, or active state (admin only). */
export async function updateUser(token, username, updates) {
  return _handle(
    await fetch(`${API_BASE}/admin/users/${encodeURIComponent(username)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(updates),
    })
  );
}

/** Delete a user (admin only). */
export async function deleteUser(token, username) {
  return _handle(
    await fetch(`${API_BASE}/admin/users/${encodeURIComponent(username)}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    })
  );
}

/** Sync schemas, rules, and workflows from JSON files (admin only). */
export async function syncFromFiles(token) {
  return _handle(
    await fetch(`${API_BASE}/admin/sync-from-files`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
    })
  );
}
