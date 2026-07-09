"""Add uploaded_images table for lesson text block images.

Revision ID: 018
Revises: 017
Create Date: 2026-06-07
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "018"
down_revision: Union[str, None] = "017"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _table_exists(table: str) -> bool:
    bind = op.get_bind()
    return sa.inspect(bind).has_table(table)


def upgrade() -> None:
    if not _table_exists("uploaded_images"):
        op.create_table(
            "uploaded_images",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("filename", sa.String(), nullable=True),
            sa.Column("content_type", sa.String(), nullable=False, server_default="image/png"),
            sa.Column("data", sa.LargeBinary(), nullable=False),
            sa.Column("created_at", sa.DateTime(), nullable=True),
        )


def downgrade() -> None:
    if _table_exists("uploaded_images"):
        op.drop_table("uploaded_images")
