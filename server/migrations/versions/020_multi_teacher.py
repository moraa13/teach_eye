"""Add multi-teacher support: teachers, messages, lesson_shares tables.

Revision ID: 020
Revises: 019
Create Date: 2026-06-07
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "020"
down_revision: Union[str, None] = "019"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _table_exists(table: str) -> bool:
    bind = op.get_bind()
    return sa.inspect(bind).has_table(table)


def _column_exists(table: str, column: str) -> bool:
    bind = op.get_bind()
    columns = sa.inspect(bind).get_columns(table)
    return any(c["name"] == column for c in columns)


def upgrade() -> None:
    # Create teachers table
    if not _table_exists("teachers"):
        op.create_table(
            "teachers",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("name", sa.String(), nullable=False),
            sa.Column("email", sa.String(), nullable=False, unique=True),
            sa.Column("password_hash", sa.String(), nullable=False),
            sa.Column("password_salt", sa.String(), nullable=False),
            sa.Column("avatar_url", sa.String(), nullable=True),
            sa.Column("is_admin", sa.Boolean(), nullable=False, server_default="0"),
            sa.Column("created_at", sa.DateTime(), nullable=True),
            sa.Column("last_login_at", sa.DateTime(), nullable=True),
        )
        op.create_index("ix_teachers_email", "teachers", ["email"])

    # Add teacher_id to students
    if not _column_exists("students", "teacher_id"):
        op.add_column("students", sa.Column("teacher_id", sa.Integer(), nullable=True))
        op.create_foreign_key("fk_students_teacher_id", "students", "teachers", ["teacher_id"], ["id"])
        op.create_index("ix_students_teacher_id", "students", ["teacher_id"])

    # Add teacher_id to lessons
    if not _column_exists("lessons", "teacher_id"):
        op.add_column("lessons", sa.Column("teacher_id", sa.Integer(), nullable=True))
        op.create_foreign_key("fk_lessons_teacher_id", "lessons", "teachers", ["teacher_id"], ["id"])
        op.create_index("ix_lessons_teacher_id", "lessons", ["teacher_id"])

    # Add teacher_id to auth_tokens
    if not _column_exists("auth_tokens", "teacher_id"):
        op.add_column("auth_tokens", sa.Column("teacher_id", sa.Integer(), nullable=True))
        op.create_foreign_key("fk_auth_tokens_teacher_id", "auth_tokens", "teachers", ["teacher_id"], ["id"])

    # Create messages table
    if not _table_exists("messages"):
        op.create_table(
            "messages",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("from_teacher_id", sa.Integer(), nullable=False),
            sa.Column("to_teacher_id", sa.Integer(), nullable=False),
            sa.Column("body", sa.Text(), nullable=False),
            sa.Column("created_at", sa.DateTime(), nullable=True),
            sa.Column("read_at", sa.DateTime(), nullable=True),
        )
        op.create_foreign_key("fk_messages_from_teacher", "messages", "teachers", ["from_teacher_id"], ["id"])
        op.create_foreign_key("fk_messages_to_teacher", "messages", "teachers", ["to_teacher_id"], ["id"])
        op.create_index("ix_messages_from_teacher", "messages", ["from_teacher_id"])
        op.create_index("ix_messages_to_teacher", "messages", ["to_teacher_id"])
        op.create_index("ix_messages_created", "messages", ["created_at"])

    # Create lesson_shares table
    if not _table_exists("lesson_shares"):
        op.create_table(
            "lesson_shares",
            sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
            sa.Column("lesson_id", sa.Integer(), nullable=False),
            sa.Column("from_teacher_id", sa.Integer(), nullable=False),
            sa.Column("to_teacher_id", sa.Integer(), nullable=False),
            sa.Column("note", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=True),
        )
        op.create_foreign_key("fk_lesson_shares_lesson_id", "lesson_shares", "lessons", ["lesson_id"], ["id"])
        op.create_foreign_key("fk_lesson_shares_from_teacher", "lesson_shares", "teachers", ["from_teacher_id"], ["id"])
        op.create_foreign_key("fk_lesson_shares_to_teacher", "lesson_shares", "teachers", ["to_teacher_id"], ["id"])
        op.create_index("ix_lesson_shares_from_teacher", "lesson_shares", ["from_teacher_id"])
        op.create_index("ix_lesson_shares_to_teacher", "lesson_shares", ["to_teacher_id"])


def downgrade() -> None:
    if _table_exists("lesson_shares"):
        op.drop_table("lesson_shares")

    if _table_exists("messages"):
        op.drop_table("messages")

    if _column_exists("auth_tokens", "teacher_id"):
        op.drop_column("auth_tokens", "teacher_id")

    if _column_exists("lessons", "teacher_id"):
        op.drop_column("lessons", "teacher_id")

    if _column_exists("students", "teacher_id"):
        op.drop_column("students", "teacher_id")

    if _table_exists("teachers"):
        op.drop_table("teachers")
