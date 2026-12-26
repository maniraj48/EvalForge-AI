"""SQLAlchemy ORM models for EvalForge AI persistence."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from sqlalchemy import Boolean, DateTime, ForeignKey, Index, Integer, JSON, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from .database import Base


def _utc_dt() -> datetime:
    return datetime.now(timezone.utc)


class SessionWorkspace(Base):
    """Per-browser-session workspace holding settings, provider prefs, and child records."""

    __tablename__ = "sessions"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    settings_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    provider_prefs_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=_utc_dt)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utc_dt, onupdate=_utc_dt, index=True
    )

    runs: Mapped[list[EvaluationRunRecord]] = relationship(
        back_populates="session", cascade="all, delete-orphan", passive_deletes=True
    )
    documents: Mapped[list[DocumentRecord]] = relationship(
        back_populates="session", cascade="all, delete-orphan", passive_deletes=True
    )
    prompt_versions: Mapped[list[PromptVersionRecord]] = relationship(
        back_populates="session", cascade="all, delete-orphan", passive_deletes=True
    )
    experiments: Mapped[list[ExperimentRecord]] = relationship(
        back_populates="session", cascade="all, delete-orphan", passive_deletes=True
    )
    templates: Mapped[list[PromptTemplateRecord]] = relationship(
        back_populates="session", cascade="all, delete-orphan", passive_deletes=True
    )


class EvaluationRunRecord(Base):
    """Persisted multi-model evaluation run (live, batch, document RAG, or experiment)."""

    __tablename__ = "evaluation_runs"
    __table_args__ = (
        Index("ix_eval_runs_session_created", "session_id", "created_at"),
    )

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    session_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("sessions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    type: Mapped[str] = mapped_column(String(32), nullable=False, index=True)
    prompt: Mapped[str] = mapped_column(Text, nullable=False)
    task_category: Mapped[str] = mapped_column(String(80), nullable=False, default="General Q&A")
    created_at: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    config_json: Mapped[dict[str, Any]] = mapped_column(JSON, nullable=False, default=dict)
    evidence_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    responses_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    document_id: Mapped[str | None] = mapped_column(String(64), nullable=True)
    document_name: Mapped[str | None] = mapped_column(String(255), nullable=True)
    overall_winner_model_id: Mapped[str | None] = mapped_column(String(200), nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    session: Mapped[SessionWorkspace] = relationship(back_populates="runs")


class DocumentRecord(Base):
    """Uploaded document metadata and extracted RAG chunks."""

    __tablename__ = "documents"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    session_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("sessions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(255), nullable=False)
    mime_type: Mapped[str] = mapped_column(String(120), nullable=False)
    size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    uploaded_at: Mapped[str] = mapped_column(String(64), nullable=False)
    char_count: Mapped[int] = mapped_column(Integer, nullable=False)
    chunk_count: Mapped[int] = mapped_column(Integer, nullable=False)
    # Chunks the full document would produce vs. the indexed cap (MAX_CHUNKS).
    total_chunk_count: Mapped[int | None] = mapped_column(Integer, nullable=True)
    truncated: Mapped[bool | None] = mapped_column(Boolean, nullable=True)
    embedding_model: Mapped[str | None] = mapped_column(String(120), nullable=True)
    embedding_mode: Mapped[str] = mapped_column(String(64), nullable=False, default="lexical-fallback")
    preview: Mapped[str] = mapped_column(Text, nullable=False, default="")
    chunks_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)

    session: Mapped[SessionWorkspace] = relationship(back_populates="documents")


class PromptVersionRecord(Base):
    """Saved system-instruction prompt version for A/B experiments."""

    __tablename__ = "prompt_versions"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    session_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("sessions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    name: Mapped[str] = mapped_column(String(160), nullable=False)
    label: Mapped[str] = mapped_column(String(64), nullable=False)
    system_instruction: Mapped[str] = mapped_column(Text, nullable=False)
    template_notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)

    session: Mapped[SessionWorkspace] = relationship(back_populates="prompt_versions")


class ExperimentRecord(Base):
    """Multi-model prompt experiment metadata linked to its EvaluationRunRecord."""

    __tablename__ = "experiments"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    session_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("sessions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    query: Mapped[str] = mapped_column(Text, nullable=False)
    model_key: Mapped[str] = mapped_column(String(200), nullable=False)
    provider_id: Mapped[str] = mapped_column(String(32), nullable=False)
    model_id: Mapped[str] = mapped_column(String(160), nullable=False)
    models_json: Mapped[list[dict[str, Any]]] = mapped_column(JSON, nullable=False, default=list)
    run_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("evaluation_runs.id", ondelete="CASCADE"), nullable=False, index=True
    )
    version_ids_json: Mapped[list[str]] = mapped_column(JSON, nullable=False, default=list)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)

    session: Mapped[SessionWorkspace] = relationship(back_populates="experiments")


class PromptTemplateRecord(Base):
    """Built-in or custom prompt template scoped to a session."""

    __tablename__ = "prompt_templates"
    __table_args__ = (
        UniqueConstraint("session_id", "id", name="uq_template_session_id"),
    )

    pk: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    session_id: Mapped[str] = mapped_column(
        String(64), ForeignKey("sessions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    category: Mapped[str] = mapped_column(String(80), nullable=False)
    prompt: Mapped[str] = mapped_column(Text, nullable=False)
    system_instruction: Mapped[str | None] = mapped_column(Text, nullable=True)
    reference_answer: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_built_in: Mapped[bool] = mapped_column(nullable=False, default=False)
    created_at: Mapped[str] = mapped_column(String(64), nullable=False)
    updated_at: Mapped[str] = mapped_column(String(64), nullable=False)

    session: Mapped[SessionWorkspace] = relationship(back_populates="templates")
