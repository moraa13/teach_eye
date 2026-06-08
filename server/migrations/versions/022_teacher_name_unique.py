"""Make teacher email nullable and name unique.

Revision ID: 022
Revises: 021
Create Date: 2026-06-07
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "022"
down_revision: Union[str, None] = "021"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _column_exists(table: str, column: str) -> bool:
    bind = op.get_bind()
    columns = sa.inspect(bind).get_columns(table)
    return any(c["name"] == column for c in columns)


def _index_exists(table: str, index_name: str) -> bool:
    bind = op.get_bind()
    indexes = sa.inspect(bind).get_indexes(table)
    return any(idx["name"] == index_name for idx in indexes)


def upgrade() -> None:
    # Make email nullable
    if _column_exists("teachers", "email"):
        with op.batch_alter_table("teachers") as batch_op:
            batch_op.alter_column("email", existing_type=sa.String(), nullable=True)

    # Add unique index on name
    if not _index_exists("teachers", "ix_teachers_name"):
        op.create_index("ix_teachers_name", "teachers", ["name"], unique=True)


def downgrade() -> None:
    # Remove unique index on name
    if _index_exists("teachers", "ix_teachers_name"):
        op.drop_index("ix_teachers_name", table_name="teachers")

    # Make email not nullable again (may fail if there are NULL emails)
    if _column_exists("teachers", "email"):
        with op.batch_alter_table("teachers") as batch_op:
            batch_op.alter_column("email", existing_type=sa.String(), nullable=False)
