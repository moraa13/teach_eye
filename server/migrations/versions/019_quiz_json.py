"""Add quiz_json to lesson_runs for quiz relay feature.

Revision ID: 019
Revises: 018
Create Date: 2026-06-07
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "019"
down_revision: Union[str, None] = "018"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _column_exists(table: str, column: str) -> bool:
    bind = op.get_bind()
    columns = sa.inspect(bind).get_columns(table)
    return any(c["name"] == column for c in columns)


def upgrade() -> None:
    if not _column_exists("lesson_runs", "quiz_json"):
        op.add_column("lesson_runs", sa.Column("quiz_json", sa.Text(), nullable=True))


def downgrade() -> None:
    if _column_exists("lesson_runs", "quiz_json"):
        op.drop_column("lesson_runs", "quiz_json")
