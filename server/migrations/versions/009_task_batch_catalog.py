"""Task catalog source for batch imports (Решу ОГЭ / КЕГЭ / ФИПИ).

Revision ID: 009
Revises: 008
Create Date: 2026-05-09
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "009"
down_revision: Union[str, None] = "008"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _column_exists(table: str, column: str) -> bool:
    bind = op.get_bind()
    cols = [c["name"] for c in sa.inspect(bind).get_columns(table)]
    return column in cols


def upgrade() -> None:
    if not _column_exists("tasks", "task_source"):
        with op.batch_alter_table("tasks") as batch_op:
            batch_op.add_column(sa.Column("task_source", sa.String(), nullable=True))
    if not _column_exists("tasks", "source_external_id"):
        with op.batch_alter_table("tasks") as batch_op:
            batch_op.add_column(sa.Column("source_external_id", sa.String(), nullable=True))


def downgrade() -> None:
    if _column_exists("tasks", "source_external_id"):
        with op.batch_alter_table("tasks") as batch_op:
            batch_op.drop_column("source_external_id")
    if _column_exists("tasks", "task_source"):
        with op.batch_alter_table("tasks") as batch_op:
            batch_op.drop_column("task_source")
