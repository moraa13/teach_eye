"""Add is_gallery_template column to lessons

Revision ID: 026
Revises: 025
Create Date: 2026-06-11
"""
from alembic import op
import sqlalchemy as sa


revision = '026'
down_revision = '025'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    columns = inspector.get_columns("lessons")
    column_names = [c["name"] for c in columns]

    if "is_gallery_template" not in column_names:
        op.add_column(
            "lessons",
            sa.Column("is_gallery_template", sa.Boolean, nullable=False, server_default=sa.text("0")),
        )
        op.create_index(
            "ix_lessons_is_gallery_template",
            "lessons",
            ["is_gallery_template"],
        )


def downgrade():
    op.drop_index("ix_lessons_is_gallery_template", table_name="lessons")
    op.drop_column("lessons", "is_gallery_template")
