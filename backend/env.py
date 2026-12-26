"""Per-session encrypted in-memory BYOK key vault and structured safe logging."""

from __future__ import annotations

import base64
import hashlib
import json
import os
import re
import sys
import threading
import time
from contextvars import ContextVar
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

from cryptography.hazmat.primitives.ciphers.aead import AESGCM

ALLOWED_SESSION_TTL_MINUTES = (15, 30, 60, 120)
DEFAULT_SESSION_TTL_MINUTES = 60
MAX_SESSION_TTL_MINUTES = 120
MAX_SESSION_TTL_SECONDS = MAX_SESSION_TTL_MINUTES * 60

_raw_key = os.environ.get("ENCRYPTION_KEY")
_MASTER_KEY: bytes = (
    hashlib.sha256(_raw_key.encode("utf-8")).digest()
    if _raw_key
    else os.urandom(32)
)
_AESGCM = AESGCM(_MASTER_KEY)

_current_sid: ContextVar[str | None] = ContextVar("ef_sid", default=None)
_lock = threading.Lock()
_SENSITIVE_LOG_KEY_RE = re.compile(r"key|secret|token|authorization|password", re.I)


@dataclass
class EncryptedSecret:
    nonce_b64: str
    ciphertext_b64: str
    masked: str


@dataclass
class SessionRecord:
    secrets: dict[str, EncryptedSecret] = field(default_factory=dict)
    ttl_minutes: int = DEFAULT_SESSION_TTL_MINUTES
    expires_at: float | None = None  # Unix epoch seconds


_sessions: dict[str, SessionRecord] = {}


def set_current_session_id(sid: str | None) -> Any:
    return _current_sid.set(sid)


def reset_current_session_id(token: Any) -> None:
    _current_sid.reset(token)


def get_current_session_id() -> str | None:
    return _current_sid.get()


def _clamp_ttl_minutes(raw: int | float | None) -> int:
    if raw is None or not isinstance(raw, (int, float)):
        return DEFAULT_SESSION_TTL_MINUTES
    rounded = round(raw)
    if rounded <= 0:
        return DEFAULT_SESSION_TTL_MINUTES
    return min(MAX_SESSION_TTL_MINUTES, int(rounded))


def _prune_expired_unlocked(now: float) -> None:
    expired = [
        sid
        for sid, rec in _sessions.items()
        if rec.expires_at is not None and rec.expires_at <= now
    ]
    for sid in expired:
        del _sessions[sid]


def sweep_expired_sessions() -> None:
    with _lock:
        _prune_expired_unlocked(time.time())


def _mask_secret(raw: str) -> str:
    trimmed = raw.strip()
    if len(trimmed) <= 8:
        return "••••" + trimmed[-2:]
    return f"{trimmed[:4]}…{trimmed[-4:]}"


def _encrypt_secret(raw: str) -> EncryptedSecret:
    nonce = os.urandom(12)
    ct = _AESGCM.encrypt(nonce, raw.encode("utf-8"), None)
    return EncryptedSecret(
        nonce_b64=base64.b64encode(nonce).decode("ascii"),
        ciphertext_b64=base64.b64encode(ct).decode("ascii"),
        masked=_mask_secret(raw),
    )


def _decrypt_secret(secret: EncryptedSecret) -> str:
    nonce = base64.b64decode(secret.nonce_b64)
    ct = base64.b64decode(secret.ciphertext_b64)
    return _AESGCM.decrypt(nonce, ct, None).decode("utf-8")


def _get_session_unlocked(create: bool = False) -> SessionRecord | None:
    sid = get_current_session_id()
    if not sid:
        return None
    now = time.time()
    rec = _sessions.get(sid)
    if rec and rec.expires_at is not None and rec.expires_at <= now:
        del _sessions[sid]
        rec = None
    if rec is None and create:
        rec = SessionRecord()
        _sessions[sid] = rec
    return rec


def get_session_status() -> dict[str, Any]:
    with _lock:
        rec = _get_session_unlocked(create=False)
        now = time.time()
        if rec is None:
            return {
                "ttlMinutes": DEFAULT_SESSION_TTL_MINUTES,
                "maxTtlMinutes": MAX_SESSION_TTL_MINUTES,
                "allowedTtlMinutes": list(ALLOWED_SESSION_TTL_MINUTES),
                "activeKeyCount": 0,
                "expiresAt": None,
                "remainingMs": None,
            }
        active_count = len(rec.secrets)
        remaining_ms = (
            max(0, int((rec.expires_at - now) * 1000))
            if active_count > 0 and rec.expires_at is not None
            else None
        )
        expires_iso = (
            datetime.fromtimestamp(rec.expires_at, tz=timezone.utc).isoformat()
            if active_count > 0 and rec.expires_at is not None
            else None
        )
        return {
            "ttlMinutes": rec.ttl_minutes,
            "maxTtlMinutes": MAX_SESSION_TTL_MINUTES,
            "allowedTtlMinutes": list(ALLOWED_SESSION_TTL_MINUTES),
            "activeKeyCount": active_count,
            "expiresAt": expires_iso,
            "remainingMs": remaining_ms,
        }


def set_session_ttl_minutes(ttl_minutes: int) -> dict[str, Any]:
    with _lock:
        rec = _get_session_unlocked(create=True)
        if rec is None:
            raise RuntimeError("Missing user session context.")
        safe_minutes = _clamp_ttl_minutes(ttl_minutes)
        rec.ttl_minutes = safe_minutes
        if rec.secrets:
            rec.expires_at = time.time() + min(safe_minutes * 60, MAX_SESSION_TTL_SECONDS)
        else:
            rec.expires_at = None
    return get_session_status()


def set_session_provider_key(
    provider_id: str,
    api_key: str,
    ttl_minutes: int | None = None,
) -> dict[str, Any]:
    cleaned = api_key.strip()
    with _lock:
        rec = _get_session_unlocked(create=True)
        if rec is None:
            raise RuntimeError("Missing user session context for storing credential.")
        if ttl_minutes is not None:
            rec.ttl_minutes = _clamp_ttl_minutes(ttl_minutes)
        if not cleaned:
            rec.secrets.pop(provider_id, None)
            if not rec.secrets:
                rec.expires_at = None
        else:
            rec.secrets[provider_id] = _encrypt_secret(cleaned)
            rec.expires_at = time.time() + min(rec.ttl_minutes * 60, MAX_SESSION_TTL_SECONDS)
    return get_session_status()


def clear_session_provider_key(provider_id: str) -> dict[str, Any]:
    with _lock:
        rec = _get_session_unlocked(create=False)
        if rec is not None:
            rec.secrets.pop(provider_id, None)
            if not rec.secrets:
                rec.expires_at = None
    return get_session_status()


def clear_all_session_keys() -> dict[str, Any]:
    sid = get_current_session_id()
    if sid:
        with _lock:
            _sessions.pop(sid, None)
    return get_session_status()


def get_provider_credential(provider_id: str) -> tuple[str | None, str, str | None]:
    """Return (api_key, source, masked) strictly from the active session vault."""
    with _lock:
        rec = _get_session_unlocked(create=False)
        secret = rec.secrets.get(provider_id) if rec else None
        if secret is None:
            return (None, "none", None)
        return (_decrypt_secret(secret), "session", secret.masked)


def log_event(level: str, event: str, meta: dict[str, Any] | None = None) -> None:
    payload: dict[str, Any] = {
        "ts": datetime.now(timezone.utc).isoformat(),
        "level": level,
        "event": event,
    }
    if meta:
        payload["meta"] = {
            k: v for k, v in meta.items() if not _SENSITIVE_LOG_KEY_RE.search(k)
        }
    stream = sys.stderr if level in ("error", "warn") else sys.stdout
    stream.write(json.dumps(payload) + "\n")
    stream.flush()
