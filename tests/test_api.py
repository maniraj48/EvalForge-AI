"""End-to-end FastAPI + SQLAlchemy tests for EvalForge AI (with mocked provider calls)."""

from __future__ import annotations

import uuid
from typing import Any

import pytest
from fastapi.testclient import TestClient


@pytest.fixture()
def client(tmp_path: Any, monkeypatch: pytest.MonkeyPatch) -> TestClient:
    db_file = tmp_path / "test_evalforge.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{db_file.as_posix()}")

    # Reload database and store modules so each test gets an isolated SQLite DB
    import importlib
    import backend.database as db_mod
    import backend.models as models_mod
    import backend.store as store_mod
    import backend.main as main_mod

    importlib.reload(db_mod)
    importlib.reload(models_mod)
    importlib.reload(store_mod)
    importlib.reload(main_mod)

    with TestClient(main_mod.app) as tc:
        yield tc


def test_health_and_docs(client: TestClient) -> None:
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["ok"] is True
    assert body["backend"] == "fastapi"
    assert body["dbOk"] is True
    assert body["database"] in ("sqlite", "postgresql")

    docs = client.get("/docs")
    assert docs.status_code == 200

    schema = client.get("/openapi.json")
    assert schema.status_code == 200
    assert "/api/compare" in schema.json()["paths"]


def test_session_and_provider_credentials(client: TestClient) -> None:
    s = client.get("/api/session")
    assert s.status_code == 200
    assert s.json()["session"]["activeKeyCount"] == 0

    ttl = client.put("/api/session/ttl", json={"ttlMinutes": 30})
    assert ttl.status_code == 200
    assert ttl.json()["session"]["ttlMinutes"] == 30

    bad_ttl = client.put("/api/session/ttl", json={"ttlMinutes": 45})
    assert bad_ttl.status_code == 400

    cred = client.post("/api/providers/openai/credential", json={"apiKey": "sk-test-secret-123456"})
    assert cred.status_code == 200
    assert cred.json()["provider"]["configured"] is True
    assert "sk-test-secret-123456" not in cred.text
    assert cred.json()["session"]["activeKeyCount"] == 1

    tog = client.post("/api/providers/openai/toggle", json={"enabled": False})
    assert tog.status_code == 200
    assert tog.json()["provider"]["enabled"] is False

    cleared = client.delete("/api/session/keys")
    assert cleared.status_code == 200
    assert cleared.json()["session"]["activeKeyCount"] == 0


def test_templates_crud_and_reset(client: TestClient) -> None:
    initial = client.get("/api/templates")
    assert initial.status_code == 200
    assert len(initial.json()["templates"]) >= 6

    created = client.post(
        "/api/templates",
        json={
            "title": "Custom Test Template",
            "category": "Coding",
            "prompt": "Write a binary search in Python.",
            "systemInstruction": "Be concise.",
        },
    )
    assert created.status_code == 201
    tpl_id = created.json()["template"]["id"]

    updated = client.put(f"/api/templates/{tpl_id}", json={"title": "Updated Template"})
    assert updated.status_code == 200
    assert updated.json()["template"]["title"] == "Updated Template"

    deleted = client.delete(f"/api/templates/{tpl_id}")
    assert deleted.status_code == 200

    missing = client.delete(f"/api/templates/{tpl_id}")
    assert missing.status_code == 404

    reset = client.post("/api/templates/reset")
    assert reset.status_code == 200
    assert len(reset.json()["templates"]) >= 6


def test_compare_batch_history_review_and_leaderboard(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    import backend.main as main_mod

    # Connect fake keys for two providers
    client.post("/api/providers/openai/credential", json={"apiKey": "sk-test-openai-key"})
    client.post("/api/providers/groq/credential", json={"apiKey": "gsk_test_groq_key"})

    async def _fake_generate(**kwargs: Any) -> dict[str, Any]:
        model_id = kwargs["model_id"]
        return {
            "text": f"HTTPS uses TLS certificates and session keys to encrypt traffic ({model_id}).",
            "latencyMs": 120,
            "usage": {"inputTokens": 25, "outputTokens": 18, "totalTokens": 43, "estimated": False},
            "citations": [],
        }

    monkeypatch.setattr(main_mod, "generate_with_provider", _fake_generate)

    cmp_res = client.post(
        "/api/compare",
        json={
            "prompt": "Explain HTTPS encryption briefly.",
            "referenceAnswer": "HTTPS uses TLS certificates and session keys to encrypt traffic.",
            "models": [
                {"providerId": "openai", "modelId": "gpt-4o-mini", "displayName": "GPT-4o mini"},
                {"providerId": "groq", "modelId": "llama-3.3-70b-versatile", "displayName": "Llama 3.3"},
            ],
        },
    )
    assert cmp_res.status_code == 200
    run = cmp_res.json()["run"]
    assert len(run["responses"]) == 2
    assert all(r["status"] == "success" for r in run["responses"])
    assert run["overallWinnerModelId"] is not None

    # Verify history persistence & human review
    hist = client.get("/api/history")
    assert hist.status_code == 200
    assert len(hist.json()["runs"]) == 1

    resp_id = run["responses"][0]["id"]
    rev = client.post(
        f"/api/history/{run['id']}/responses/{resp_id}/review",
        json={"score": 92, "notes": "Accurate and concise.", "reviewerLabel": "QA"},
    )
    assert rev.status_code == 200
    reviewed_resp = next(r for r in rev.json()["run"]["responses"] if r["id"] == resp_id)
    assert reviewed_resp["evaluation"]["humanReview"]["score"] == 92

    # Batch suite
    batch = client.post(
        "/api/batch/run",
        json={
            "items": [{"prompt": "What is TLS?"}, {"prompt": "What is DNS?"}],
            "models": [{"providerId": "openai", "modelId": "gpt-4o-mini"}],
        },
    )
    assert batch.status_code == 200
    assert batch.json()["totalPrompts"] == 2

    # Overview & Leaderboard aggregation
    ov = client.get("/api/overview")
    assert ov.status_code == 200
    assert ov.json()["summary"]["totalRuns"] == 3

    lb = client.get("/api/leaderboard")
    assert lb.status_code == 200
    assert len(lb.json()["entries"]) >= 2

    # Delete & clear history
    del_one = client.delete(f"/api/history/{run['id']}")
    assert del_one.status_code == 200
    del_all = client.delete("/api/history")
    assert del_all.status_code == 200
    assert client.get("/api/history").json()["runs"] == []


def test_document_upload_and_rag_evaluation(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    import backend.main as main_mod

    client.post("/api/providers/openai/credential", json={"apiKey": "sk-test-openai-key"})

    async def _fake_generate(**_kwargs: Any) -> dict[str, Any]:
        return {
            "text": "EvalForge AI uses FastAPI and SQLAlchemy for deterministic benchmarking.",
            "latencyMs": 95,
            "usage": {"inputTokens": 40, "outputTokens": 14, "totalTokens": 54, "estimated": False},
            "citations": [],
        }

    monkeypatch.setattr(main_mod, "generate_with_provider", _fake_generate)

    content = b"EvalForge AI Architecture.\n\nEvalForge AI uses FastAPI and SQLAlchemy for deterministic benchmarking."
    up = client.post(
        "/api/documents/upload",
        files={"file": ("architecture.txt", content, "text/plain")},
    )
    assert up.status_code == 201
    doc_id = up.json()["document"]["id"]

    ev = client.post(
        f"/api/documents/{doc_id}/evaluate",
        json={
            "prompt": "What stack does EvalForge AI use?",
            "models": [{"providerId": "openai", "modelId": "gpt-4o-mini"}],
            "topK": 2,
        },
    )
    assert ev.status_code == 200
    assert ev.json()["run"]["type"] == "document"
    assert len(ev.json()["run"]["evidence"]) >= 1

    rm = client.delete(f"/api/documents/{doc_id}")
    assert rm.status_code == 200


def test_prompt_versions_experiments_and_backup_import(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    import backend.main as main_mod

    client.post("/api/providers/openai/credential", json={"apiKey": "sk-test-openai-key"})

    async def _fake_generate(**_kwargs: Any) -> dict[str, Any]:
        return {
            "text": "Structured response output.",
            "latencyMs": 80,
            "usage": {"inputTokens": 15, "outputTokens": 5, "totalTokens": 20, "estimated": False},
            "citations": [],
        }

    monkeypatch.setattr(main_mod, "generate_with_provider", _fake_generate)

    pv1 = client.post(
        "/api/prompt-versions",
        json={"name": "Concise", "label": "V1", "systemInstruction": "Be brief."},
    ).json()["promptVersion"]
    pv2 = client.post(
        "/api/prompt-versions",
        json={"name": "Detailed", "label": "V2", "systemInstruction": "Be thorough."},
    ).json()["promptVersion"]

    exp = client.post(
        "/api/experiments/run",
        json={
            "title": "V1 vs V2",
            "query": "Summarize microservices.",
            "models": [{"providerId": "openai", "modelId": "gpt-4o-mini"}],
            "versionIds": [pv1["id"], pv2["id"]],
        },
    )
    assert exp.status_code == 201
    assert len(exp.json()["experiment"]["run"]["responses"]) == 2

    exported = client.get("/api/session/export")
    assert exported.status_code == 200
    backup = exported.json()
    assert backup["schema"] == "evalforge-backup-v1"

    # Import in replace mode with a synthetic run
    backup["mode"] = "replace"
    backup["runs"] = [
        {
            "id": str(uuid.uuid4()),
            "type": "live",
            "prompt": "Imported prompt",
            "taskCategory": "General Q&A",
            "createdAt": "2026-12-25T00:00:00Z",
            "config": {},
            "evidence": [],
            "responses": [],
        }
    ]
    imp = client.post("/api/session/import", json=backup)
    assert imp.status_code == 200
    assert imp.json()["imported"]["runs"] == 1


def test_csrf_and_vite_proxy_origin_handling(client: TestClient) -> None:
    # Trusted Vite dev origin (localhost:3000) with rewritten proxy Host (127.0.0.1:8000)
    ok_res = client.put(
        "/api/settings",
        json={"maxConcurrency": 4},
        headers={"Origin": "http://localhost:3000", "Host": "127.0.0.1:8000"},
    )
    assert ok_res.status_code == 200

    # Untrusted cross-origin mutation must still be rejected
    blocked = client.put(
        "/api/settings",
        json={"maxConcurrency": 2},
        headers={"Origin": "https://evil.example.com", "Host": "127.0.0.1:8000"},
    )
    assert blocked.status_code == 403


def test_groq_auto_model_discovery(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    import httpx
    import backend.providers as providers_mod

    providers_mod._MODEL_DISCOVERY_CACHE.clear()

    class _FakeResp:
        status_code = 200

        def json(self) -> dict[str, Any]:
            return {
                "data": [
                    {"id": "llama-3.1-8b-instant"},
                    {"id": "qwen/qwen3-32b"},
                    {"id": "whisper-large-v3"},
                ]
            }

    class _FakeClient:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            pass

        async def __aenter__(self) -> "_FakeClient":
            return self

        async def __aexit__(self, *args: Any) -> None:
            return None

        async def get(self, *_args: Any, **_kwargs: Any) -> _FakeResp:
            return _FakeResp()

    monkeypatch.setattr(httpx, "AsyncClient", _FakeClient)

    res = client.post("/api/providers/groq/credential", json={"apiKey": "gsk_discovery_test_123"})
    assert res.status_code == 200
    model_ids = [m["id"] for m in res.json()["provider"]["models"]]
    assert "llama-3.1-8b-instant" in model_ids
    assert "qwen/qwen3-32b" in model_ids
    assert "whisper-large-v3" not in model_ids
    assert "llama-3.3-70b-versatile" not in model_ids

    # Unconfigured providers expose 0 models
    all_providers = client.get("/api/providers").json()["providers"]
    openai_p = next(p for p in all_providers if p["id"] == "openai")
    assert openai_p["configured"] is False
    assert openai_p["models"] == []


def test_gemini_discovery_filters_deprecated_models(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    import types
    import backend.providers as providers_mod

    providers_mod._MODEL_DISCOVERY_CACHE.clear()

    fake_models = [
        types.SimpleNamespace(name="models/gemini-2.5-flash", display_name="Gemini 2.5 Flash", supported_actions=["generateContent"]),
        types.SimpleNamespace(name="models/gemini-3-pro-image-preview", display_name="Gemini 3 Pro Image", supported_actions=["generateContent"]),
        types.SimpleNamespace(name="models/gemini-3.5-flash-lite", display_name="Gemini 3.5 Flash Lite", supported_actions=["generateContent"]),
        types.SimpleNamespace(name="models/gemini-helium", display_name="Gemini Helium", supported_actions=["generateContent"]),
    ]

    class _FakeGenaiClient:
        class models:
            @staticmethod
            def list() -> list[Any]:
                return fake_models

    monkeypatch.setattr(providers_mod, "_get_gemini_client", lambda: _FakeGenaiClient())

    res = client.post("/api/providers/gemini/credential", json={"apiKey": "AIzaSyFakeTestKey123456"})
    assert res.status_code == 200
    model_ids = [m["id"] for m in res.json()["provider"]["models"]]
    assert "gemini-2.5-flash" not in model_ids
    assert "gemini-3-pro-image-preview" not in model_ids
    assert "gemini-3.5-flash-lite" in model_ids
    assert "gemini-helium" in model_ids

    # Verify spend estimation works for discovered models across all providers
    from backend.pricing import estimate_cost_usd
    for pid, mid in [
        ("gemini", "gemini-3.5-flash-lite"),
        ("openai", "gpt-4.1"),
        ("anthropic", "claude-sonnet-4-20250514"),
        ("groq", "qwen/qwen3-32b"),
    ]:
        cost = estimate_cost_usd(pid, mid, 1000, 500)
        assert cost is not None and cost > 0


def test_provider_test_filters_broken_models(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    import backend.providers as providers_mod

    providers_mod.invalidate_model_cache()

    async def _fake_discover(provider_id: str, discover: bool = False) -> list[dict[str, Any]]:
        if provider_id != "groq":
            return []
        if not discover:
            # Should hit _VERIFIED_MODELS_CACHE once test runs, so returning all here tests cache precedence
            return [
                {"id": "working-model", "providerId": "groq", "displayName": "Working", "isDefault": False},
                {"id": "broken-model", "providerId": "groq", "displayName": "Broken", "isDefault": True},
            ]
        return [
            {"id": "working-model", "providerId": "groq", "displayName": "Working", "isDefault": False},
            {"id": "broken-model", "providerId": "groq", "displayName": "Broken", "isDefault": True},
        ]

    async def _fake_generate(**kwargs: Any) -> dict[str, Any]:
        if kwargs["model_id"] == "broken-model":
            raise RuntimeError("404 model not found")
        return {"text": "ok", "latencyMs": 50, "usage": {"inputTokens": 5, "outputTokens": 1, "totalTokens": 6, "estimated": False}, "citations": []}

    monkeypatch.setattr(providers_mod, "generate_with_provider", _fake_generate)
    # Bypass HTTP discovery by mocking list_models_for_provider only for discover=True?
    # Better: mock httpx.AsyncClient.get for /models so real list_models_for_provider + _VERIFIED_MODELS_CACHE run!
    import httpx

    class _FakeResp:
        status_code = 200

        def json(self) -> dict[str, Any]:
            return {"data": [{"id": "llama-3.1-8b-instant"}, {"id": "broken-model"}]}

    class _FakeClient:
        def __init__(self, *args: Any, **kwargs: Any) -> None:
            pass

        async def __aenter__(self) -> "_FakeClient":
            return self

        async def __aexit__(self, *args: Any) -> None:
            return None

        async def get(self, *_args: Any, **_kwargs: Any) -> _FakeResp:
            return _FakeResp()

    monkeypatch.setattr(httpx, "AsyncClient", _FakeClient)

    client.post("/api/providers/groq/credential", json={"apiKey": "gsk_verify_test_123"})
    test_res = client.post("/api/providers/groq/test")
    assert test_res.status_code == 200
    body = test_res.json()
    assert body["result"]["ok"] is True
    assert "Verified 1/2 working models" in body["result"]["message"]
    assert [m["id"] for m in body["provider"]["models"]] == ["llama-3.1-8b-instant"]




