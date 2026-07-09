"""Add teacher_settings table

Revision ID: 023
Revises: 022
Create Date: 2026-06-08
"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '023'
down_revision = '022'
branch_labels = None
depends_on = None


def _column_exists(table_name: str, column_name: str) -> bool:
    """SQLite-safe check: does this column already exist on this table?"""
    import sqlalchemy as sa
    from sqlalchemy import inspect
    bind = op.get_bind()
    inspector = inspect(bind)
    columns = [c["name"] for c in inspector.get_columns(table_name)]
    return column_name in columns


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    # Create teacher_settings table if it doesn't exist
    if "teacher_settings" not in inspector.get_table_names():
        op.create_table(
            "teacher_settings",
            sa.Column("id", sa.Integer, primary_key=True),
            sa.Column("teacher_id", sa.Integer, nullable=False),
            sa.Column("default_lesson_duration", sa.Integer, default=45),
            sa.Column("classes_json", sa.Text, nullable=True),
            sa.Column("subject", sa.String, default="Информатика"),
            sa.Column("created_at", sa.DateTime),
            sa.Column("updated_at", sa.DateTime),
            sa.UniqueConstraint("teacher_id", name="uq_teacher_settings_teacher_id"),
        )


def downgrade():
    op.drop_table("teacher_settings")
