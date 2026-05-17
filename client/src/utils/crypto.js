const API_BASE = "/api";

const HKDF_INFO = new TextEncoder().encode("ocr-session-v1");
const HKDF_SALT = new Uint8Array(32); 

let _sessionId = null;
let _aesKey = null;      
let _initPromise = null; 

function _toBase64(buf) {
  return btoa(String.fromCharCode(...new Uint8Array(buf)));
}

function _fromBase64(b64) {
  return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

export async function initSession() {
  if (_sessionId && _aesKey) return;

  if (_initPromise) {
    await _initPromise;
    return;
  }

  _initPromise = (async () => {

    const keyPair = await crypto.subtle.generateKey(
      { name: "ECDH", namedCurve: "P-256" },
      true,        // public key must be extractable to send to server; private key is only used for deriveBits and never exported
      ["deriveBits"]
    );

    const clientPubRaw = await crypto.subtle.exportKey("raw", keyPair.publicKey);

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

    const serverPubKey = await crypto.subtle.importKey(
      "raw",
      _fromBase64(server_public_key),
      { name: "ECDH", namedCurve: "P-256" },
      false,
      [] 
    );

    const rawSecret = await crypto.subtle.deriveBits(
      { name: "ECDH", public: serverPubKey },
      keyPair.privateKey,
      256 
    );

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
      false,             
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

export function clearSession() {
  _sessionId = null;
  _aesKey = null;
  _initPromise = null;
}

export function getSessionId() {
  return _sessionId;
}

export async function decryptEnvelope(envelope) {
  const iv = _fromBase64(envelope.iv);
  const ct = _fromBase64(envelope.ciphertext);
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, _aesKey, ct);
  return JSON.parse(new TextDecoder().decode(plain));
}

export async function encryptPayload(data) {
  const iv = crypto.getRandomValues(new Uint8Array(12)); 
  const plaintext = new TextEncoder().encode(JSON.stringify(data));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, _aesKey, plaintext);
  return {
    iv: _toBase64(iv),
    ciphertext: _toBase64(ct),
  };
}

export async function encryptedFetch(url, options = {}) {
  await initSession();

  const headers = new Headers(options.headers || {});
  headers.set("X-Session-Id", _sessionId);

  const authToken = sessionStorage.getItem("auth_token");
  if (authToken) {
    headers.set("Authorization", `Bearer ${authToken}`);
  }

  const response = await fetch(url, { ...options, headers });

  const contentType = response.headers.get("content-type") || "";
  if (!contentType.includes("application/json")) {
    return response;
  }

  const data = await response.json();

  // Decrypt the payload (works for both success and error responses).
  let decrypted = data;
  if (data && data.encrypted) {
    try {
      decrypted = await decryptEnvelope(data);
    } catch {
      decrypted = data; // fall back to raw if decryption fails
    }
  }

  return new Response(JSON.stringify(decrypted), {
    status: response.status,
    headers: { "content-type": "application/json" },
  });
}
