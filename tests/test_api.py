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
    # Batch runs are stored as their own type, not "live"
    assert all(r["type"] == "batch" for r in batch.json()["runs"])
    batch_hist = client.get("/api/history", params={"type": "batch"})
    assert batch_hist.json()["total"] == 2
    assert all(r["type"] == "batch" for r in batch_hist.json()["runs"])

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


def test_provider_test_probes_until_first_success_and_keeps_models(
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
    assert "Verified model llama-3.1-8b-instant" in body["result"]["message"]
    assert body["result"]["probedCount"] == 1
    # Discovered model list must not shrink to only probed models.
    assert [m["id"] for m in body["provider"]["models"]] == ["llama-3.1-8b-instant", "broken-model"]






def test_workspace_cookie_long_lived_signed_and_ttl_does_not_shrink_it(client: TestClient) -> None:
    r = client.get("/api/session")
    cookie = r.headers.get("set-cookie", "")
    assert "ef_sid=" in cookie
    assert "Max-Age=2592000" in cookie  # 30 days, not the key TTL
    assert "HttpOnly" in cookie
    signed_value = cookie.split("ef_sid=", 1)[1].split(";", 1)[0]
    assert "." in signed_value  # sid.signature

    ttl = client.put("/api/session/ttl", json={"ttlMinutes": 15})
    assert ttl.status_code == 200
    assert "Max-Age=2592000" in ttl.headers.get("set-cookie", "")
    assert "Max-Age=900" not in ttl.headers.get("set-cookie", "")

    cred = client.post("/api/providers/openai/credential", json={"apiKey": "sk-test-secret-123456", "ttlMinutes": 15})
    assert cred.status_code == 200
    assert "Max-Age=2592000" in cred.headers.get("set-cookie", "")

    # Tampered/unsigned cookie gets a brand-new workspace.
    client.cookies.clear()
    fake_sid = str(uuid.uuid4())
    tampered = client.get("/api/session", headers={"Cookie": f"ef_sid={fake_sid}.invalidsignature"})
    new_cookie = tampered.headers.get("set-cookie", "")
    assert "ef_sid=" in new_cookie
    assert fake_sid not in new_cookie


def test_delete_workspace_wipes_data_and_cookie(client: TestClient) -> None:
    created = client.post(
        "/api/templates",
        json={"title": "To Be Deleted", "category": "Coding", "prompt": "hello"},
    )
    assert created.status_code == 201
    client.post("/api/providers/openai/credential", json={"apiKey": "sk-test-secret-123456"})

    deleted = client.delete("/api/workspace")
    assert deleted.status_code == 200
    assert deleted.json()["deleted"] is True
    assert "Max-Age=0" in deleted.headers.get("set-cookie", "")

    # Next request starts a fresh anonymous workspace: custom template and
    # keys are gone, built-in templates are back.
    templates = client.get("/api/templates").json()["templates"]
    assert all(t["title"] != "To Be Deleted" for t in templates)
    assert len(templates) >= 6
    assert client.get("/api/session").json()["session"]["activeKeyCount"] == 0


def test_request_body_size_limit(client: TestClient) -> None:
    huge = client.post(
        "/api/templates",
        json={"title": "x", "category": "Coding", "prompt": "y" * (2 * 1024 * 1024)},
    )
    assert huge.status_code == 413


def test_import_validation_filters_invalid_records(client: TestClient) -> None:
    backup = {
        "schema": "evalforge-backup-v1",
        "mode": "merge",
        "runs": [
            {"id": str(uuid.uuid4()), "type": "live", "prompt": "ok", "responses": []},
            {"id": str(uuid.uuid4()), "type": "not-a-type", "prompt": "bad type", "responses": []},
            {"id": str(uuid.uuid4()), "type": "live", "prompt": "x" * 20_000, "responses": []},
            {"id": str(uuid.uuid4()), "type": "live", "prompt": "too many", "responses": [{}] * 65},
            {"id": str(uuid.uuid4()), "type": "live", "prompt": "huge", "responses": [{"text": "z" * 300_000}]},
        ],
        "templates": [
            {"id": str(uuid.uuid4()), "title": "Good Template", "category": "Coding", "prompt": "hi"},
            {"id": str(uuid.uuid4()), "title": "Bad Template", "category": "Coding", "prompt": "y" * 9_000},
        ],
        "promptVersions": [
            {"id": str(uuid.uuid4()), "name": "V", "label": "V1", "systemInstruction": "be brief"},
            {"id": str(uuid.uuid4()), "name": "Bad", "label": "V2", "systemInstruction": "s" * 7_000},
        ],
    }
    imp = client.post("/api/session/import", json=backup)
    assert imp.status_code == 200
    assert imp.json()["imported"]["runs"] == 1
    assert imp.json()["imported"]["promptVersions"] == 1
    titles = [t["title"] for t in client.get("/api/templates").json()["templates"]]
    assert "Good Template" in titles
    assert "Bad Template" not in titles


def test_unknown_model_pricing_is_null() -> None:
    from backend.pricing import estimate_cost_usd, find_model_pricing

    assert find_model_pricing("openai", "totally-unknown-model-xyz") == (None, None)
    assert estimate_cost_usd("openai", "totally-unknown-model-xyz", 1000, 500) is None
    assert estimate_cost_usd("groq", "some-new-model", 1000, 500) is None


def test_provider_test_probes_at_most_three_models(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    import asyncio

    import backend.providers as providers_mod

    providers_mod.invalidate_model_cache()
    candidates = [
        {"id": f"model-{i}", "providerId": "groq", "displayName": f"Model {i}", "isDefault": i == 0}
        for i in range(5)
    ]
    calls: list[str] = []

    async def _fake_list(provider_id: str, discover: bool = False) -> list[dict[str, Any]]:
        return candidates

    async def _fake_generate(**kwargs: Any) -> dict[str, Any]:
        calls.append(kwargs["model_id"])
        raise RuntimeError("model unavailable")

    monkeypatch.setattr(providers_mod, "get_provider_credential", lambda pid: ("gsk_test_key", "session", "gsk_…_key"))
    monkeypatch.setattr(providers_mod, "list_models_for_provider", _fake_list)
    monkeypatch.setattr(providers_mod, "generate_with_provider", _fake_generate)

    result = asyncio.run(providers_mod.test_provider_connection("groq"))
    assert result["ok"] is False
    assert result["probedCount"] == 3
    assert result["modelCount"] == 5
    assert calls == ["model-0", "model-1", "model-2"]


def test_security_headers_present(client: TestClient) -> None:
    r = client.get("/api/health")
    assert r.status_code == 200
    assert "frame-ancestors 'none'" in r.headers.get("content-security-policy", "")
    assert "fonts.googleapis.com" in r.headers.get("content-security-policy", "")
    assert r.headers.get("x-frame-options") == "DENY"
    assert r.headers.get("x-content-type-options") == "nosniff"


def test_prompt_version_cap(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    import backend.main as main_mod

    monkeypatch.setattr(main_mod, "MAX_PROMPT_VERSIONS_PER_SESSION", 1)
    first = client.post(
        "/api/prompt-versions",
        json={"name": "One", "label": "V1", "systemInstruction": "Be brief."},
    )
    assert first.status_code == 201
    second = client.post(
        "/api/prompt-versions",
        json={"name": "Two", "label": "V2", "systemInstruction": "Be thorough."},
    )
    assert second.status_code == 400


def test_forwarded_headers_ignored_unless_trusted(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    headers = {
        "Origin": "https://evil.example.com",
        "Host": "127.0.0.1:8000",
        "X-Forwarded-Host": "evil.example.com",
    }
    monkeypatch.delenv("TRUST_PROXY_HEADERS", raising=False)
    blocked = client.put("/api/settings", json={"maxConcurrency": 2}, headers=headers)
    assert blocked.status_code == 403

    monkeypatch.setenv("TRUST_PROXY_HEADERS", "true")
    allowed = client.put("/api/settings", json={"maxConcurrency": 2}, headers=headers)
    assert allowed.status_code == 200


def test_document_truncation_is_reported(client: TestClient) -> None:
    # ~200k chars -> far more than the 60-chunk indexing cap
    paragraph = "EvalForge indexes document chunks for grounded evaluation. " * 20
    content = ("\n\n".join([paragraph] * 160)).encode()
    up = client.post(
        "/api/documents/upload",
        files={"file": ("long.txt", content, "text/plain")},
    )
    assert up.status_code == 201
    doc = up.json()["document"]
    assert doc["truncated"] is True
    assert doc["indexedChunkCount"] == 60
    assert doc["chunkCount"] == 60
    assert doc["totalChunkCount"] > 60

    # The warning data survives persistence and is listed without chunks
    listed = client.get("/api/documents").json()["documents"]
    assert len(listed) == 1
    assert listed[0]["truncated"] is True
    assert listed[0]["totalChunkCount"] == doc["totalChunkCount"]
    assert "chunks" not in listed[0]

    # A short document is not truncated
    small = client.post(
        "/api/documents/upload",
        files={"file": ("small.txt", b"Short document about TLS.", "text/plain")},
    )
    assert small.status_code == 201
    assert small.json()["document"]["truncated"] is False
    assert small.json()["document"]["totalChunkCount"] == small.json()["document"]["chunkCount"]


def test_history_pagination(client: TestClient) -> None:
    runs = [
        {
            "id": str(uuid.uuid4()),
            "type": "batch" if i % 2 else "live",
            "prompt": f"Prompt number {i}",
            "taskCategory": "General Q&A",
            "createdAt": f"2026-12-25T00:{i:02d}:00Z",
            "config": {},
            "evidence": [],
            "responses": [],
        }
        for i in range(7)
    ]
    imp = client.post(
        "/api/session/import",
        json={"schema": "evalforge-backup-v1", "mode": "replace", "runs": runs},
    )
    assert imp.status_code == 200
    assert imp.json()["imported"]["runs"] == 7

    page1 = client.get("/api/history", params={"limit": 3, "offset": 0}).json()
    assert len(page1["runs"]) == 3
    assert page1["total"] == 7
    assert page1["limit"] == 3
    assert page1["offset"] == 0
    assert page1["hasMore"] is True

    page3 = client.get("/api/history", params={"limit": 3, "offset": 6}).json()
    assert len(page3["runs"]) == 1
    assert page3["hasMore"] is False

    # Pages do not overlap and cover everything, newest first
    seen = [r["id"] for r in page1["runs"]]
    page2 = client.get("/api/history", params={"limit": 3, "offset": 3}).json()
    seen += [r["id"] for r in page2["runs"]] + [r["id"] for r in page3["runs"]]
    assert len(set(seen)) == 7
    assert page1["runs"][0]["prompt"] == "Prompt number 6"

    # Type filter composes with pagination
    batch_page = client.get("/api/history", params={"type": "batch", "limit": 2}).json()
    assert batch_page["total"] == 3
    assert len(batch_page["runs"]) == 2
    assert batch_page["hasMore"] is True

    # No limit keeps the backwards-compatible all-runs behaviour
    all_runs = client.get("/api/history").json()
    assert len(all_runs["runs"]) == 7
    assert all_runs["total"] == 7
    assert all_runs["hasMore"] is False
