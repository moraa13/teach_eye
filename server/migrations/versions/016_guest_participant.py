"""Add is_guest and claimed_by_student_id to lesson_participant_states.

Revision ID: 016
Revises: 015
Create Date: 2026-06-06
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "016"
down_revision: Union[str, None] = "015"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _column_exists(table: str, column: str) -> bool:
    bind = op.get_bind()
    columns = sa.inspect(bind).get_columns(table)
    return any(c["name"] == column for c in columns)


def upgrade() -> None:
    if not _column_exists("lesson_participant_states", "is_guest"):
        op.add_column("lesson_participant_states", sa.Column("is_guest", sa.Boolean(), nullable=False, server_default=sa.text("0")))
    if not _column_exists("lesson_participant_states", "claimed_by_student_id"):
        op.add_column("lesson_participant_states", sa.Column("claimed_by_student_id", sa.Integer(), nullable=True))


def downgrade() -> None:
    if _column_exists("lesson_participant_states", "claimed_by_student_id"):
        op.drop_column("lesson_participant_states", "claimed_by_student_id")
    if _column_exists("lesson_participant_states", "is_guest"):
        op.drop_column("lesson_participant_states", "is_guest")
