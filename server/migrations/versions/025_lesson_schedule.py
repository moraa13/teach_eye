"""Add lesson_schedule table

Revision ID: 025
Revises: 024
Create Date: 2026-06-09
"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '025'
down_revision = '024'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if "lesson_schedule" not in inspector.get_table_names():
        op.create_table(
            "lesson_schedule",
            sa.Column("id", sa.Integer, primary_key=True),
            sa.Column("teacher_id", sa.Integer, sa.ForeignKey("teachers.id"), nullable=False),
            sa.Column("lesson_id", sa.Integer, sa.ForeignKey("lessons.id"), nullable=False),
            sa.Column("class_name", sa.String, nullable=False),
            sa.Column("weekday", sa.Integer, nullable=False),
            sa.Column("lesson_number", sa.Integer, nullable=False),
            sa.Column("room", sa.String, nullable=True),
            sa.Column("active", sa.Boolean, default=True),
            sa.Column("created_at", sa.DateTime),
            sa.Column("updated_at", sa.DateTime),
            sa.UniqueConstraint("teacher_id", "weekday", "lesson_number", "class_name", name="uq_schedule_slot"),
        )
        op.create_index("ix_lesson_schedule_teacher_weekday", "lesson_schedule", ["teacher_id", "weekday"])


def downgrade():
    op.drop_index("ix_lesson_schedule_teacher_weekday", table_name="lesson_schedule")
    op.drop_table("lesson_schedule")
