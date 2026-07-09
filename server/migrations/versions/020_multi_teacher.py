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
            sa.Column("email", sa.String(), nullable=True),
            sa.Column("password_hash", sa.String(), nullable=False),
            sa.Column("password_salt", sa.String(), nullable=False),
            sa.Column("avatar_url", sa.String(), nullable=True),
            sa.Column("is_admin", sa.Boolean(), nullable=False, server_default="0"),
            sa.Column("created_at", sa.DateTime(), nullable=True),
            sa.Column("last_login_at", sa.DateTime(), nullable=True),
        )
        op.create_index("ix_teachers_email", "teachers", ["email"])

    # Add teacher_id to students (using batch mode for SQLite)
    if not _column_exists("students", "teacher_id"):
        with op.batch_alter_table("students") as batch_op:
            batch_op.add_column(sa.Column("teacher_id", sa.Integer(), nullable=True))
            batch_op.create_foreign_key("fk_students_teacher_id", "teachers", ["teacher_id"], ["id"])
        op.create_index("ix_students_teacher_id", "students", ["teacher_id"])

    # Add teacher_id to lessons (using batch mode for SQLite)
    if not _column_exists("lessons", "teacher_id"):
        with op.batch_alter_table("lessons") as batch_op:
            batch_op.add_column(sa.Column("teacher_id", sa.Integer(), nullable=True))
            batch_op.create_foreign_key("fk_lessons_teacher_id", "teachers", ["teacher_id"], ["id"])
        op.create_index("ix_lessons_teacher_id", "lessons", ["teacher_id"])

    # Add teacher_id to auth_tokens (using batch mode for SQLite)
    if not _column_exists("auth_tokens", "teacher_id"):
        with op.batch_alter_table("auth_tokens") as batch_op:
            batch_op.add_column(sa.Column("teacher_id", sa.Integer(), nullable=True))
            batch_op.create_foreign_key("fk_auth_tokens_teacher_id", "teachers", ["teacher_id"], ["id"])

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
            sa.ForeignKeyConstraint(["from_teacher_id"], ["teachers.id"], name="fk_messages_from_teacher"),
            sa.ForeignKeyConstraint(["to_teacher_id"], ["teachers.id"], name="fk_messages_to_teacher"),
        )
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
            sa.ForeignKeyConstraint(["lesson_id"], ["lessons.id"], name="fk_lesson_shares_lesson_id"),
            sa.ForeignKeyConstraint(["from_teacher_id"], ["teachers.id"], name="fk_lesson_shares_from_teacher"),
            sa.ForeignKeyConstraint(["to_teacher_id"], ["teachers.id"], name="fk_lesson_shares_to_teacher"),
        )
        op.create_index("ix_lesson_shares_from_teacher", "lesson_shares", ["from_teacher_id"])
        op.create_index("ix_lesson_shares_to_teacher", "lesson_shares", ["to_teacher_id"])


def downgrade() -> None:
    if _table_exists("lesson_shares"):
        op.drop_table("lesson_shares")

    if _table_exists("messages"):
        op.drop_table("messages")

    if _column_exists("auth_tokens", "teacher_id"):
        with op.batch_alter_table("auth_tokens") as batch_op:
            batch_op.drop_constraint("fk_auth_tokens_teacher_id", type_="foreignkey")
            batch_op.drop_column("teacher_id")

    if _column_exists("lessons", "teacher_id"):
        with op.batch_alter_table("lessons") as batch_op:
            batch_op.drop_constraint("fk_lessons_teacher_id", type_="foreignkey")
            batch_op.drop_column("teacher_id")

    if _column_exists("students", "teacher_id"):
        with op.batch_alter_table("students") as batch_op:
            batch_op.drop_constraint("fk_students_teacher_id", type_="foreignkey")
            batch_op.drop_column("teacher_id")

    if _table_exists("teachers"):
        op.drop_table("teachers")
