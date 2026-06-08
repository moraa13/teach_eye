"""Add attempt scoring columns to task_attempts; add lesson_score_configs table.

Revision ID: 021
Revises: 020
Create Date: 2026-06-07

attempt_number — ordinal of this attempt for (student, task), set at grade time.
score_earned   — points credited after attempt penalty (halved per retry, ceil to 2 dp).
star_available — server decided a flying star was offered on this attempt.
star_claimed   — student clicked the star and the +0.05 bonus was applied.

lesson_score_configs — teacher-defined grade intervals (min_score → grade label) per
lesson run or as a reusable preset.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "021"
down_revision: Union[str, None] = "020"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _table_exists(table: str) -> bool:
    bind = op.get_bind()
    return sa.inspect(bind).has_table(table)


def _column_exists(table: str, column: str) -> bool:
    bind = op.get_bind()
    columns = sa.inspect(bind).get_columns(table)
    return any(c["name"] == column for c in columns)


def upgrade() -> None:
    # ── task_attempts: new scoring columns ──────────────────────────────────
    if not _column_exists("task_attempts", "attempt_number"):
        op.add_column(
            "task_attempts",
            sa.Column("attempt_number", sa.Integer(), nullable=False, server_default="1"),
        )
    if not _column_exists("task_attempts", "score_earned"):
        op.add_column(
            "task_attempts",
            sa.Column("score_earned", sa.Float(), nullable=False, server_default="0.0"),
        )
    if not _column_exists("task_attempts", "star_available"):
        op.add_column(
            "task_attempts",
            sa.Column("star_available", sa.Boolean(), nullable=False, server_default=sa.false()),
        )
    if not _column_exists("task_attempts", "star_claimed"):
        op.add_column(
            "task_attempts",
            sa.Column("star_claimed", sa.Boolean(), nullable=False, server_default=sa.false()),
        )

    # ── lesson_score_configs ────────────────────────────────────────────────
    if not _table_exists("lesson_score_configs"):
        op.create_table(
            "lesson_score_configs",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("teacher_id", sa.Integer(), sa.ForeignKey("teachers.id"), nullable=True),
            sa.Column("lesson_run_id", sa.Integer(), sa.ForeignKey("lesson_runs.id"), nullable=True),
            sa.Column("name", sa.String(), nullable=True),
            sa.Column("base_points_per_task", sa.Float(), nullable=False, server_default="1.0"),
            sa.Column("intervals_json", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=True),
        )
        op.create_index("ix_lsc_teacher", "lesson_score_configs", ["teacher_id"])
        op.create_index("ix_lsc_lesson_run", "lesson_score_configs", ["lesson_run_id"])


def downgrade() -> None:
    if _table_exists("lesson_score_configs"):
        op.drop_table("lesson_score_configs")

    for col in ("star_claimed", "star_available", "score_earned", "attempt_number"):
        if _column_exists("task_attempts", col):
            op.drop_column("task_attempts", col)
