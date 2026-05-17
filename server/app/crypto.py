"""
AES-256-GCM encryption — data at rest and ECDH P-256 session key exchange.

Data at rest
────────────
All persistent data (documents.json, OCR result .txt files, uploaded
document files) is encrypted with a server-wide 256-bit master key loaded
from the ``STORAGE_ENCRYPTION_KEY`` environment variable (64 hex chars).

If the variable is absent a random key is generated at startup and its hex
value is printed so you can copy it into your environment.  Without a stable
key, encrypted data is unrecoverable after a server restart.

Wire encryption
───────────────
JSON API responses are encrypted per-session with a key derived from an
ECDH P-256 handshake (HKDF-SHA-256 → AES-256-GCM).  Clients that complete
the handshake include ``X-Session-Id`` in each request; the server returns
``{"encrypted": true, "iv": "…", "ciphertext": "…"}`` and the client
decrypts locally using the same derived key.

HKDF parameters (must match client):
  salt  : 32 zero bytes  (RFC 5869 default)
  info  : b"ocr-session-v1"
  hash  : SHA-256
  length: 32 bytes (256 bits)
"""

from __future__ import annotations

import base64
import contextlib
import json
import os
import secrets
import tempfile
import threading
import time
from pathlib import Path
from typing import Optional

from cryptography.exceptions import InvalidTag
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.ec import (
    EllipticCurvePublicKey,
    SECP256R1,
)
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from cryptography.hazmat.primitives import hashes, serialization

_NONCE_SIZE: int = 12         
_KEY_SIZE: int = 32           
_SESSION_TTL: int = 3600      
_HKDF_INFO: bytes = b"ocr-session-v1"
_HKDF_SALT: bytes = bytes(32) 
_MAGIC: bytes = b"OCRENC1"    
_STORAGE_ENCRYPTION_ENABLED: bool = os.environ.get("STORAGE_ENCRYPTION_ENABLED", "0").strip().lower() in {
    "1",
    "true",
    "yes",
    "on",
}

if not _STORAGE_ENCRYPTION_ENABLED:
    print(
        "\n[WARN] Storage encryption is DISABLED (STORAGE_ENCRYPTION_ENABLED is not set).\n"
        "       All uploaded documents are stored as plaintext in the database.\n"
        "       Set STORAGE_ENCRYPTION_ENABLED=1 and STORAGE_ENCRYPTION_KEY=<64-hex-chars>\n"
        "       before deploying to production.\n"
        "       Generate a key with: python -c \"import secrets; print(secrets.token_hex(32))\"\n"
    )

_storage_key: Optional[bytes] = None
_key_lock = threading.Lock()

_KEY_FILE: Path = Path(__file__).resolve().parent.parent / "data" / ".storage_key"

def get_storage_key() -> bytes:
    """Load or generate the server-wide AES-256 storage encryption key.

    Priority:
      1. ``STORAGE_ENCRYPTION_KEY`` environment variable (64 hex chars)
      2. Key file at ``server/data/.storage_key`` (auto-created on first run)
      3. New random key written to the key file
    """
    global _storage_key
    with _key_lock:
        if _storage_key is not None:
            return _storage_key

        raw = os.environ.get("STORAGE_ENCRYPTION_KEY", "").strip()
        if raw:
            key = bytes.fromhex(raw)
            if len(key) != _KEY_SIZE:
                raise ValueError(
                    "STORAGE_ENCRYPTION_KEY must be exactly 64 hex characters (32 bytes)."
                )
            _storage_key = key
            return _storage_key

        
        if _KEY_FILE.exists():
            try:
                stored = _KEY_FILE.read_text().strip()
                _storage_key = bytes.fromhex(stored)
                print(f"[INFO] Storage key loaded from {_KEY_FILE}")
                return _storage_key
            except Exception:
                pass  

        
        _storage_key = secrets.token_bytes(_KEY_SIZE)
        try:
            _KEY_FILE.parent.mkdir(parents=True, exist_ok=True)
            _KEY_FILE.write_text(_storage_key.hex())
            print(
                f"[INFO] New storage key generated and saved to {_KEY_FILE}\n"
                f"       To use env var instead: STORAGE_ENCRYPTION_KEY={_storage_key.hex()}"
            )
        except Exception:
            print(
                "\n[WARN] STORAGE_ENCRYPTION_KEY not set and key file could not be saved.\n"
                "       Encrypted data CANNOT be recovered after a server restart.\n"
                f"       STORAGE_ENCRYPTION_KEY={_storage_key.hex()}\n"
            )
    return _storage_key

def _encrypt_raw(key: bytes, plaintext: bytes) -> bytes:
    """Encrypt plaintext. Returns nonce(12 B) || ciphertext+GCM-tag(16 B)."""
    nonce = secrets.token_bytes(_NONCE_SIZE)
    return nonce + AESGCM(key).encrypt(nonce, plaintext, None)

def _decrypt_raw(key: bytes, data: bytes) -> bytes:
    """Decrypt data produced by _encrypt_raw. Raises InvalidTag on failure."""
    if len(data) < _NONCE_SIZE + 16:
        raise ValueError("Ciphertext too short to contain nonce + GCM tag.")
    nonce, ct = data[:_NONCE_SIZE], data[_NONCE_SIZE:]
    return AESGCM(key).decrypt(nonce, ct, None)

def encrypt_bytes(plaintext: bytes) -> bytes:
    """Store raw bytes for persistent storage.

    Encryption is disabled by default to reduce corruption risk from key drift.
    Set STORAGE_ENCRYPTION_ENABLED=1 to re-enable encrypted writes.
    """
    if not _STORAGE_ENCRYPTION_ENABLED:
        return plaintext
    return _MAGIC + _encrypt_raw(get_storage_key(), plaintext)

def decrypt_bytes(data: bytes) -> bytes:
    """Decode bytes produced by encrypt_bytes.

    Returns *data* unchanged when the magic header is absent (plaintext mode).
    If magic is present, attempts AES-GCM decryption for backward compatibility
    with previously encrypted records.
    """
    if data[: len(_MAGIC)] == _MAGIC:
        try:
            return _decrypt_raw(get_storage_key(), data[len(_MAGIC) :])
        except (InvalidTag, ValueError) as exc:
            raise ValueError(f"Storage decryption failed: {exc}") from exc
    return data  

def encrypt_json(obj: dict) -> bytes:
    """Serialize *obj* to JSON and encrypt it."""
    return encrypt_bytes(json.dumps(obj, indent=2).encode())

def decrypt_json(data: bytes) -> dict:
    """Decrypt and deserialize JSON produced by encrypt_json."""
    return json.loads(decrypt_bytes(data).decode())

def encrypt_text(text: str) -> bytes:
    """Encode *text* to UTF-8 and encrypt it."""
    return encrypt_bytes(text.encode())

def decrypt_text(data: bytes) -> str:
    """Decrypt bytes produced by encrypt_text and decode as UTF-8."""
    return decrypt_bytes(data).decode()

@contextlib.contextmanager
def decrypted_temp_file(encrypted_path: Path):
    """Context manager: decrypt an encrypted file to a temporary file.

    Yields the path to the plaintext temporary file, then deletes it on exit.
    This allows Tesseract and other tools that require a real filesystem path
    to operate on encrypted uploads transparently.
    """
    suffix = encrypted_path.suffix
    raw = decrypt_bytes(encrypted_path.read_bytes())
    tmp_fd, tmp_name = tempfile.mkstemp(suffix=suffix)
    try:
        with os.fdopen(tmp_fd, "wb") as fh:
            fh.write(raw)
        yield Path(tmp_name)
    finally:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass

_sessions: dict[str, tuple[bytes, float]] = {}
_sessions_lock = threading.Lock()

# Redis-based session store (for horizontal scaling)
_redis_client: Optional[object] = None
_redis_enabled: bool = False


def _init_redis_sessions() -> bool:
    """
    Initialize Redis session storage if available.
    
    Returns:
        True if Redis is available and enabled, False otherwise.
    """
    global _redis_client, _redis_enabled
    if _redis_enabled or _redis_client is not None:
        return _redis_enabled
    
    try:
        import redis
        redis_url = os.environ.get("REDIS_URL", "redis://localhost:6379/0")
        _redis_client = redis.from_url(redis_url, decode_responses=False)
        _redis_client.ping()  # Test connection
        _redis_enabled = True
        print(f"[OK] Redis session store initialized: {redis_url}")
        return True
    except ImportError:
        print("[INFO] Redis not available; using in-memory session store")
        return False
    except Exception as exc:
        print(f"[WARN] Redis connection failed: {exc}; using in-memory session store")
        return False


def _purge_expired() -> None:
    """Remove expired sessions.  Must be called with _sessions_lock held."""
    now = time.time()
    for sid in [s for s, (_, exp) in _sessions.items() if now > exp]:
        del _sessions[sid]


def _get_redis_session(session_id: str) -> Optional[bytes]:
    """Retrieve session key from Redis."""
    if not _redis_enabled or _redis_client is None:
        return None
    try:
        key_bytes = _redis_client.get(f"session:{session_id}")
        return key_bytes  # Already bytes from decode_responses=False
    except Exception as exc:
        print(f"[WARN] Redis get failed: {exc}")
        return None


def _set_redis_session(session_id: str, session_key: bytes, ttl: int) -> bool:
    """Store session key in Redis with TTL."""
    if not _redis_enabled or _redis_client is None:
        return False
    try:
        _redis_client.setex(f"session:{session_id}", ttl, session_key)
        return True
    except Exception as exc:
        print(f"[WARN] Redis set failed: {exc}")
        return False


def _del_redis_session(session_id: str) -> bool:
    """Delete session from Redis."""
    if not _redis_enabled or _redis_client is None:
        return False
    try:
        _redis_client.delete(f"session:{session_id}")
        return True
    except Exception as exc:
        print(f"[WARN] Redis delete failed: {exc}")
        return False


def create_session(client_pub_raw: bytes) -> tuple[str, bytes]:
    """
    Perform an ECDH P-256 key exchange with the client.

    Stores the session key in Redis (if available) or in-memory dict (fallback).
    This enables session sharing across horizontally-scaled API instances.

    Parameters
    ----------
    client_pub_raw:
        65-byte uncompressed P-256 public key (0x04 prefix + 32-byte x + 32-byte y).

    Returns
    -------
    session_id:
        Opaque token the client must include as ``X-Session-Id`` in requests.
    server_pub_raw:
        65-byte uncompressed server ephemeral public key to return to the client.
    """
    server_priv = ec.generate_private_key(SECP256R1())
    client_pub = EllipticCurvePublicKey.from_encoded_point(SECP256R1(), client_pub_raw)

    
    shared_secret: bytes = server_priv.exchange(ec.ECDH(), client_pub)

    
    session_key: bytes = HKDF(
        algorithm=hashes.SHA256(),
        length=_KEY_SIZE,
        salt=_HKDF_SALT,
        info=_HKDF_INFO,
    ).derive(shared_secret)

    session_id = secrets.token_urlsafe(32)
    expiry_time = time.time() + _SESSION_TTL

    # Try Redis first; fall back to in-memory storage
    if not _init_redis_sessions() or not _set_redis_session(session_id, session_key, _SESSION_TTL):
        # Fallback: in-memory storage
        with _sessions_lock:
            _purge_expired()
            _sessions[session_id] = (session_key, expiry_time)

    server_pub_raw: bytes = server_priv.public_key().public_bytes(
        serialization.Encoding.X962,
        serialization.PublicFormat.UncompressedPoint,
    )
    return session_id, server_pub_raw


def get_session_key(session_id: str) -> Optional[bytes]:
    """
    Return the AES-256 key for *session_id*, or ``None`` if not found / expired.
    
    Checks Redis first (for horizontal scaling), then falls back to in-memory storage.
    """
    # Try Redis first
    if _init_redis_sessions():
        key = _get_redis_session(session_id)
        if key is not None:
            return key
    
    # Fall back to in-memory storage
    with _sessions_lock:
        entry = _sessions.get(session_id)
    if entry is None:
        return None
    key, expiry = entry
    if time.time() > expiry:
        with _sessions_lock:
            _sessions.pop(session_id, None)
        _del_redis_session(session_id)  # Also remove from Redis if present
        return None
    return key


def encrypt_for_session(session_id: str, plaintext: bytes) -> Optional[dict]:
    """Encrypt *plaintext* with the session key.

    Returns a dict with ``iv`` and ``ciphertext`` (base64 strings), or
    ``None`` if the session is not found or has expired.
    """
    key = get_session_key(session_id)
    if key is None:
        return None
    nonce = secrets.token_bytes(_NONCE_SIZE)
    ct = AESGCM(key).encrypt(nonce, plaintext, None)
    return {
        "iv": base64.b64encode(nonce).decode(),
        "ciphertext": base64.b64encode(ct).decode(),
    }

def decrypt_from_session(session_id: str, iv_b64: str, ct_b64: str) -> Optional[bytes]:
    """Decrypt a client-encrypted payload.  Returns ``None`` if session is invalid."""
    key = get_session_key(session_id)
    if key is None:
        return None
    try:
        return AESGCM(key).decrypt(
            base64.b64decode(iv_b64),
            base64.b64decode(ct_b64),
            None,
        )
    except (InvalidTag, ValueError):
        return None
