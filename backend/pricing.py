"""Model registry, pricing metadata, and token/cost estimation helpers."""

from __future__ import annotations

import math
from typing import Any

ProviderId = str  # 'gemini' | 'openai' | 'anthropic' | 'groq'

PROVIDER_IDS = ("gemini", "openai", "anthropic", "groq")

DEFAULT_MODELS: dict[str, list[dict[str, Any]]] = {
    "gemini": [
        {
            "id": "gemini-helium",
            "providerId": "gemini",
            "displayName": "Gemini Helium",
            "inputPricePerMillion": 0.15,
            "outputPricePerMillion": 0.6,
            "isDefault": True,
            "notes": "Balanced fast reasoning model.",
        },
        {
            "id": "gemini-3.5-flash-lite",
            "providerId": "gemini",
            "displayName": "Gemini 3.5 Flash Lite",
            "inputPricePerMillion": 0.075,
            "outputPricePerMillion": 0.3,
            "isDefault": True,
            "notes": "Low-latency, cost-efficient model for comparison.",
        },
        {
            "id": "gemini-4-hydrogen",
            "providerId": "gemini",
            "displayName": "Gemini 4 Hydrogen",
            "inputPricePerMillion": 0.25,
            "outputPricePerMillion": 1.0,
            "isDefault": False,
            "notes": "Higher-capacity model for complex prompts.",
        },
    ],
    "openai": [
        {
            "id": "gpt-4o-mini",
            "providerId": "openai",
            "displayName": "GPT-4o mini",
            "inputPricePerMillion": 0.15,
            "outputPricePerMillion": 0.6,
            "isDefault": True,
        },
        {
            "id": "gpt-4o",
            "providerId": "openai",
            "displayName": "GPT-4o",
            "inputPricePerMillion": 2.5,
            "outputPricePerMillion": 10.0,
            "isDefault": False,
        },
        {
            "id": "gpt-4.1-mini",
            "providerId": "openai",
            "displayName": "GPT-4.1 mini",
            "inputPricePerMillion": 0.4,
            "outputPricePerMillion": 1.6,
            "isDefault": False,
        },
    ],
    "anthropic": [
        {
            "id": "claude-3-5-haiku-latest",
            "providerId": "anthropic",
            "displayName": "Claude 3.5 Haiku",
            "inputPricePerMillion": 0.8,
            "outputPricePerMillion": 4.0,
            "isDefault": True,
        },
        {
            "id": "claude-3-7-sonnet-latest",
            "providerId": "anthropic",
            "displayName": "Claude 3.7 Sonnet",
            "inputPricePerMillion": 3.0,
            "outputPricePerMillion": 15.0,
            "isDefault": False,
        },
    ],
    "groq": [
        {
            "id": "llama-3.1-8b-instant",
            "providerId": "groq",
            "displayName": "Llama 3.1 8B Instant",
            "inputPricePerMillion": 0.05,
            "outputPricePerMillion": 0.08,
            "isDefault": True,
        },
        {
            "id": "llama-3.3-70b-versatile",
            "providerId": "groq",
            "displayName": "Llama 3.3 70B Versatile",
            "inputPricePerMillion": 0.59,
            "outputPricePerMillion": 0.79,
            "isDefault": False,
        },
    ],
}


_FAMILY_PRICING: dict[str, list[tuple[str, float, float]]] = {
    "gemini": [
        ("gemini-3.5-flash-lite", 0.075, 0.3),
        ("gemini-3.5-flash", 0.15, 0.6),
        ("gemini-helium", 0.15, 0.6),
        ("gemini-4-hydrogen", 0.25, 1.0),
        ("gemini-3-flash", 0.15, 0.6),
        ("gemini-3-pro", 1.25, 5.0),
    ],
    "openai": [
        ("gpt-4o-mini", 0.15, 0.6),
        ("gpt-4o", 2.5, 10.0),
        ("gpt-4.1-nano", 0.1, 0.4),
        ("gpt-4.1-mini", 0.4, 1.6),
        ("gpt-4.1", 2.0, 8.0),
        ("gpt-5-nano", 0.05, 0.4),
        ("gpt-5-mini", 0.25, 2.0),
        ("gpt-5", 1.25, 10.0),
        ("o4-mini", 1.1, 4.4),
        ("o3-mini", 1.1, 4.4),
        ("o3", 2.0, 8.0),
    ],
    "anthropic": [
        ("claude-3-5-haiku", 0.8, 4.0),
        ("claude-haiku-4", 0.8, 4.0),
        ("claude-3-5-sonnet", 3.0, 15.0),
        ("claude-3-7-sonnet", 3.0, 15.0),
        ("claude-sonnet-4", 3.0, 15.0),
        ("claude-opus-4", 15.0, 75.0),
    ],
    "groq": [
        ("llama-3.1-8b", 0.05, 0.08),
        ("llama-3.3-70b", 0.59, 0.79),
        ("llama-4-scout", 0.11, 0.34),
        ("llama-4-maverick", 0.2, 0.6),
        ("qwen", 0.29, 0.59),
        ("gpt-oss-120b", 0.15, 0.75),
        ("gpt-oss-20b", 0.1, 0.5),
        ("deepseek", 0.75, 0.99),
    ],
}

_PROVIDER_FALLBACK_PRICING: dict[str, tuple[float, float]] = {
    "gemini": (0.15, 0.6),
    "openai": (0.4, 1.6),
    "anthropic": (3.0, 15.0),
    "groq": (0.2, 0.5),
}


def find_model_pricing(provider_id: str, model_id: str) -> tuple[float | None, float | None]:
    for model in DEFAULT_MODELS.get(provider_id, []):
        if model["id"] == model_id:
            return (
                model.get("inputPricePerMillion"),
                model.get("outputPricePerMillion"),
            )
    lower = model_id.lower()
    for prefix, in_price, out_price in _FAMILY_PRICING.get(provider_id, []):
        if prefix in lower:
            return (in_price, out_price)
    if provider_id in _PROVIDER_FALLBACK_PRICING:
        return _PROVIDER_FALLBACK_PRICING[provider_id]
    return (None, None)


def estimate_cost_usd(
    provider_id: str,
    model_id: str,
    input_tokens: int | None,
    output_tokens: int | None,
) -> float | None:
    in_price, out_price = find_model_pricing(provider_id, model_id)
    if (
        in_price is None
        or out_price is None
        or input_tokens is None
        or output_tokens is None
    ):
        return None
    cost = (input_tokens / 1_000_000) * in_price + (output_tokens / 1_000_000) * out_price
    return round(cost, 6)


def estimate_token_count(text: str) -> int:
    trimmed = (text or "").strip()
    if not trimmed:
        return 0
    return max(1, math.ceil(len(trimmed) / 4))
