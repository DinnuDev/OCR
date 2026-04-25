"""
Key-exchange route — ECDH P-256 session establishment.

POST /key-exchange
  Body  : { "public_key": "<base64 uncompressed P-256 public key (65 B)>" }
  Returns: { "session_id": "…", "server_public_key": "<base64 65 B>" }

After the handshake, clients include ``X-Session-Id`` in every request.
The server will encrypt JSON response bodies using the derived AES-256-GCM
session key and return { "encrypted": true, "iv": "…", "ciphertext": "…" }.
"""

import base64

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from ..crypto import create_session

router = APIRouter(tags=["Encryption"])


class KeyExchangeRequest(BaseModel):
    public_key: str  # base64-encoded uncompressed P-256 public key (65 bytes)


class KeyExchangeResponse(BaseModel):
    session_id: str
    server_public_key: str  # base64-encoded uncompressed P-256 public key (65 bytes)


@router.post("/key-exchange", response_model=KeyExchangeResponse)
async def key_exchange(req: KeyExchangeRequest):
    """Establish an ECDH P-256 session.

    The client sends its ephemeral uncompressed public key (base64-encoded).
    The server generates its own ephemeral key pair, derives the shared
    AES-256-GCM session key via HKDF-SHA-256, stores it indexed by
    ``session_id``, and returns the server public key so the client can
    derive the same key independently.
    """
    try:
        client_pub_raw = base64.b64decode(req.public_key)
    except Exception:
        raise HTTPException(status_code=400, detail="public_key is not valid base64.")

    if len(client_pub_raw) != 65 or client_pub_raw[0] != 0x04:
        raise HTTPException(
            status_code=400,
            detail=(
                "public_key must be an uncompressed P-256 point: "
                "65 bytes with 0x04 prefix (04 || x || y)."
            ),
        )

    try:
        session_id, server_pub_raw = create_session(client_pub_raw)
    except Exception as exc:
        raise HTTPException(status_code=500, detail=f"Key exchange failed: {exc}")

    return {
        "session_id": session_id,
        "server_public_key": base64.b64encode(server_pub_raw).decode(),
    }
