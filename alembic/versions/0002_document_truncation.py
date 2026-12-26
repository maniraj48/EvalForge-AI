"""Document chunk truncation metadata.

Revision ID: 0002_document_truncation
Revises: 0001_initial_schema
Create Date: 2026-12-26
"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa

revision = "0002_document_truncation"
down_revision = "0001_initial_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Nullable so existing documents (indexed before truncation was tracked)
    # keep working; the app falls back to chunk_count for them.
    op.add_column("documents", sa.Column("total_chunk_count", sa.Integer(), nullable=True))
    op.add_column("documents", sa.Column("truncated", sa.Boolean(), nullable=True))


def downgrade() -> None:
    op.drop_column("documents", "truncated")
    op.drop_column("documents", "total_chunk_count")
