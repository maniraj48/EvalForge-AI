"""Async provider adapters for Google Gemini, OpenAI, Anthropic Claude, and Groq."""

from __future__ import annotations

import asyncio
import hashlib
import math
import re
import time
from typing import Any
from urllib.parse import urlparse

import httpx

from .env import get_provider_credential
from .pricing import DEFAULT_MODELS, estimate_token_count, find_model_pricing
from .store import load_store

PROVIDER_META: dict[str, dict[str, Any]] = {
    "gemini": {
        "id": "gemini",
        "name": "Google Gemini",
        "description": "Official Google Gemini API (Gemini Helium, 3.5 Flash Lite, 4 Hydrogen).",
        "capabilities": {
            "supportsSystemInstruction": True,
            "supportsTemperature": True,
            "supportsMaxTokens": True,
            "supportsThinkingLevel": True,
            "supportsSearchGrounding": True,
            "supportsEmbeddings": True,
            "supportsModelDiscovery": True,
        },
    },
    "openai": {
        "id": "openai",
        "name": "OpenAI",
        "description": "Official OpenAI Chat Completions API (GPT-4o, GPT-4.1 mini).",
        "base_url": "https://api.openai.com/v1",
        "capabilities": {
            "supportsSystemInstruction": True,
            "supportsTemperature": True,
            "supportsMaxTokens": True,
            "supportsThinkingLevel": False,
            "supportsSearchGrounding": False,
            "supportsEmbeddings": False,
            "supportsModelDiscovery": True,
        },
    },
    "anthropic": {
        "id": "anthropic",
        "name": "Anthropic Claude",
        "description": "Official Anthropic Messages API supporting Claude 3.5 and 3.7 models.",
        "capabilities": {
            "supportsSystemInstruction": True,
            "supportsTemperature": True,
            "supportsMaxTokens": True,
            "supportsThinkingLevel": False,
            "supportsSearchGrounding": False,
            "supportsEmbeddings": False,
            "supportsModelDiscovery": True,
        },
    },
    "groq": {
        "id": "groq",
        "name": "Groq",
        "description": "Groq Cloud ultra-fast inference (Llama 3.3, Llama 3.1, Mixtral).",
        "base_url": "https://api.groq.com/openai/v1",
        "capabilities": {
            "supportsSystemInstruction": True,
            "supportsTemperature": True,
            "supportsMaxTokens": True,
            "supportsThinkingLevel": False,
            "supportsSearchGrounding": False,
            "supportsEmbeddings": False,
            "supportsModelDiscovery": True,
        },
    },
}

_GROQ_SKIP_RE = re.compile(
    r"whisper|tts|audio|guard|safeguard|prompt-guard|embed|moderation|orpheus|playai|vision-preview",
    re.I,
)
_GEMINI_SKIP_RE = re.compile(
    r"embedding|imagen|veo|aqa|tts|native-audio|audio|speech|transcribe|image|live|realtime|vision|music|lyria|robotics|bisect|computer-use|^gemini-(?:1\.|2\.)",
    re.I,
)
_OPENAI_CHAT_RE = re.compile(r"^(gpt-|o\d)")
_OPENAI_SKIP_RE = re.compile(r"realtime|audio|transcribe|tts|image")
_MODEL_DISCOVERY_CACHE: dict[tuple[str, str], tuple[float, list[dict[str, Any]]]] = {}
_MODEL_DISCOVERY_TTL_SEC = 60.0
_VERIFIED_MODELS_CACHE: dict[tuple[str, str], tuple[float, list[dict[str, Any]]]] = {}
_VERIFIED_MODELS_TTL_SEC = 300.0


def invalidate_model_cache(provider_id: str | None = None, api_key: str | None = None) -> None:
    """Invalidate cached models. With api_key, only that user's entries are
    dropped; without it, all entries for the provider (or everything)."""
    if provider_id is not None and api_key:
        key_hash = hashlib.sha256(api_key.encode("utf-8")).hexdigest()[:16]
        _MODEL_DISCOVERY_CACHE.pop((provider_id, key_hash), None)
        _VERIFIED_MODELS_CACHE.pop((provider_id, key_hash), None)
        return
    if provider_id is None:
        _MODEL_DISCOVERY_CACHE.clear()
        _VERIFIED_MODELS_CACHE.clear()
        return
    for cache in (_MODEL_DISCOVERY_CACHE, _VERIFIED_MODELS_CACHE):
        for k in [k for k in cache if k[0] == provider_id]:
            cache.pop(k, None)


def _is_safe_external_url(url_string: str) -> bool:
    try:
        parsed = urlparse(url_string)
        if parsed.scheme not in ("https", "http"):
            return False
        host = (parsed.hostname or "").lower()
        if not host:
            return False
        if host in ("169.254.169.254", "metadata.google.internal", "localhost", "127.0.0.1", "::1"):
            return False
        if host.startswith("10.") or host.startswith("192.168."):
            return False
        if re.match(r"^172\.(1[6-9]|2\d|3[0-1])\.", host):
            return False
        return True
    except ValueError:
        return False


def _get_gemini_client() -> Any | None:
    api_key, _, _ = get_provider_credential("gemini")
    if not api_key:
        return None
    from google import genai  # lazy import so startup works even without calling Gemini

    return genai.Client(api_key=api_key)


def _normalize_gemini_error(err: Exception) -> str:
    raw = str(err)
    if re.search(r"API_KEY_INVALID|PERMISSION_DENIED|\b403\b", raw):
        return "Google Gemini API key is missing or invalid. Please check your key in AI providers."
    if re.search(r"RESOURCE_EXHAUSTED|\b429\b", raw):
        return "Gemini rate limit or quota exceeded (429). Retry shortly or use another API key."
    if re.search(r"NOT_FOUND|\b404\b", raw):
        return f"Gemini model not found: {raw}"
    return raw


def is_provider_configured(provider_id: str) -> bool:
    api_key, _, _ = get_provider_credential(provider_id)
    return bool(api_key)


async def _discover_gemini_models(defaults: list[dict[str, Any]]) -> list[dict[str, Any]]:
    def _call() -> list[dict[str, Any]]:
        client = _get_gemini_client()
        if client is None:
            return []
        raw_models = list(client.models.list())
        by_id: dict[str, str] = {}
        for m in raw_models:
            raw_name = getattr(m, "name", "") or ""
            m_id = raw_name.removeprefix("models/").strip()
            if not m_id or "gemini" not in m_id.lower() or _GEMINI_SKIP_RE.search(m_id):
                continue
            actions = getattr(m, "supported_actions", None)
            if isinstance(actions, (list, tuple)) and actions and "generateContent" not in actions:
                continue
            disp = getattr(m, "display_name", None) or m_id
            by_id[m_id] = disp
        if not by_id:
            return defaults
        discovered: list[dict[str, Any]] = []
        seen: set[str] = set()
        for d in defaults:
            if d["id"] in by_id:
                discovered.append(d)
                seen.add(d["id"])
        for m_id in sorted(by_id):
            if m_id in seen:
                continue
            in_price, out_price = find_model_pricing("gemini", m_id)
            discovered.append(
                {
                    "id": m_id,
                    "providerId": "gemini",
                    "displayName": by_id[m_id],
                    "inputPricePerMillion": in_price,
                    "outputPricePerMillion": out_price,
                    "isDefault": len(discovered) == 0,
                    "notes": "Discovered from Google Gemini API.",
                }
            )
            if len(discovered) >= 15:
                break
        return discovered or defaults

    return await asyncio.wait_for(asyncio.to_thread(_call), timeout=15.0)


async def _discover_anthropic_models(api_key: str, defaults: list[dict[str, Any]]) -> list[dict[str, Any]]:
    async with httpx.AsyncClient(timeout=8.0) as client:
        res = await client.get(
            "https://api.anthropic.com/v1/models",
            headers={
                "x-api-key": api_key,
                "anthropic-version": "2023-06-01",
            },
        )
    if res.status_code != 200:
        return defaults
    data = res.json().get("data")
    if not isinstance(data, list) or not data:
        return defaults
    by_id: dict[str, str] = {}
    for m in data:
        if isinstance(m, dict) and isinstance(m.get("id"), str):
            by_id[m["id"]] = m.get("display_name") or m["id"]
    if not by_id:
        return defaults
    discovered: list[dict[str, Any]] = []
    seen: set[str] = set()
    for d in defaults:
        if d["id"] in by_id:
            discovered.append(d)
            seen.add(d["id"])
    for m_id in sorted(by_id):
        if m_id in seen:
            continue
        in_price, out_price = find_model_pricing("anthropic", m_id)
        discovered.append(
            {
                "id": m_id,
                "providerId": "anthropic",
                "displayName": by_id[m_id],
                "inputPricePerMillion": in_price,
                "outputPricePerMillion": out_price,
                "isDefault": len(discovered) == 0,
                "notes": "Discovered from Anthropic API.",
            }
        )
        if len(discovered) >= 15:
            break
    return discovered or defaults


async def list_models_for_provider(provider_id: str, discover: bool = False) -> list[dict[str, Any]]:
    defaults = DEFAULT_MODELS.get(provider_id, [])
    api_key, _, _ = get_provider_credential(provider_id)
    if not api_key:
        return []

    key_hash = hashlib.sha256(api_key.encode("utf-8")).hexdigest()[:16]
    cache_key = (provider_id, key_hash)
    now = time.monotonic()
    if not discover:
        verified = _VERIFIED_MODELS_CACHE.get(cache_key)
        if verified and verified[0] > now:
            return verified[1]
        cached = _MODEL_DISCOVERY_CACHE.get(cache_key)
        if cached and cached[0] > now:
            return cached[1]

    try:
        if provider_id == "gemini":
            result = await _discover_gemini_models(defaults)
            _MODEL_DISCOVERY_CACHE[cache_key] = (now + _MODEL_DISCOVERY_TTL_SEC, result)
            return result
        if provider_id == "anthropic":
            result = await _discover_anthropic_models(api_key, defaults)
            _MODEL_DISCOVERY_CACHE[cache_key] = (now + _MODEL_DISCOVERY_TTL_SEC, result)
            return result

        base_url = PROVIDER_META[provider_id]["base_url"]
        if not _is_safe_external_url(base_url):
            return defaults

        async with httpx.AsyncClient(timeout=8.0) as client:
            res = await client.get(
                f"{base_url}/models",
                headers={"Authorization": f"Bearer {api_key}"},
            )
            if res.status_code != 200:
                return defaults
            data = res.json().get("data")
            if not isinstance(data, list) or not data:
                return defaults
            discovered: list[dict[str, Any]] = []
            seen: set[str] = set()
            ids = {m.get("id") for m in data if isinstance(m, dict) and isinstance(m.get("id"), str)}
            for d in defaults:
                if d["id"] in ids:
                    discovered.append(d)
                    seen.add(d["id"])
            candidates = []
            for m_id in sorted(ids):
                if m_id in seen:
                    continue
                if provider_id == "openai":
                    if _OPENAI_CHAT_RE.match(m_id) and not _OPENAI_SKIP_RE.search(m_id):
                        candidates.append(m_id)
                elif provider_id == "groq":
                    if not _GROQ_SKIP_RE.search(m_id):
                        candidates.append(m_id)
            for m_id in candidates[:12]:
                in_price, out_price = find_model_pricing(provider_id, m_id)
                discovered.append(
                    {
                        "id": m_id,
                        "providerId": provider_id,
                        "displayName": m_id,
                        "inputPricePerMillion": in_price,
                        "outputPricePerMillion": out_price,
                        "isDefault": len(discovered) == 0,
                        "notes": "Discovered from provider API.",
                    }
                )
            result = discovered or defaults
            _MODEL_DISCOVERY_CACHE[cache_key] = (now + _MODEL_DISCOVERY_TTL_SEC, result)
            return result
    except Exception:
        return defaults


async def list_provider_statuses(discover: bool = False) -> list[dict[str, Any]]:
    store = load_store()
    prefs = store.get("providerPrefs", {})
    statuses: list[dict[str, Any]] = []
    for pid in ("gemini", "openai", "anthropic", "groq"):
        meta = PROVIDER_META[pid]
        api_key, source, masked = get_provider_credential(pid)
        pref = prefs.get(pid, {"enabled": True})
        models = await list_models_for_provider(pid, discover=discover)
        statuses.append(
            {
                "id": pid,
                "name": meta["name"],
                "description": meta["description"],
                "configured": bool(api_key),
                "enabled": bool(pref.get("enabled", True)),
                "credentialSource": source,
                "maskedKey": masked,
                "capabilities": meta["capabilities"],
                "models": models,
                "lastTestedAt": pref.get("lastTestedAt"),
                "lastTestOk": pref.get("lastTestOk"),
                "lastTestMessage": pref.get("lastTestMessage"),
            }
        )
    return statuses


async def _probe_model(provider_id: str, model_id: str, timeout_ms: int = 8_000) -> bool:
    """Return True iff the model responds to a minimal generation request within timeout_ms."""
    try:
        out = await generate_with_provider(
            provider_id=provider_id,
            model_id=model_id,
            prompt="Reply with the single word: ok",
            max_tokens=16,
            thinking_level="minimal" if provider_id == "gemini" else None,
            timeout_ms=timeout_ms,
        )
        return bool(out.get("text"))
    except Exception:
        return False


async def test_provider_connection(provider_id: str) -> dict[str, Any]:
    api_key, _, _ = get_provider_credential(provider_id)
    name = PROVIDER_META[provider_id]["name"]
    if not api_key:
        return {
            "ok": False,
            "message": f"No {name} API key entered for this session.",
        }

    key_hash = hashlib.sha256(api_key.encode("utf-8")).hexdigest()[:16]
    cache_key = (provider_id, key_hash)

    start = time.monotonic()
    candidates = await list_models_for_provider(provider_id, discover=True)
    if not candidates:
        return {
            "ok": False,
            "message": f"No candidate models found for {name}. Verify your API key.",
        }

    # Probe at most 3 candidates, sequentially, stopping at the first success.
    # Probing every discovered model would burn the user's quota/money, and
    # the discovered list must not shrink to only the probed models.
    probed = 0
    verified_model: dict[str, Any] | None = None
    for model in candidates[:3]:
        probed += 1
        if await _probe_model(provider_id, model["id"], timeout_ms=8_000):
            verified_model = model
            break
    elapsed = round((time.monotonic() - start) * 1000)

    now = time.monotonic()
    if verified_model is not None:
        _VERIFIED_MODELS_CACHE[cache_key] = (now + _VERIFIED_MODELS_TTL_SEC, candidates)
        _MODEL_DISCOVERY_CACHE[cache_key] = (now + _MODEL_DISCOVERY_TTL_SEC, candidates)
        return {
            "ok": True,
            "message": f"Connected to {name} ({elapsed} ms). Verified model {verified_model['id']} after probing {probed} of {len(candidates)} models.",
            "modelCount": len(candidates),
            "verifiedModelId": verified_model["id"],
            "probedCount": probed,
        }

    _VERIFIED_MODELS_CACHE.pop(cache_key, None)
    return {
        "ok": False,
        "message": f"Could not verify {name}: none of the first {probed} candidate models responded within 8s. Check your API key or quota.",
        "modelCount": len(candidates),
        "probedCount": probed,
    }


async def generate_with_provider(
    *,
    provider_id: str,
    model_id: str,
    prompt: str,
    system_instruction: str | None = None,
    temperature: float | None = None,
    max_tokens: int | None = None,
    thinking_level: str | None = None,
    timeout_ms: int = 45_000,
) -> dict[str, Any]:
    api_key, _, _ = get_provider_credential(provider_id)
    if not api_key:
        raise RuntimeError(f"Add your {PROVIDER_META[provider_id]['name']} API key in AI providers to run this model.")

    timeout_sec = max(5.0, min(120.0, timeout_ms / 1000.0))

    if provider_id == "gemini":
        def _call() -> dict[str, Any]:
            client = _get_gemini_client()
            if client is None:
                raise RuntimeError("Add your Google Gemini API key in AI providers to run this model.")
            start = time.monotonic()
            gen_cfg: dict[str, Any] = {}
            if thinking_level:
                safe_level = "low" if (model_id == "gemini-4-hydrogen" and thinking_level == "minimal") else thinking_level
                gen_cfg["thinking_level"] = safe_level
            if temperature is not None:
                gen_cfg["temperature"] = min(max(temperature, 0.0), 2.0)
            if max_tokens and max_tokens > 0:
                gen_cfg["max_output_tokens"] = max(max_tokens, 256)

            kwargs: dict[str, Any] = {
                "model": model_id,
                "input": prompt,
                "store": False,
            }
            if system_instruction and system_instruction.strip():
                kwargs["system_instruction"] = system_instruction.strip()
            if gen_cfg:
                kwargs["generation_config"] = gen_cfg

            interaction = client.interactions.create(**kwargs)
            latency_ms = round((time.monotonic() - start) * 1000)
            text = (getattr(interaction, "output_text", "") or "").strip()
            usage = getattr(interaction, "usage", None)
            in_tok = (
                getattr(usage, "total_input_tokens", None)
                or getattr(usage, "prompt_token_count", None)
                if usage
                else None
            )
            out_tok = (
                getattr(usage, "total_output_tokens", None)
                or getattr(usage, "candidates_token_count", None)
                if usage
                else None
            )
            tot_tok = (
                getattr(usage, "total_tokens", None)
                or getattr(usage, "total_token_count", None)
                if usage
                else None
            )
            estimated = in_tok is None
            if in_tok is None:
                in_tok = estimate_token_count(f"{system_instruction or ''}\n{prompt}")
            if out_tok is None:
                out_tok = estimate_token_count(text)
            if tot_tok is None:
                tot_tok = in_tok + out_tok
            return {
                "text": text,
                "latencyMs": latency_ms,
                "usage": {
                    "inputTokens": in_tok,
                    "outputTokens": out_tok,
                    "totalTokens": tot_tok,
                    "estimated": estimated,
                },
                "citations": [],
            }

        try:
            return await asyncio.wait_for(asyncio.to_thread(_call), timeout=timeout_sec)
        except asyncio.TimeoutError as err:
            raise RuntimeError(f"Google Gemini request timed out after {int(timeout_sec)}s.") from err
        except Exception as err:
            raise RuntimeError(_normalize_gemini_error(err)) from err

    if provider_id == "anthropic":
        body: dict[str, Any] = {
            "model": model_id,
            "max_tokens": max_tokens if max_tokens and max_tokens > 0 else 1024,
            "messages": [{"role": "user", "content": prompt}],
        }
        if system_instruction and system_instruction.strip():
            body["system"] = system_instruction.strip()
        if temperature is not None:
            body["temperature"] = min(max(temperature, 0.0), 1.0)
        start = time.monotonic()
        try:
            async with httpx.AsyncClient(timeout=timeout_sec) as client:
                res = await client.post(
                    "https://api.anthropic.com/v1/messages",
                    headers={
                        "Content-Type": "application/json",
                        "x-api-key": api_key,
                        "anthropic-version": "2023-06-01",
                    },
                    json=body,
                )
        except httpx.TimeoutException as err:
            raise RuntimeError("Anthropic request timed out.") from err
        if res.status_code in (401, 403):
            raise RuntimeError(f"Anthropic rejected the API key ({res.status_code}).")
        if res.status_code == 429:
            raise RuntimeError("Anthropic rate limit reached (429). Retry shortly.")
        if res.status_code >= 400:
            raise RuntimeError(f"Anthropic error ({res.status_code}): {res.text[:240]}")
        data = res.json()
        latency_ms = round((time.monotonic() - start) * 1000)
        text = "".join(
            block.get("text", "")
            for block in data.get("content", [])
            if isinstance(block, dict) and block.get("type") == "text"
        ).strip()
        usage = data.get("usage") or {}
        in_tok = usage.get("input_tokens")
        out_tok = usage.get("output_tokens")
        estimated = in_tok is None
        if in_tok is None:
            in_tok = estimate_token_count(f"{system_instruction or ''}\n{prompt}")
        if out_tok is None:
            out_tok = estimate_token_count(text)
        return {
            "text": text,
            "latencyMs": latency_ms,
            "usage": {
                "inputTokens": in_tok,
                "outputTokens": out_tok,
                "totalTokens": in_tok + out_tok,
                "estimated": estimated,
            },
            "citations": [],
        }

    # OpenAI-compatible (OpenAI, Groq)
    base_url = PROVIDER_META[provider_id]["base_url"]
    name = PROVIDER_META[provider_id]["name"]
    if not _is_safe_external_url(base_url):
        raise RuntimeError(f"{name} endpoint is unavailable.")

    messages: list[dict[str, str]] = []
    if system_instruction and system_instruction.strip():
        messages.append({"role": "system", "content": system_instruction.strip()})
    messages.append({"role": "user", "content": prompt})

    body = {"model": model_id, "messages": messages}
    if temperature is not None:
        body["temperature"] = temperature
    if max_tokens and max_tokens > 0:
        body["max_tokens"] = max_tokens

    start = time.monotonic()
    try:
        async with httpx.AsyncClient(timeout=timeout_sec) as client:
            res = await client.post(
                f"{base_url}/chat/completions",
                headers={
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {api_key}",
                },
                json=body,
            )
    except httpx.TimeoutException as err:
        raise RuntimeError(f"{name} request timed out.") from err

    if res.status_code in (401, 403):
        raise RuntimeError(f"{name} rejected the API key ({res.status_code}).")
    if res.status_code == 429:
        raise RuntimeError(f"{name} rate limit reached (429). Retry shortly.")
    if res.status_code == 413:
        detail = res.text[:220]
        try:
            err_msg = res.json().get("error", {}).get("message")
            if err_msg:
                detail = err_msg
        except Exception:
            pass
        raise RuntimeError(
            f"{name} request too large for {model_id} (413): {detail} "
            "Try lowering retrieved passages (topK), shortening the prompt, or selecting a higher-limit chat model."
        )
    if res.status_code == 404:
        raise RuntimeError(
            f"{name} model '{model_id}' is unavailable or not enabled for this API key (404). "
            "Refresh models in AI providers and select an available model."
        )
    if res.status_code >= 400:
        detail = res.text[:240]
        try:
            err_msg = res.json().get("error", {}).get("message")
            if err_msg:
                detail = err_msg
        except Exception:
            pass
        raise RuntimeError(f"{name} error ({res.status_code}): {detail}")

    data = res.json()
    latency_ms = round((time.monotonic() - start) * 1000)
    choices = data.get("choices") or []
    text = (choices[0].get("message", {}).get("content", "") if choices else "").strip()
    usage = data.get("usage") or {}
    in_tok = usage.get("prompt_tokens")
    out_tok = usage.get("completion_tokens")
    tot_tok = usage.get("total_tokens")
    estimated = in_tok is None
    if in_tok is None:
        in_tok = estimate_token_count(f"{system_instruction or ''}\n{prompt}")
    if out_tok is None:
        out_tok = estimate_token_count(text)
    if tot_tok is None:
        tot_tok = in_tok + out_tok
    return {
        "text": text,
        "latencyMs": latency_ms,
        "usage": {
            "inputTokens": in_tok,
            "outputTokens": out_tok,
            "totalTokens": tot_tok,
            "estimated": estimated,
        },
        "citations": [],
    }


async def embed_texts_with_gemini(texts: list[str]) -> list[list[float]]:
    if not texts:
        return []

    def _call() -> list[list[float]]:
        client = _get_gemini_client()
        if client is None:
            raise RuntimeError("Add your Google Gemini API key in AI providers to generate embeddings.")
        vectors: list[list[float]] = []
        for i in range(0, len(texts), 20):
            batch = texts[i : i + 20]
            result = client.models.embed_content(model="gemini-embedding-2", contents=batch)
            for emb in getattr(result, "embeddings", []) or []:
                vals = getattr(emb, "values", None)
                vectors.append(list(vals) if vals is not None else [])
        return vectors

    return await asyncio.wait_for(asyncio.to_thread(_call), timeout=30.0)


def cosine_similarity(a: list[float], b: list[float]) -> float | None:
    if not a or not b or len(a) != len(b):
        return None
    dot = sum(x * y for x, y in zip(a, b))
    norm_a = sum(x * x for x in a)
    norm_b = sum(y * y for y in b)
    if norm_a == 0 or norm_b == 0:
        return None
    return dot / (math.sqrt(norm_a) * math.sqrt(norm_b))
