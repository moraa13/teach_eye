"""Add structured task spec JSON for future tutoring agent.

Revision ID: 008
Revises: 007
Create Date: 2026-05-08
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "008"
down_revision: Union[str, None] = "007"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _column_exists(table: str, column: str) -> bool:
    bind = op.get_bind()
    cols = [c["name"] for c in sa.inspect(bind).get_columns(table)]
    return column in cols


def upgrade() -> None:
    if not _column_exists("tasks", "task_spec_json"):
        with op.batch_alter_table("tasks") as batch_op:
            batch_op.add_column(sa.Column("task_spec_json", sa.Text(), nullable=True))

    if not _column_exists("tasks", "task_spec_version"):
        with op.batch_alter_table("tasks") as batch_op:
            batch_op.add_column(sa.Column("task_spec_version", sa.String(), nullable=True))

    if not _column_exists("tasks", "task_spec_status"):
        with op.batch_alter_table("tasks") as batch_op:
            batch_op.add_column(
                sa.Column("task_spec_status", sa.String(), nullable=True, server_default="pending")
            )

    if not _column_exists("tasks", "task_spec_error"):
        with op.batch_alter_table("tasks") as batch_op:
            batch_op.add_column(sa.Column("task_spec_error", sa.Text(), nullable=True))


def downgrade() -> None:
    if _column_exists("tasks", "task_spec_error"):
        with op.batch_alter_table("tasks") as batch_op:
            batch_op.drop_column("task_spec_error")

    if _column_exists("tasks", "task_spec_status"):
        with op.batch_alter_table("tasks") as batch_op:
            batch_op.drop_column("task_spec_status")

    if _column_exists("tasks", "task_spec_version"):
        with op.batch_alter_table("tasks") as batch_op:
            batch_op.drop_column("task_spec_version")

    if _column_exists("tasks", "task_spec_json"):
        with op.batch_alter_table("tasks") as batch_op:
            batch_op.drop_column("task_spec_json")
