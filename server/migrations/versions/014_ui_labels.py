# [VIBE-CONTEXT]
# Role: Adds `ui_labels` — DB-backed catalogue of UI strings (labels) generated once by
#        server/generate_labels.py and consumed by the web client via GET /labels.
# State: Session 22 — MVP scope: lesson.entry.* + task.correct.N / task.incorrect.N (N=1..10).
# Why: Stop hard-coding microcopy in TSX. One generation pass produces high-quality phrasing,
#      DB stores it, frontend ships a single t() call per usage site.
"""Add ui_labels table.

Revision ID: 014
Revises: 013
Create Date: 2026-06-05
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "014"
down_revision: Union[str, None] = "013"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _table_exists(table: str) -> bool:
    bind = op.get_bind()
    return table in sa.inspect(bind).get_table_names()


def upgrade() -> None:
    if not _table_exists("ui_labels"):
        op.create_table(
            "ui_labels",
            sa.Column("id", sa.Integer(), primary_key=True, index=True),
            sa.Column("label_key", sa.String(), nullable=False, index=True),
            sa.Column("variant_idx", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("text", sa.Text(), nullable=False),
            sa.Column("status", sa.String(), nullable=False, server_default="active"),
            sa.Column("model", sa.String(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=True),
            sa.UniqueConstraint("label_key", "variant_idx", "status", name="uq_ui_labels_key_variant_status"),
        )
        op.create_index("ix_ui_labels_key_status", "ui_labels", ["label_key", "status"])


def downgrade() -> None:
    if _table_exists("ui_labels"):
        op.drop_index("ix_ui_labels_key_status", table_name="ui_labels")
        op.drop_table("ui_labels")
