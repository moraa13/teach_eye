"""Per-student graded attempts — the statistics backbone.

Revision ID: 013
Revises: 012
Create Date: 2026-06-03

Creates ``task_attempts``: one row per graded answer a student gives to a bank task during a live
lesson. oge_task_number and topic_slug are denormalized so the student cabinet and teacher dashboard
aggregate from a single table. Guarded so it is safe to re-run.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "013"
down_revision: Union[str, None] = "012"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _table_exists(table: str) -> bool:
    bind = op.get_bind()
    return table in sa.inspect(bind).get_table_names()


def upgrade() -> None:
    if not _table_exists("task_attempts"):
        op.create_table(
            "task_attempts",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("student_id", sa.Integer(), sa.ForeignKey("students.id"), nullable=False),
            sa.Column("task_id", sa.Integer(), sa.ForeignKey("tasks.id"), nullable=True),
            sa.Column("lesson_run_id", sa.Integer(), sa.ForeignKey("lesson_runs.id"), nullable=True),
            sa.Column("scene_id", sa.Integer(), nullable=True),
            sa.Column("oge_task_number", sa.Integer(), nullable=True),
            sa.Column("topic_slug", sa.String(), nullable=True),
            sa.Column("answer_text", sa.Text(), nullable=True),
            sa.Column("is_correct", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("stars_tenths", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("created_at", sa.DateTime(), nullable=True),
        )
        op.create_index("ix_task_attempts_student", "task_attempts", ["student_id"])
        op.create_index("ix_task_attempts_student_created", "task_attempts", ["student_id", "created_at"])
        op.create_index("ix_task_attempts_task", "task_attempts", ["task_id"])
        op.create_index("ix_task_attempts_oge_task_number", "task_attempts", ["oge_task_number"])
        op.create_index("ix_task_attempts_topic_slug", "task_attempts", ["topic_slug"])
        op.create_index("ix_task_attempts_created_at", "task_attempts", ["created_at"])


def downgrade() -> None:
    if _table_exists("task_attempts"):
        op.drop_table("task_attempts")
