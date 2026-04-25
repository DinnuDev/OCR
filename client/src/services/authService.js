/**
 * authService.js — Plain fetch calls to the authentication API.
 *
 * Uses plain fetch (not encryptedFetch) because:
 *  - Auth endpoints are public (before a session exists)
 *  - The ECDH session is established by initSession() which itself
 *    needs auth headers — chicken-and-egg
 */

const API_BASE = "/api";

async function _handleResponse(res) {
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || `Request failed (${res.status})`);
  }
  return res.json();
}

/** Check whether the initial admin account exists. */
export async function getAuthStatus() {
  return _handleResponse(await fetch(`${API_BASE}/auth/status`));
}

/**
 * Create the first admin account (only when no users exist).
 * @returns {{ temp_token: string, step: "mfa_setup" }}
 */
export async function initialSetup(username, password) {
  return _handleResponse(
    await fetch(`${API_BASE}/auth/setup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    })
  );
}

/**
 * Sign in with username + password.
 * @returns {{ temp_token: string, step: "mfa_verify" | "mfa_setup" }}
 */
export async function login(username, password) {
  return _handleResponse(
    await fetch(`${API_BASE}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ username, password }),
    })
  );
}

/**
 * Fetch the TOTP QR URI for first-time setup.
 * @param {string} tempToken
 * @returns {{ qr_uri: string, secret: string, issuer: string }}
 */
export async function getMfaSetup(tempToken) {
  return _handleResponse(
    await fetch(`${API_BASE}/auth/mfa/setup`, {
      headers: { Authorization: `Bearer ${tempToken}` },
    })
  );
}

/**
 * Confirm the first TOTP code (completes MFA setup).
 * @returns {{ access_token: string, token_type: string }}
 */
export async function confirmMfa(code, tempToken) {
  return _handleResponse(
    await fetch(`${API_BASE}/auth/mfa/confirm`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, temp_token: tempToken }),
    })
  );
}

/**
 * Validate the TOTP code during regular login.
 * @returns {{ access_token: string, token_type: string }}
 */
export async function validateMfa(code, tempToken) {
  return _handleResponse(
    await fetch(`${API_BASE}/auth/mfa/validate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, temp_token: tempToken }),
    })
  );
}

/**
 * Fetch the current user's profile.
 * @param {string} token — access token
 * @returns {{ username: string, mfa_enabled: boolean }}
 */
export async function getCurrentUser(token) {
  return _handleResponse(
    await fetch(`${API_BASE}/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
  );
}

/** Notify the server of logout (stateless — mainly for logging). */
export async function logout() {
  const token = sessionStorage.getItem("auth_token");
  try {
    await fetch(`${API_BASE}/auth/logout`, {
      method: "POST",
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  } catch {
    // ignore — client will clear token regardless
  }
}

/**
 * Fetch the authenticated user's saved preferences.
 * @param {string} token — access token
 * @returns {{ theme: string }}
 */
export async function getUserPreferences(token) {
  return _handleResponse(
    await fetch(`${API_BASE}/auth/me/preferences`, {
      headers: { Authorization: `Bearer ${token}` },
    })
  );
}

/**
 * Save user preferences to the server.
 * @param {string} token — access token
 * @param {{ theme: string }} prefs
 */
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
