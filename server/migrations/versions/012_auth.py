"""Roster PIN auth + bearer tokens.

Revision ID: 012
Revises: 011
Create Date: 2026-06-03

Adds salted-PIN columns to ``students`` (so the teacher can issue per-student PINs)
and creates the ``auth_tokens`` table backing the role-aware web cabinets. Both are
guarded so the migration is safe to re-run on existing databases.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "012"
down_revision: Union[str, None] = "011"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _column_exists(table: str, column: str) -> bool:
    bind = op.get_bind()
    cols = [c["name"] for c in sa.inspect(bind).get_columns(table)]
    return column in cols


def _table_exists(table: str) -> bool:
    bind = op.get_bind()
    return table in sa.inspect(bind).get_table_names()


def upgrade() -> None:
    # ── Per-student PIN (salted hash; raw PIN never stored) ────────────────
    for name, column in (
        ("pin_hash", sa.Column("pin_hash", sa.String(), nullable=True)),
        ("pin_salt", sa.Column("pin_salt", sa.String(), nullable=True)),
    ):
        if not _column_exists("students", name):
            with op.batch_alter_table("students") as batch_op:
                batch_op.add_column(column)

    # ── Opaque bearer tokens for teacher / student identities ──────────────
    if not _table_exists("auth_tokens"):
        op.create_table(
            "auth_tokens",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("token", sa.String(), nullable=False),
            sa.Column("subject_type", sa.String(), nullable=False),  # teacher | student
            sa.Column("subject_id", sa.Integer(), nullable=True),    # Student.id for students
            sa.Column("created_at", sa.DateTime(), nullable=True),
            sa.Column("expires_at", sa.DateTime(), nullable=True),
            sa.Column("last_used_at", sa.DateTime(), nullable=True),
        )
        op.create_index("ix_auth_tokens_token", "auth_tokens", ["token"], unique=True)
        op.create_index("ix_auth_tokens_subject", "auth_tokens", ["subject_type", "subject_id"])


def downgrade() -> None:
    if _table_exists("auth_tokens"):
        op.drop_index("ix_auth_tokens_subject", table_name="auth_tokens")
        op.drop_index("ix_auth_tokens_token", table_name="auth_tokens")
        op.drop_table("auth_tokens")
    for name in ("pin_salt", "pin_hash"):
        if _column_exists("students", name):
            with op.batch_alter_table("students") as batch_op:
                batch_op.drop_column(name)
