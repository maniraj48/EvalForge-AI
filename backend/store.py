"""SQLAlchemy-backed per-session persistence store with template library and retention pruning."""

from __future__ import annotations

import copy
import os
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Callable

from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session, defer

from .database import db_session, init_db
from .env import get_current_session_id
from .models import (
    DocumentRecord,
    EvaluationRunRecord,
    ExperimentRecord,
    PromptTemplateRecord,
    PromptVersionRecord,
    SessionWorkspace,
)

FALLBACK_KEY = "default"
SAFE_SID_RE = re.compile(r"^[a-f0-9-]{36}$", re.I)
MAX_DOCUMENTS_PER_SESSION = 20
MAX_TEMPLATES_PER_SESSION = 100
MAX_PROMPT_VERSIONS_PER_SESSION = 100
DEFAULT_RETENTION_DAYS = 30


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def _get_retention_seconds() -> int:
    raw = os.environ.get("SESSION_RETENTION_DAYS", "")
    try:
        days = int(raw) if raw else DEFAULT_RETENTION_DAYS
    except ValueError:
        days = DEFAULT_RETENTION_DAYS
    days = max(1, min(365, days))
    return days * 24 * 60 * 60


def get_retention_seconds() -> int:
    return _get_retention_seconds()


def _resolve_session_key() -> str:
    sid = get_current_session_id()
    if sid and SAFE_SID_RE.match(sid):
        return sid.lower()
    return FALLBACK_KEY


def create_default_settings() -> dict[str, Any]:
    return {
        "maxConcurrency": 4,
        "requestTimeoutMs": 45_000,
        "defaultTaskCategory": "General Q&A",
        "rubricWeights": {
            "relevance": 0.25,
            "factualCorrectness": 0.25,
            "faithfulness": 0.2,
            "completeness": 0.15,
            "hallucinationSafety": 0.15,
        },
        "humanReviewEnabled": True,
        "langfuseConfigured": False,
    }


def create_default_provider_prefs() -> dict[str, Any]:
    return {
        "gemini": {"enabled": True},
        "openai": {"enabled": True},
        "anthropic": {"enabled": True},
        "groq": {"enabled": True},
    }


def create_default_templates() -> list[dict[str, Any]]:
    now = "2026-01-01T00:00:00.000Z"
    return [
        {
            "id": "builtin-bug-hunt",
            "title": "Bug Hunt & Fix",
            "category": "Coding",
            "prompt": (
                "Review the following function for edge-case bugs, explain each issue clearly, "
                "and provide a corrected version with time complexity analysis.\n\n"
                "```js\nfunction mergeRanges(ranges) {\n"
                "  ranges.sort((a, b) => a[0] - b[0]);\n"
                "  const out = [ranges[0]];\n"
                "  for (let i = 1; i < ranges.length; i++) {\n"
                "    const prev = out[out.length - 1];\n"
                "    if (ranges[i][0] < prev[1]) prev[1] = Math.max(prev[1], ranges[i][1]);\n"
                "    else out.push(ranges[i]);\n"
                "  }\n"
                "  return out;\n}\n```"
            ),
            "systemInstruction": (
                "Act as a senior engineer doing a concise, thorough code review. "
                "Highlight concrete edge cases first, then show the fixed code."
            ),
            "referenceAnswer": (
                "Handles empty input array, adjacent touching ranges (<= instead of <), "
                "avoids mutating caller input array, and runs in O(n log n) time."
            ),
            "isBuiltIn": True,
            "createdAt": now,
            "updatedAt": now,
        },
        {
            "id": "builtin-tradeoffs",
            "title": "Architecture Trade-offs",
            "category": "Reasoning",
            "prompt": (
                "Compare PostgreSQL, Redis, and SQLite for a new SaaS analytics app with 50,000 monthly active users. "
                "Cover consistency, scaling, operational cost, and when to choose each in a concise comparison table."
            ),
            "systemInstruction": (
                "Be objective, structured, and practical. Include a Markdown table summarizing "
                "the key trade-offs followed by a clear recommendation."
            ),
            "referenceAnswer": (
                "PostgreSQL for durable relational analytics and ACID transactions, Redis for ephemeral caching/"
                "rate limiting/queues, SQLite for embedded or single-node lightweight workloads."
            ),
            "isBuiltIn": True,
            "createdAt": now,
            "updatedAt": now,
        },
        {
            "id": "builtin-exec-brief",
            "title": "Executive Brief Summary",
            "category": "Summarization",
            "prompt": (
                "Summarize the key risks, decisions, and next-step owners from a product launch status update "
                "into exactly 3 bullet points under 120 words total. Avoid filler language."
            ),
            "systemInstruction": (
                "Write for a busy engineering VP. Stay concise, preserve concrete numbers and deadlines, "
                "and strictly respect length constraints."
            ),
            "isBuiltIn": True,
            "createdAt": now,
            "updatedAt": now,
        },
        {
            "id": "builtin-concise-explainer",
            "title": "Concise Concept Explainer",
            "category": "General Q&A",
            "prompt": (
                "Explain how HTTPS (TLS handshake) protects data in transit to a junior developer "
                "in 4 short bullet points, using one plain-English analogy."
            ),
            "systemInstruction": (
                "Use accurate technical terms while keeping explanations accessible and free of unnecessary jargon."
            ),
            "referenceAnswer": (
                "Covers asymmetric key exchange/certificates for identity verification, session key negotiation, "
                "symmetric encryption of traffic, and integrity checks."
            ),
            "isBuiltIn": True,
            "createdAt": now,
            "updatedAt": now,
        },
        {
            "id": "builtin-rag-fact-check",
            "title": "Strict Document Fact Check",
            "category": "Document RAG",
            "prompt": (
                "Using only the provided document excerpts, list the top 3 concrete claims with their supporting "
                "passage IDs. Explicitly note anything that cannot be confirmed from the text."
            ),
            "systemInstruction": (
                "Stay strictly grounded in the retrieved passages. Do not infer, extrapolate, or add outside facts."
            ),
            "isBuiltIn": True,
            "createdAt": now,
            "updatedAt": now,
        },
        {
            "id": "builtin-math-proof",
            "title": "Step-by-Step Quantitative Check",
            "category": "Math & Science",
            "prompt": (
                "A server handles 1,200 requests/sec with an average response size of 18 KB and 35% compression savings. "
                "Calculate the approximate outbound bandwidth in Mbps and show every unit conversion step clearly."
            ),
            "systemInstruction": (
                "Show each arithmetic and unit conversion step explicitly, double-check bytes vs bits, "
                "and box the final answer."
            ),
            "referenceAnswer": (
                "1200 * 18 KB * 0.65 = 14,040 KB/s ≈ 112.3 Mbps (decimal) or ~115.0 Mbps (binary KiB)."
            ),
            "isBuiltIn": True,
            "createdAt": now,
            "updatedAt": now,
        },
    ]


def _normalize_settings(raw: dict[str, Any] | None) -> dict[str, Any]:
    defaults = create_default_settings()
    raw_s = raw if isinstance(raw, dict) else {}
    raw_w = raw_s.get("rubricWeights") if isinstance(raw_s.get("rubricWeights"), dict) else {}
    return {
        **defaults,
        **raw_s,
        "rubricWeights": {**defaults["rubricWeights"], **raw_w},
        "langfuseConfigured": False,
    }


def _ensure_workspace(db: Session, key: str) -> SessionWorkspace:
    ws = db.get(SessionWorkspace, key)
    if ws is None:
        ws = SessionWorkspace(
            id=key,
            settings_json=create_default_settings(),
            provider_prefs_json=create_default_provider_prefs(),
        )
        db.add(ws)
        db.flush()
        for tpl in create_default_templates():
            db.add(_template_dict_to_orm(key, tpl))
        db.flush()
    return ws


def _run_orm_to_dict(r: EvaluationRunRecord) -> dict[str, Any]:
    d: dict[str, Any] = {
        "id": r.id,
        "type": r.type,
        "prompt": r.prompt,
        "taskCategory": r.task_category,
        "createdAt": r.created_at,
        "config": r.config_json,
        "evidence": r.evidence_json,
        "responses": r.responses_json,
        "overallWinnerModelId": r.overall_winner_model_id,
    }
    if r.document_id is not None:
        d["documentId"] = r.document_id
    if r.document_name is not None:
        d["documentName"] = r.document_name
    if r.notes is not None:
        d["notes"] = r.notes
    return d


def _doc_meta_to_dict(d: DocumentRecord) -> dict[str, Any]:
    total = d.total_chunk_count if d.total_chunk_count is not None else d.chunk_count
    return {
        "id": d.id,
        "name": d.name,
        "mimeType": d.mime_type,
        "sizeBytes": d.size_bytes,
        "uploadedAt": d.uploaded_at,
        "charCount": d.char_count,
        "chunkCount": d.chunk_count,
        "indexedChunkCount": d.chunk_count,
        "totalChunkCount": total,
        "truncated": bool(d.truncated) if d.truncated is not None else total > d.chunk_count,
        "embeddingModel": d.embedding_model,
        "embeddingMode": d.embedding_mode,
        "preview": d.preview,
    }


def _doc_orm_to_dict(d: DocumentRecord) -> dict[str, Any]:
    return {**_doc_meta_to_dict(d), "chunks": d.chunks_json}


def _pv_orm_to_dict(pv: PromptVersionRecord) -> dict[str, Any]:
    return {
        "id": pv.id,
        "name": pv.name,
        "label": pv.label,
        "systemInstruction": pv.system_instruction,
        "templateNotes": pv.template_notes,
        "createdAt": pv.created_at,
    }


def _exp_orm_to_dict(e: ExperimentRecord) -> dict[str, Any]:
    return {
        "id": e.id,
        "title": e.title,
        "query": e.query,
        "modelKey": e.model_key,
        "providerId": e.provider_id,
        "modelId": e.model_id,
        "models": e.models_json,
        "createdAt": e.created_at,
        "runId": e.run_id,
        "versionIds": e.version_ids_json,
    }


def _template_orm_to_dict(t: PromptTemplateRecord) -> dict[str, Any]:
    d: dict[str, Any] = {
        "id": t.id,
        "title": t.title,
        "category": t.category,
        "prompt": t.prompt,
        "isBuiltIn": t.is_built_in,
        "createdAt": t.created_at,
        "updatedAt": t.updated_at,
    }
    if t.system_instruction:
        d["systemInstruction"] = t.system_instruction
    if t.reference_answer:
        d["referenceAnswer"] = t.reference_answer
    return d


def _template_dict_to_orm(session_id: str, tpl: dict[str, Any]) -> PromptTemplateRecord:
    return PromptTemplateRecord(
        id=tpl["id"],
        session_id=session_id,
        title=tpl["title"],
        category=tpl.get("category", "General Q&A"),
        prompt=tpl["prompt"],
        system_instruction=tpl.get("systemInstruction"),
        reference_answer=tpl.get("referenceAnswer"),
        is_built_in=bool(tpl.get("isBuiltIn", False)),
        created_at=tpl.get("createdAt") or _utc_now(),
        updated_at=tpl.get("updatedAt") or _utc_now(),
    )


def prune_stale_session_files() -> None:
    """Prune expired session workspaces older than SESSION_RETENTION_DAYS."""
    init_db()
    cutoff = datetime.now(timezone.utc) - timedelta(seconds=_get_retention_seconds())
    with db_session() as db:
        db.execute(
            delete(SessionWorkspace).where(
                SessionWorkspace.id != FALLBACK_KEY,
                SessionWorkspace.updated_at < cutoff,
            )
        )


def load_store() -> dict[str, Any]:
    """Load the full workspace payload for the active session."""
    key = _resolve_session_key()
    with db_session() as db:
        ws = _ensure_workspace(db, key)
        runs = db.scalars(
            select(EvaluationRunRecord)
            .where(EvaluationRunRecord.session_id == key)
            .order_by(EvaluationRunRecord.created_at.desc())
        ).all()
        docs = db.scalars(
            select(DocumentRecord)
            .where(DocumentRecord.session_id == key)
            .order_by(DocumentRecord.uploaded_at.desc())
        ).all()
        pvs = db.scalars(
            select(PromptVersionRecord)
            .where(PromptVersionRecord.session_id == key)
            .order_by(PromptVersionRecord.created_at.desc())
        ).all()
        exps = db.scalars(
            select(ExperimentRecord)
            .where(ExperimentRecord.session_id == key)
            .order_by(ExperimentRecord.created_at.desc())
        ).all()
        tpls = db.scalars(
            select(PromptTemplateRecord)
            .where(PromptTemplateRecord.session_id == key)
            .order_by(PromptTemplateRecord.pk.asc())
        ).all()
        return {
            "version": 1,
            "runs": [_run_orm_to_dict(r) for r in runs],
            "documents": [_doc_orm_to_dict(d) for d in docs],
            "promptVersions": [_pv_orm_to_dict(pv) for pv in pvs],
            "experiments": [_exp_orm_to_dict(e) for e in exps],
            "templates": [_template_orm_to_dict(t) for t in tpls],
            "providerPrefs": copy.deepcopy(ws.provider_prefs_json or create_default_provider_prefs()),
            "settings": _normalize_settings(ws.settings_json),
        }


# ---------------------------------------------------------------------------
# Targeted loaders: endpoints should fetch only what they need instead of
# load_store() (which loads every run and every document chunk/embedding).
# load_store() remains for the JSON backup export, which needs everything.
# ---------------------------------------------------------------------------


def get_settings() -> dict[str, Any]:
    key = _resolve_session_key()
    with db_session() as db:
        ws = _ensure_workspace(db, key)
        return _normalize_settings(ws.settings_json)


def get_provider_prefs() -> dict[str, Any]:
    """Provider prefs only; avoids load_store() on hot provider/overview paths."""
    key = _resolve_session_key()
    with db_session() as db:
        ws = _ensure_workspace(db, key)
        prefs = ws.provider_prefs_json
        return dict(prefs) if isinstance(prefs, dict) else create_default_provider_prefs()


def get_runs() -> list[dict[str, Any]]:
    """All runs for the session (leaderboard/overview aggregation only)."""
    key = _resolve_session_key()
    with db_session() as db:
        _ensure_workspace(db, key)
        runs = db.scalars(
            select(EvaluationRunRecord)
            .where(EvaluationRunRecord.session_id == key)
            .order_by(EvaluationRunRecord.created_at.desc())
        ).all()
        return [_run_orm_to_dict(r) for r in runs]


def get_run(run_id: str) -> dict[str, Any] | None:
    key = _resolve_session_key()
    with db_session() as db:
        _ensure_workspace(db, key)
        rec = db.scalar(
            select(EvaluationRunRecord).where(
                EvaluationRunRecord.session_id == key, EvaluationRunRecord.id == run_id
            )
        )
        return _run_orm_to_dict(rec) if rec is not None else None


def list_runs_page(
    *,
    search: str = "",
    type_filter: str | None = None,
    model_filter: str | None = None,
    limit: int | None = None,
    offset: int = 0,
) -> tuple[list[dict[str, Any]], int]:
    """One page of history runs plus the total matching count.

    Type/search filters run in SQL; the model filter needs response JSON, so
    it is applied in Python over the (already type/search narrowed) runs.
    Only run rows are loaded — never documents/chunks/embeddings.
    """
    key = _resolve_session_key()
    with db_session() as db:
        _ensure_workspace(db, key)
        stmt = select(EvaluationRunRecord).where(EvaluationRunRecord.session_id == key)
        if type_filter:
            stmt = stmt.where(EvaluationRunRecord.type == type_filter)
        if search:
            like = f"%{search}%"
            stmt = stmt.where(
                func.lower(EvaluationRunRecord.prompt).like(like)
                | func.lower(EvaluationRunRecord.task_category).like(like)
            )
        stmt = stmt.order_by(EvaluationRunRecord.created_at.desc())
        if model_filter is None:
            total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
            if limit is not None:
                stmt = stmt.limit(limit).offset(offset)
            elif offset:
                stmt = stmt.offset(offset)
            return [_run_orm_to_dict(r) for r in db.scalars(stmt).all()], int(total)
        matched = [
            r
            for r in (_run_orm_to_dict(rec) for rec in db.scalars(stmt).all())
            if any(
                f"{resp.get('providerId')}:{resp.get('modelId')}" == model_filter
                or resp.get("modelId") == model_filter
                for resp in r.get("responses", [])
            )
        ]
        total = len(matched)
        page = matched[offset : offset + limit] if limit is not None else matched[offset:]
        return page, total


def get_document_metas() -> list[dict[str, Any]]:
    """Document metadata without loading chunk text/embeddings."""
    key = _resolve_session_key()
    with db_session() as db:
        _ensure_workspace(db, key)
        docs = db.scalars(
            select(DocumentRecord)
            .options(defer(DocumentRecord.chunks_json))
            .where(DocumentRecord.session_id == key)
            .order_by(DocumentRecord.uploaded_at.desc())
        ).all()
        return [_doc_meta_to_dict(d) for d in docs]


def get_document(doc_id: str) -> dict[str, Any] | None:
    """One full document (with chunks) for document evaluation."""
    key = _resolve_session_key()
    with db_session() as db:
        _ensure_workspace(db, key)
        rec = db.scalar(
            select(DocumentRecord).where(
                DocumentRecord.session_id == key, DocumentRecord.id == doc_id
            )
        )
        return _doc_orm_to_dict(rec) if rec is not None else None


def count_documents() -> int:
    key = _resolve_session_key()
    with db_session() as db:
        _ensure_workspace(db, key)
        return int(
            db.scalar(
                select(func.count())
                .select_from(DocumentRecord)
                .where(DocumentRecord.session_id == key)
            )
            or 0
        )


def get_prompt_versions() -> list[dict[str, Any]]:
    key = _resolve_session_key()
    with db_session() as db:
        _ensure_workspace(db, key)
        pvs = db.scalars(
            select(PromptVersionRecord)
            .where(PromptVersionRecord.session_id == key)
            .order_by(PromptVersionRecord.created_at.desc())
        ).all()
        return [_pv_orm_to_dict(pv) for pv in pvs]


def count_prompt_versions() -> int:
    key = _resolve_session_key()
    with db_session() as db:
        _ensure_workspace(db, key)
        return int(
            db.scalar(
                select(func.count())
                .select_from(PromptVersionRecord)
                .where(PromptVersionRecord.session_id == key)
            )
            or 0
        )


def get_experiments() -> list[dict[str, Any]]:
    key = _resolve_session_key()
    with db_session() as db:
        _ensure_workspace(db, key)
        exps = db.scalars(
            select(ExperimentRecord)
            .where(ExperimentRecord.session_id == key)
            .order_by(ExperimentRecord.created_at.desc())
        ).all()
        return [_exp_orm_to_dict(e) for e in exps]


def get_experiment_run_map(run_ids: list[str]) -> dict[str, dict[str, Any]]:
    """Only the runs linked from experiments, not the whole history."""
    if not run_ids:
        return {}
    key = _resolve_session_key()
    with db_session() as db:
        _ensure_workspace(db, key)
        runs = db.scalars(
            select(EvaluationRunRecord).where(
                EvaluationRunRecord.session_id == key,
                EvaluationRunRecord.id.in_(run_ids),
            )
        ).all()
        return {r.id: _run_orm_to_dict(r) for r in runs}


def save_store() -> None:
    """No-op retained for backwards compatibility; mutations commit per operation."""
    return None


def add_evaluation_run(run: dict[str, Any]) -> dict[str, Any]:
    key = _resolve_session_key()
    with db_session() as db:
        ws = _ensure_workspace(db, key)
        ws.updated_at = datetime.now(timezone.utc)
        rec = EvaluationRunRecord(
            id=run["id"],
            session_id=key,
            type=run["type"],
            prompt=run["prompt"],
            task_category=run.get("taskCategory", "General Q&A"),
            created_at=run["createdAt"],
            config_json=run.get("config", {}),
            evidence_json=run.get("evidence", []),
            responses_json=run.get("responses", []),
            document_id=run.get("documentId"),
            document_name=run.get("documentName"),
            overall_winner_model_id=run.get("overallWinnerModelId"),
            notes=run.get("notes"),
        )
        db.add(rec)
        db.flush()
        # Keep at most 500 runs per session
        excess_ids = db.scalars(
            select(EvaluationRunRecord.id)
            .where(EvaluationRunRecord.session_id == key)
            .order_by(EvaluationRunRecord.created_at.desc())
            .offset(500)
        ).all()
        if excess_ids:
            db.execute(delete(EvaluationRunRecord).where(EvaluationRunRecord.id.in_(excess_ids)))
    return run


def update_evaluation_run(
    run_id: str, updater: Callable[[dict[str, Any]], None]
) -> dict[str, Any] | None:
    key = _resolve_session_key()
    with db_session() as db:
        rec = db.scalar(
            select(EvaluationRunRecord).where(
                EvaluationRunRecord.session_id == key, EvaluationRunRecord.id == run_id
            )
        )
        if rec is None:
            return None
        target = _run_orm_to_dict(rec)
        updater(target)
        rec.responses_json = target.get("responses", [])
        rec.overall_winner_model_id = target.get("overallWinnerModelId")
        rec.notes = target.get("notes")
        return copy.deepcopy(target)


def delete_evaluation_run(run_id: str) -> bool:
    key = _resolve_session_key()
    with db_session() as db:
        rec = db.scalar(
            select(EvaluationRunRecord).where(
                EvaluationRunRecord.session_id == key, EvaluationRunRecord.id == run_id
            )
        )
        if rec is None:
            return False
        db.execute(
            delete(ExperimentRecord).where(
                ExperimentRecord.session_id == key, ExperimentRecord.run_id == run_id
            )
        )
        db.delete(rec)
        return True


def clear_all_runs() -> None:
    key = _resolve_session_key()
    with db_session() as db:
        db.execute(delete(ExperimentRecord).where(ExperimentRecord.session_id == key))
        db.execute(delete(EvaluationRunRecord).where(EvaluationRunRecord.session_id == key))


def add_document(doc: dict[str, Any]) -> dict[str, Any]:
    key = _resolve_session_key()
    with db_session() as db:
        ws = _ensure_workspace(db, key)
        ws.updated_at = datetime.now(timezone.utc)
        rec = DocumentRecord(
            id=doc["id"],
            session_id=key,
            name=doc["name"],
            mime_type=doc.get("mimeType", "application/octet-stream"),
            size_bytes=doc["sizeBytes"],
            uploaded_at=doc["uploadedAt"],
            char_count=doc["charCount"],
            chunk_count=doc["chunkCount"],
            total_chunk_count=doc.get("totalChunkCount", doc["chunkCount"]),
            truncated=bool(doc.get("truncated", False)),
            embedding_model=doc.get("embeddingModel"),
            embedding_mode=doc.get("embeddingMode", "lexical-fallback"),
            preview=doc.get("preview", ""),
            chunks_json=doc.get("chunks", []),
        )
        db.add(rec)
    return doc


def delete_document(doc_id: str) -> bool:
    key = _resolve_session_key()
    with db_session() as db:
        rec = db.scalar(
            select(DocumentRecord).where(DocumentRecord.session_id == key, DocumentRecord.id == doc_id)
        )
        if rec is None:
            return False
        db.delete(rec)
        return True


def add_prompt_version(pv: dict[str, Any]) -> dict[str, Any]:
    key = _resolve_session_key()
    with db_session() as db:
        ws = _ensure_workspace(db, key)
        ws.updated_at = datetime.now(timezone.utc)
        rec = PromptVersionRecord(
            id=pv["id"],
            session_id=key,
            name=pv["name"],
            label=pv["label"],
            system_instruction=pv["systemInstruction"],
            template_notes=pv.get("templateNotes", ""),
            created_at=pv["createdAt"],
        )
        db.add(rec)
    return pv


def delete_prompt_version(pv_id: str) -> bool:
    key = _resolve_session_key()
    with db_session() as db:
        rec = db.scalar(
            select(PromptVersionRecord).where(
                PromptVersionRecord.session_id == key, PromptVersionRecord.id == pv_id
            )
        )
        if rec is None:
            return False
        db.delete(rec)
        return True


def add_experiment(exp: dict[str, Any]) -> dict[str, Any]:
    key = _resolve_session_key()
    with db_session() as db:
        ws = _ensure_workspace(db, key)
        ws.updated_at = datetime.now(timezone.utc)
        rec = ExperimentRecord(
            id=exp["id"],
            session_id=key,
            title=exp["title"],
            query=exp["query"],
            model_key=exp["modelKey"],
            provider_id=exp["providerId"],
            model_id=exp["modelId"],
            models_json=exp.get("models", []),
            run_id=exp["runId"],
            version_ids_json=exp.get("versionIds", []),
            created_at=exp["createdAt"],
        )
        db.add(rec)
    return exp


def update_provider_pref(provider_id: str, patch: dict[str, Any]) -> dict[str, Any]:
    key = _resolve_session_key()
    with db_session() as db:
        ws = _ensure_workspace(db, key)
        prefs = copy.deepcopy(ws.provider_prefs_json or create_default_provider_prefs())
        current = prefs.get(provider_id, {"enabled": True})
        updated = {**current, **patch}
        prefs[provider_id] = updated
        ws.provider_prefs_json = prefs
        ws.updated_at = datetime.now(timezone.utc)
        return updated


def update_settings(patch: dict[str, Any]) -> dict[str, Any]:
    key = _resolve_session_key()
    with db_session() as db:
        ws = _ensure_workspace(db, key)
        current = _normalize_settings(ws.settings_json)
        merged_weights = {
            **current["rubricWeights"],
            **(patch.get("rubricWeights") or {}),
        }
        updated = {
            **current,
            **patch,
            "rubricWeights": merged_weights,
            "langfuseConfigured": False,
        }
        ws.settings_json = updated
        ws.updated_at = datetime.now(timezone.utc)
        return copy.deepcopy(updated)


def get_templates() -> list[dict[str, Any]]:
    key = _resolve_session_key()
    with db_session() as db:
        _ensure_workspace(db, key)
        tpls = db.scalars(
            select(PromptTemplateRecord)
            .where(PromptTemplateRecord.session_id == key)
            .order_by(PromptTemplateRecord.pk.asc())
        ).all()
        return [_template_orm_to_dict(t) for t in tpls]


def add_template(template: dict[str, Any]) -> dict[str, Any]:
    key = _resolve_session_key()
    with db_session() as db:
        ws = _ensure_workspace(db, key)
        ws.updated_at = datetime.now(timezone.utc)
        db.add(_template_dict_to_orm(key, template))
        return copy.deepcopy(template)


def update_template(template_id: str, patch: dict[str, Any]) -> dict[str, Any] | None:
    key = _resolve_session_key()
    with db_session() as db:
        rec = db.scalar(
            select(PromptTemplateRecord).where(
                PromptTemplateRecord.session_id == key, PromptTemplateRecord.id == template_id
            )
        )
        if rec is None:
            return None
        for field_name, attr_name in (("title", "title"), ("category", "category"), ("prompt", "prompt")):
            if field_name in patch and patch[field_name] is not None:
                setattr(rec, attr_name, patch[field_name])
        if "systemInstruction" in patch:
            val = (patch["systemInstruction"] or "").strip()
            rec.system_instruction = val or None
        if "referenceAnswer" in patch:
            val = (patch["referenceAnswer"] or "").strip()
            rec.reference_answer = val or None
        rec.updated_at = _utc_now()
        return _template_orm_to_dict(rec)


def delete_template(template_id: str) -> bool:
    key = _resolve_session_key()
    with db_session() as db:
        rec = db.scalar(
            select(PromptTemplateRecord).where(
                PromptTemplateRecord.session_id == key, PromptTemplateRecord.id == template_id
            )
        )
        if rec is None:
            return False
        db.delete(rec)
        return True


def reset_default_templates() -> list[dict[str, Any]]:
    key = _resolve_session_key()
    with db_session() as db:
        _ensure_workspace(db, key)
        defaults = create_default_templates()
        default_ids = {d["id"] for d in defaults}
        db.execute(
            delete(PromptTemplateRecord).where(
                PromptTemplateRecord.session_id == key,
                PromptTemplateRecord.id.in_(default_ids),
            )
        )
        for tpl in defaults:
            db.add(_template_dict_to_orm(key, tpl))
        db.flush()
        tpls = db.scalars(
            select(PromptTemplateRecord)
            .where(PromptTemplateRecord.session_id == key)
            .order_by(PromptTemplateRecord.pk.asc())
        ).all()
        return [_template_orm_to_dict(t) for t in tpls]


def apply_session_import(
    *,
    mode: str,
    valid_runs: list[dict[str, Any]],
    valid_pvs: list[dict[str, Any]],
    valid_exps: list[dict[str, Any]],
    valid_tpls: list[dict[str, Any]],
    has_templates_field: bool,
    settings_patch: dict[str, Any] | None,
) -> None:
    """Atomically apply a portable JSON backup import in merge or replace mode."""
    key = _resolve_session_key()
    with db_session() as db:
        ws = _ensure_workspace(db, key)
        ws.updated_at = datetime.now(timezone.utc)

        if mode == "replace":
            db.execute(delete(ExperimentRecord).where(ExperimentRecord.session_id == key))
            db.execute(delete(EvaluationRunRecord).where(EvaluationRunRecord.session_id == key))
            db.execute(delete(PromptVersionRecord).where(PromptVersionRecord.session_id == key))
            if has_templates_field:
                db.execute(delete(PromptTemplateRecord).where(PromptTemplateRecord.session_id == key))

        existing_run_ids = set(
            db.scalars(select(EvaluationRunRecord.id).where(EvaluationRunRecord.session_id == key)).all()
        )
        for r in valid_runs[: max(0, 500 - len(existing_run_ids))]:
            if r["id"] in existing_run_ids:
                continue
            existing_run_ids.add(r["id"])
            db.add(
                EvaluationRunRecord(
                    id=r["id"],
                    session_id=key,
                    type=r.get("type", "live"),
                    prompt=r["prompt"],
                    task_category=r.get("taskCategory", "General Q&A"),
                    created_at=r.get("createdAt") or _utc_now(),
                    config_json=r.get("config", {}),
                    evidence_json=r.get("evidence", []),
                    responses_json=r.get("responses", []),
                    document_id=r.get("documentId"),
                    document_name=r.get("documentName"),
                    overall_winner_model_id=r.get("overallWinnerModelId"),
                    notes=r.get("notes"),
                )
            )
        db.flush()

        existing_pv_ids = set(
            db.scalars(select(PromptVersionRecord.id).where(PromptVersionRecord.session_id == key)).all()
        )
        for pv in valid_pvs[: max(0, MAX_PROMPT_VERSIONS_PER_SESSION - len(existing_pv_ids))]:
            if pv["id"] in existing_pv_ids:
                continue
            existing_pv_ids.add(pv["id"])
            db.add(
                PromptVersionRecord(
                    id=pv["id"],
                    session_id=key,
                    name=pv.get("name", pv["label"]),
                    label=pv["label"],
                    system_instruction=pv["systemInstruction"],
                    template_notes=pv.get("templateNotes", ""),
                    created_at=pv.get("createdAt") or _utc_now(),
                )
            )

        existing_exp_ids = set(
            db.scalars(select(ExperimentRecord.id).where(ExperimentRecord.session_id == key)).all()
        )
        for e in valid_exps[:200]:
            if e["id"] in existing_exp_ids or e["runId"] not in existing_run_ids:
                continue
            existing_exp_ids.add(e["id"])
            db.add(
                ExperimentRecord(
                    id=e["id"],
                    session_id=key,
                    title=e["title"],
                    query=e.get("query", ""),
                    model_key=e.get("modelKey", ""),
                    provider_id=e.get("providerId", "gemini"),
                    model_id=e.get("modelId", ""),
                    models_json=e.get("models", []),
                    run_id=e["runId"],
                    version_ids_json=e.get("versionIds", []),
                    created_at=e.get("createdAt") or _utc_now(),
                )
            )

        if valid_tpls:
            existing_tpl_ids = set(
                db.scalars(select(PromptTemplateRecord.id).where(PromptTemplateRecord.session_id == key)).all()
            )
            for t in valid_tpls[: max(0, MAX_TEMPLATES_PER_SESSION - len(existing_tpl_ids))]:
                if t["id"] in existing_tpl_ids:
                    continue
                existing_tpl_ids.add(t["id"])
                db.add(_template_dict_to_orm(key, t))

        if settings_patch is not None:
            current = _normalize_settings(ws.settings_json)
            merged_weights = {
                **current["rubricWeights"],
                **(settings_patch.get("rubricWeights") or {}),
            }
            ws.settings_json = {
                **current,
                **settings_patch,
                "rubricWeights": merged_weights,
                "langfuseConfigured": False,
            }


def delete_workspace() -> bool:
    """Delete the active anonymous workspace and everything in it."""
    key = _resolve_session_key()
    with db_session() as db:
        ws = db.get(SessionWorkspace, key)
        if ws is None:
            return False
        for model in (
            ExperimentRecord,
            EvaluationRunRecord,
            DocumentRecord,
            PromptVersionRecord,
            PromptTemplateRecord,
        ):
            db.execute(delete(model).where(model.session_id == key))
        db.delete(ws)
        return True
