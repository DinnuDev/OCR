const API_BASE = "/api";

async function _handleResponse(res) {
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Request failed (${res.status})`);
  }
  return res.json();
}

export async function getAuthStatus() {
  return _handleResponse(await fetch(`${API_BASE}/auth/status`));
}

export async function getSsoProviders() {
  return _handleResponse(await fetch(`${API_BASE}/auth/sso/providers`));
}

export async function initialSetup(username, password) {
  return _handleResponse(
    await fetch(`${API_BASE}/auth/setup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    })
  );
}

export async function login(username, password) {
  return _handleResponse(
    await fetch(`${API_BASE}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    })
  );
}

export async function getMfaSetup(tempToken) {
  return _handleResponse(
    await fetch(`${API_BASE}/auth/mfa/setup`, {
      headers: { Authorization: `Bearer ${tempToken}` },
    })
  );
}

export async function confirmMfa(code, tempToken) {
  return _handleResponse(
    await fetch(`${API_BASE}/auth/mfa/confirm`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, temp_token: tempToken }),
    })
  );
}

export async function validateMfa(code, tempToken) {
  return _handleResponse(
    await fetch(`${API_BASE}/auth/mfa/validate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, temp_token: tempToken }),
    })
  );
}

export async function getCurrentUser(token) {
  return _handleResponse(
    await fetch(`${API_BASE}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
  );
}

export async function logout() {
  const token = sessionStorage.getItem("auth_token");
  try {
    await fetch(`${API_BASE}/auth/logout`, {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  } catch { /* best-effort logout — ignore network errors */
  }
}

export async function getUserPreferences(token) {
  return _handleResponse(
    await fetch(`${API_BASE}/auth/me/preferences`, {
      headers: { Authorization: `Bearer ${token}` },
    })
  );
}

export async function setUserPreferences(token, prefs) {
  return _handleResponse(
    await fetch(`${API_BASE}/auth/me/preferences`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(prefs),
    })
  );
}

export async function getNotifications(token, unreadOnly = false) {
  return _handleResponse(
    await fetch(`${API_BASE}/auth/me/notifications${unreadOnly ? "?unread_only=true" : ""}`, {
      headers: { Authorization: `Bearer ${token}` },
    })
  );
}

export async function createNotification(token, notif) {
  return _handleResponse(
    await fetch(`${API_BASE}/auth/me/notifications`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(notif),
    })
  );
}

export async function dismissAllNotifications(token) {
  return _handleResponse(
    await fetch(`${API_BASE}/auth/me/notifications`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    })
  );
}

export async function markAllNotificationsRead(token) {
  return _handleResponse(
    await fetch(`${API_BASE}/auth/me/notifications/read-all`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${token}` },
    })
  );
}

export async function updateMyProfile(token, data) {
  return _handleResponse(
    await fetch(`${API_BASE}/auth/profile`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(data),
    })
  );
}

export async function getSystemSettings(token) {
  return _handleResponse(
    await fetch(`${API_BASE}/admin/settings`, {
      headers: { Authorization: `Bearer ${token}` },
    })
  );
}

export async function updateSystemSettings(token, settings) {
  return _handleResponse(
    await fetch(`${API_BASE}/admin/settings`, {
      method: "PUT",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(settings),
    })
  );
}
