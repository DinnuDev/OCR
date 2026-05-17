"""
LLM-based field extractor — Ollama (local) and Claude (Anthropic) backends.

Configuration is read from the ``llm_settings`` database table (managed via
the /api/llm admin UI).  Environment variables act as a fallback when no DB
row has been saved yet — useful for Docker/CI deployments.

Environment variable fallbacks
-------------------------------
LLM_PROVIDER        "ollama" | "claude" | "none"    (default: "none")
OLLAMA_BASE_URL     default "http://localhost:11434"
OLLAMA_MODEL        default "llama3.2"
ANTHROPIC_API_KEY   required when LLM_PROVIDER="claude"
ANTHROPIC_MODEL     default "claude-3-5-haiku-20241022"
LLM_TIMEOUT         HTTP timeout in seconds         (default: 30)
LLM_MAX_TOKENS      Max response tokens             (default: 2048)
LLM_CONFIDENCE      Confidence score for LLM values (default: 0.80)
LLM_FALLBACK_THRESHOLD  Min confidence to skip LLM  (default: 0.5)

Public API
----------
llm_extract_fields(text, schema, document_type) -> Dict[str, Optional[str]]
is_available() -> bool
provider_name() -> str
test_connection() -> dict
get_config() -> dict
invalidate_config_cache() -> None
"""

from __future__ import annotations

import json
import logging
import os
import re
import time
import threading
from typing import Any, Dict, Optional

logger = logging.getLogger(__name__)

# ── Config cache (avoids a DB hit on every extraction call) ───────────────────

_CONFIG_CACHE: Optional[dict] = None
_CONFIG_CACHE_LOCK = threading.Lock()
_CONFIG_CACHE_TS: float = 0.0
_CONFIG_CACHE_TTL: float = 60.0   # seconds


def _env(key: str, default: str = "") -> str:
    return os.environ.get(key, default).strip()


def _load_from_db() -> Optional[dict]:
    """Read the single llm_settings row. Returns None on any error."""
    try:
        from ..database import get_db
        from ..crypto import decrypt_text
        with get_db() as conn:
            row = conn.execute(
                "SELECT provider, ollama_base_url, ollama_model, anthropic_model, "
                "anthropic_api_key_enc, fallback_threshold, confidence_score, "
                "timeout_seconds, max_tokens FROM llm_settings WHERE id=1"
            ).fetchone()
        if row is None:
            return None
        api_key_enc = row[4] or ""
        api_key = ""
        if api_key_enc:
            try:
                api_key = decrypt_text(api_key_enc)
            except Exception:
                api_key = ""
        return {
            "provider":           row[0] or "none",
            "ollama_base_url":    (row[1] or "http://localhost:11434").rstrip("/"),
            "ollama_model":       row[2] or "llama3.2",
            "anthropic_model":    row[3] or "claude-3-5-haiku-20241022",
            "anthropic_api_key":  api_key,
            "fallback_threshold": float(row[5]) if row[5] is not None else 0.5,
            "confidence_score":   float(row[6]) if row[6] is not None else 0.8,
            "timeout_seconds":    int(row[7])   if row[7] is not None else 30,
            "max_tokens":         int(row[8])   if row[8] is not None else 2048,
        }
    except Exception as exc:
        logger.debug("llm_extractor: DB config unavailable: %s", exc)
        return None


def get_config() -> dict:
    """Return the current LLM config (DB row, falling back to env vars).

    Cached for 60 seconds. Call invalidate_config_cache() after saving settings.
    """
    global _CONFIG_CACHE, _CONFIG_CACHE_TS
    now = time.monotonic()
    with _CONFIG_CACHE_LOCK:
        if _CONFIG_CACHE is not None and (now - _CONFIG_CACHE_TS) < _CONFIG_CACHE_TTL:
            return _CONFIG_CACHE
        db_cfg = _load_from_db()
        cfg = db_cfg if db_cfg is not None else {
            "provider":           _env("LLM_PROVIDER", "none").lower(),
            "ollama_base_url":    _env("OLLAMA_BASE_URL", "http://localhost:11434").rstrip("/"),
            "ollama_model":       _env("OLLAMA_MODEL", "llama3.2"),
            "anthropic_model":    _env("ANTHROPIC_MODEL", "claude-3-5-haiku-20241022"),
            "anthropic_api_key":  _env("ANTHROPIC_API_KEY"),
            "fallback_threshold": float(_env("LLM_FALLBACK_THRESHOLD", "0.5")),
            "confidence_score":   float(_env("LLM_CONFIDENCE", "0.80")),
            "timeout_seconds":    int(_env("LLM_TIMEOUT", "30")),
            "max_tokens":         int(_env("LLM_MAX_TOKENS", "2048")),
        }
        _CONFIG_CACHE = cfg
        _CONFIG_CACHE_TS = now
        return cfg


def invalidate_config_cache() -> None:
    """Force the next call to get_config() to re-read from DB."""
    global _CONFIG_CACHE, _CONFIG_CACHE_TS
    with _CONFIG_CACHE_LOCK:
        _CONFIG_CACHE = None
        _CONFIG_CACHE_TS = 0.0


# ── Availability helpers ──────────────────────────────────────────────────────


def is_available() -> bool:
    """Return True when a usable provider is configured."""
    cfg = get_config()
    if cfg["provider"] == "ollama":
        return True
    if cfg["provider"] == "claude":
        return bool(cfg.get("anthropic_api_key"))
    return False


def provider_name() -> str:
    """Human-readable name of the active provider."""
    cfg = get_config()
    if cfg["provider"] == "ollama":
        return f"ollama/{cfg['ollama_model']}"
    if cfg["provider"] == "claude":
        return f"claude/{cfg['anthropic_model']}"
    return "none"


# ── Connection test ───────────────────────────────────────────────────────────


def test_connection() -> dict:
    """Probe the configured LLM endpoint.

    Returns ``{"ok": True, "latency_ms": 312, "model": "llama3.2"}``
    or      ``{"ok": False, "error": "..."}``
    """
    cfg = get_config()
    start = time.monotonic()
    try:
        if cfg["provider"] == "ollama":
            import httpx
            url = cfg["ollama_base_url"] + "/api/tags"
            r = httpx.get(url, timeout=cfg["timeout_seconds"])
            r.raise_for_status()
            models = [m["name"] for m in r.json().get("models", [])]
            latency = int((time.monotonic() - start) * 1000)
            return {"ok": True, "latency_ms": latency,
                    "model": cfg["ollama_model"], "available_models": models}

        if cfg["provider"] == "claude":
            import httpx
            headers = {
                "x-api-key": cfg["anthropic_api_key"],
                "anthropic-version": "2023-06-01",
            }
            r = httpx.get("https://api.anthropic.com/v1/models",
                          headers=headers, timeout=cfg["timeout_seconds"])
            r.raise_for_status()
            latency = int((time.monotonic() - start) * 1000)
            return {"ok": True, "latency_ms": latency, "model": cfg["anthropic_model"]}

        return {"ok": False, "error": "No provider configured (set provider to ollama or claude)"}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}


def list_ollama_models(base_url: Optional[str] = None) -> list[str]:
    """Fetch available model names from the running Ollama instance.

    *base_url* overrides the stored config URL, e.g. when the user has typed
    a new URL in the settings form but not yet saved it.
    """
    cfg = get_config()
    effective_url = (base_url or cfg["ollama_base_url"]).rstrip("/")
    import httpx
    url = effective_url + "/api/tags"
    r = httpx.get(url, timeout=cfg["timeout_seconds"])
    r.raise_for_status()
    return [m["name"] for m in r.json().get("models", [])]


# ── Prompt construction ───────────────────────────────────────────────────────


def _build_prompt(text: str, schema: dict, document_type: str) -> str:
    fields: dict = schema.get("fields", {})
    field_lines: list[str] = []
    for field_name, spec in fields.items():
        description = spec.get("description") or spec.get("label") or field_name
        field_type = spec.get("type", "text")
        aliases = spec.get("aliases", [])
        hint = f'  - "{field_name}" ({field_type}): {description}'
        if aliases:
            hint += f'  [also known as: {", ".join(aliases[:4])}]'
        field_lines.append(hint)

    fields_block = "\n".join(field_lines) if field_lines else "  (no fields defined)"
    max_text = 6000
    truncated = ""
    if len(text) > max_text:
        text = text[:max_text]
        truncated = "\n[... text truncated for length ...]"

    return (
        f"You are a precise document data-extraction assistant.\n"
        f"Extract the following fields from the OCR text of a '{document_type}' document.\n\n"
        f"Fields to extract:\n{fields_block}\n\n"
        f"OCR Text:\n---\n{text}{truncated}\n---\n\n"
        f"Rules:\n"
        f"  1. Respond ONLY with a single valid JSON object — no explanation, no markdown.\n"
        f"  2. Keys must exactly match the field names listed above.\n"
        f"  3. Use null (not empty string) for any field not found in the text.\n"
        f"  4. Values must be plain strings (no nested objects).\n\n"
        f"JSON:"
    )


# ── JSON response parser ──────────────────────────────────────────────────────


def _parse_response(raw: str, expected_keys: list[str]) -> Dict[str, Optional[str]]:
    cleaned = re.sub(r"```(?:json)?\s*", "", raw).strip()
    match = re.search(r"\{.*\}", cleaned, re.DOTALL)
    if not match:
        logger.warning("LLM response contained no JSON object: %r", raw[:200])
        return {k: None for k in expected_keys}
    try:
        parsed: Any = json.loads(match.group())
    except json.JSONDecodeError as exc:
        logger.warning("LLM JSON parse error: %s  raw=%r", exc, raw[:200])
        return {k: None for k in expected_keys}
    result: Dict[str, Optional[str]] = {}
    for key in expected_keys:
        val = parsed.get(key)
        if val is None or val == "":
            result[key] = None
        else:
            result[key] = str(val).strip() or None
    return result


# ── Provider implementations ──────────────────────────────────────────────────


def _call_ollama(prompt: str, cfg: dict) -> str:
    import httpx
    url = cfg["ollama_base_url"] + "/api/chat"
    payload = {
        "model": cfg["ollama_model"],
        "stream": False,
        "options": {"num_predict": cfg["max_tokens"], "temperature": 0.0},
        "messages": [{"role": "user", "content": prompt}],
    }
    try:
        response = httpx.post(url, json=payload, timeout=cfg["timeout_seconds"])
        response.raise_for_status()
        return response.json()["message"]["content"]
    except httpx.ConnectError as exc:
        raise RuntimeError(
            f"Cannot reach Ollama at {cfg['ollama_base_url']}. "
            "Ensure Ollama is running: `ollama serve`"
        ) from exc


def _call_claude(prompt: str, cfg: dict) -> str:
    try:
        import anthropic
        client = anthropic.Anthropic(api_key=cfg["anthropic_api_key"])
        message = client.messages.create(
            model=cfg["anthropic_model"],
            max_tokens=cfg["max_tokens"],
            temperature=0.0,  # type: ignore[arg-type]
            messages=[{"role": "user", "content": prompt}],
        )
        return message.content[0].text  # type: ignore[index]
    except ImportError:
        return _call_claude_httpx(prompt, cfg)


def _call_claude_httpx(prompt: str, cfg: dict) -> str:
    import httpx
    headers = {
        "x-api-key": cfg["anthropic_api_key"],
        "anthropic-version": "2023-06-01",
        "content-type": "application/json",
    }
    payload = {
        "model": cfg["anthropic_model"],
        "max_tokens": cfg["max_tokens"],
        "messages": [{"role": "user", "content": prompt}],
    }
    response = httpx.post(
        "https://api.anthropic.com/v1/messages",
        json=payload, headers=headers, timeout=cfg["timeout_seconds"],
    )
    response.raise_for_status()
    return response.json()["content"][0]["text"]


# ── Public extraction function ────────────────────────────────────────────────


def llm_extract_fields(
    text: str,
    schema: dict,
    document_type: str = "unknown",
) -> Dict[str, Optional[str]]:
    """Extract all schema fields from *text* using the configured LLM.

    Returns a dict mapping every field name to its extracted value (or None).
    Raises RuntimeError if the provider is misconfigured or unreachable.
    """
    if not is_available():
        return {}

    cfg = get_config()
    fields = schema.get("fields", {})
    field_names = list(fields.keys())
    if not field_names:
        return {}

    prompt = _build_prompt(text, schema, document_type)

    if cfg["provider"] == "ollama":
        raw = _call_ollama(prompt, cfg)
    elif cfg["provider"] == "claude":
        raw = _call_claude(prompt, cfg)
    else:
        return {}

    result = _parse_response(raw, field_names)
    logger.debug(
        "LLM extraction (%s) returned %d/%d fields for doc_type=%r",
        provider_name(),
        sum(1 for v in result.values() if v is not None),
        len(field_names),
        document_type,
    )
    return result
