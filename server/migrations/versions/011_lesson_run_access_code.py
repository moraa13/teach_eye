"""Add access_code to lesson_runs.

Revision ID: 011
Revises: 010
Create Date: 2026-06-03

Adds a short human-readable access_code column to lesson_runs so students
can join by typing a word-like code instead of a raw numeric run ID.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "011"
down_revision: Union[str, None] = "010"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _column_exists(table: str, column: str) -> bool:
    bind = op.get_bind()
    cols = [c["name"] for c in sa.inspect(bind).get_columns(table)]
    return column in cols


def upgrade() -> None:
    if not _column_exists("lesson_runs", "access_code"):
        op.add_column(
            "lesson_runs",
            sa.Column("access_code", sa.String(), nullable=True),
        )
        op.create_index("ix_lesson_runs_access_code", "lesson_runs", ["access_code"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_lesson_runs_access_code", table_name="lesson_runs")
    op.drop_column("lesson_runs", "access_code")
