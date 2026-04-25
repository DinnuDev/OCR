/**
 * crypto.js — AES-256-GCM + ECDH P-256 session encryption.
 *
 * Key exchange flow
 * ─────────────────
 *  1. initSession()      — generate ephemeral ECDH P-256 key pair
 *  2.                    — POST /api/key-exchange → receive server public key
 *  3.                    — HKDF-SHA-256 → AES-256-GCM session key
 *  4. encryptedFetch()   — adds X-Session-Id header; transparently decrypts
 *                          encrypted JSON responses
 *
 * HKDF parameters (must match server/app/crypto.py):
 *   salt  : 32 zero bytes  (RFC 5869 §2.2 default)
 *   info  : "ocr-session-v1" (UTF-8)
 *   hash  : SHA-256
 *   length: 256 bits
 */

const API_BASE = "/api";

// HKDF derivation parameters — must be identical to the Python side
const HKDF_INFO = new TextEncoder().encode("ocr-session-v1");
const HKDF_SALT = new Uint8Array(32); // 32 zero bytes

// Module-level session state
let _sessionId = null;
let _aesKey = null;      // non-extractable AES-256-GCM CryptoKey
let _initPromise = null; // deduplicates concurrent initSession() calls

// ── Helpers ───────────────────────────────────────────────────────────────────

/** Encode ArrayBuffer or TypedArray → base64 string */
function _toBase64(buf) {
  return btoa(String.fromCharCode(...new Uint8Array(buf)));
}

/** Decode base64 string → Uint8Array */
function _fromBase64(b64) {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

// ── Session management ────────────────────────────────────────────────────────

/**
 * Establish an ECDH P-256 session with the server.
 *
 * Idempotent — safe to call multiple times. Concurrent calls are
 * deduplicated so only one handshake is performed.
 *
 * @throws {Error} if the key exchange request fails
 */
export async function initSession() {
  if (_sessionId && _aesKey) return;

  if (_initPromise) {
    await _initPromise;
    return;
  }

  _initPromise = (async () => {
    // 1. Generate ephemeral ECDH P-256 key pair
    const keyPair = await crypto.subtle.generateKey(
      { name: "ECDH", namedCurve: "P-256" },
      false,       // private key is non-extractable
      ["deriveBits"]
    );

    // 2. Export client public key as raw uncompressed bytes (65 B: 0x04 || x || y)
    const clientPubRaw = await crypto.subtle.exportKey("raw", keyPair.publicKey);

    // 3. POST to /key-exchange
    const resp = await fetch(`${API_BASE}/key-exchange`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ public_key: _toBase64(clientPubRaw) }),
    });
    if (!resp.ok) {
      const err = await resp.text();
      throw new Error(`Key exchange failed (${resp.status}): ${err}`);
    }
    const { session_id, server_public_key } = await resp.json();

    // 4. Import server ephemeral public key from raw bytes
    const serverPubKey = await crypto.subtle.importKey(
      "raw",
      _fromBase64(server_public_key),
      { name: "ECDH", namedCurve: "P-256" },
      false,
      [] // no key usages needed for the peer public key
    );

    // 5. Derive 256-bit raw ECDH shared secret (x-coordinate of shared point)
    const rawSecret = await crypto.subtle.deriveBits(
      { name: "ECDH", public: serverPubKey },
      keyPair.privateKey,
      256 // bits
    );

    // 6. HKDF-SHA-256 → AES-256-GCM session key (matching server derivation)
    const hkdfKey = await crypto.subtle.importKey(
      "raw",
      rawSecret,
      "HKDF",
      false,
      ["deriveKey"]
    );
    const aesKey = await crypto.subtle.deriveKey(
      {
        name: "HKDF",
        hash: "SHA-256",
        salt: HKDF_SALT,
        info: HKDF_INFO,
      },
      hkdfKey,
      { name: "AES-GCM", length: 256 },
      false,             // non-extractable
      ["encrypt", "decrypt"]
    );

    _sessionId = session_id;
    _aesKey = aesKey;
  })();

  try {
    await _initPromise;
  } finally {
    _initPromise = null;
  }
}

/** Invalidate the current session (call on logout or after a 401). */
export function clearSession() {
  _sessionId = null;
  _aesKey = null;
  _initPromise = null;
}

/** Return the current session ID (may be null before initSession). */
export function getSessionId() {
  return _sessionId;
}

// ── Encryption / decryption ───────────────────────────────────────────────────

/**
 * Decrypt a server-returned AES-256-GCM envelope.
 *
 * @param {{ iv: string, ciphertext: string }} envelope
 * @returns {Promise<any>} Parsed JSON value from the plaintext
 */
export async function decryptEnvelope(envelope) {
  const iv = _fromBase64(envelope.iv);
  const ct = _fromBase64(envelope.ciphertext);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, _aesKey, ct);
  return JSON.parse(new TextDecoder().decode(plain));
}

/**
 * Encrypt a JavaScript value as AES-256-GCM for sending to the server.
 *
 * @param {any} data — value to encrypt (will be JSON-serialised)
 * @returns {Promise<{ iv: string, ciphertext: string }>}
 */
export async function encryptPayload(data) {
  const iv = crypto.getRandomValues(new Uint8Array(12)); // 96-bit nonce
  const plaintext = new TextEncoder().encode(JSON.stringify(data));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, _aesKey, plaintext);
  return {
    iv: _toBase64(iv),
    ciphertext: _toBase64(ct),
  };
}

// ── Encrypted fetch wrapper ───────────────────────────────────────────────────

/**
 * Drop-in replacement for fetch() that:
 *  - ensures the session is initialised before the request is sent
 *  - adds ``X-Session-Id`` to every request
 *  - transparently decrypts encrypted JSON responses
 *
 * Non-JSON responses (binary file downloads) are returned as-is so file
 * serving continues to work without changes.
 *
 * @param {string}       url
 * @param {RequestInit}  [options]
 * @returns {Promise<Response>}
 */
export async function encryptedFetch(url, options = {}) {
  await initSession();

  const headers = new Headers(options.headers || {});
  headers.set("X-Session-Id", _sessionId);

  // Attach the auth token on every request (auth routes bypass this entirely
  // since they use plain fetch in authService.js)
  const authToken = sessionStorage.getItem("auth_token");
  if (authToken) {
    headers.set("Authorization", `Bearer ${authToken}`);
  }

  const response = await fetch(url, { ...options, headers });

  // Non-OK responses: return as-is so callers can inspect the error body
  if (!response.ok) {
    return response;
  }

  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    // Binary response (file download) — pass through unchanged
    return response;
  }

  const data = await response.json();

  if (!data.encrypted) {
    // Server returned plain JSON (session expired graceful fallback, or health endpoints)
    return new Response(JSON.stringify(data), {
      status: response.status,
      headers: { "content-type": "application/json" },
    });
  }

  // Decrypt the envelope and return a synthetic Response the caller can .json()
  const decrypted = await decryptEnvelope(data);
  return new Response(JSON.stringify(decrypted), {
    status: response.status,
    headers: { "content-type": "application/json" },
  });
}
