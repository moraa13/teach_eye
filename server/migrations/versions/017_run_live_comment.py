"""Add live_comment to lesson_runs.

Revision ID: 017
Revises: 016
Create Date: 2026-06-06
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "017"
down_revision: Union[str, None] = "016"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _column_exists(table: str, column: str) -> bool:
    bind = op.get_bind()
    columns = sa.inspect(bind).get_columns(table)
    return any(c["name"] == column for c in columns)


def upgrade() -> None:
    if not _column_exists("lesson_runs", "live_comment"):
        op.add_column("lesson_runs", sa.Column("live_comment", sa.Text(), nullable=True))


def downgrade() -> None:
    if _column_exists("lesson_runs", "live_comment"):
        op.drop_column("lesson_runs", "live_comment")
