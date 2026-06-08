"""Add hints_json column to tasks.

Revision ID: 015
Revises: 014
Create Date: 2026-06-06
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "015"
down_revision: Union[str, None] = "014"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _column_exists(table: str, column: str) -> bool:
    bind = op.get_bind()
    columns = sa.inspect(bind).get_columns(table)
    return any(c["name"] == column for c in columns)


def upgrade() -> None:
    if not _column_exists("tasks", "hints_json"):
        op.add_column("tasks", sa.Column("hints_json", sa.Text(), nullable=True))


def downgrade() -> None:
    if _column_exists("tasks", "hints_json"):
        op.drop_column("tasks", "hints_json")
