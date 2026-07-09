"""Add lesson_run_board_events table

Revision ID: 028
Revises: 027
Create Date: 2026-06-11
"""
from alembic import op
import sqlalchemy as sa


revision = '028'
down_revision = '027'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if "lesson_run_board_events" not in inspector.get_table_names():
        op.create_table(
            "lesson_run_board_events",
            sa.Column("id", sa.Integer, primary_key=True),
            sa.Column("lesson_run_id", sa.Integer, sa.ForeignKey("lesson_runs.id"), nullable=False),
            sa.Column("page_index", sa.Integer, nullable=False, server_default="0"),
            sa.Column("event_type", sa.String, nullable=False),
            sa.Column("payload_json", sa.Text, nullable=False),
            sa.Column("created_at", sa.DateTime),
        )
        op.create_index("ix_board_events_run_seq", "lesson_run_board_events", ["lesson_run_id", "id"])


def downgrade():
    op.drop_index("ix_board_events_run_seq", table_name="lesson_run_board_events")
    op.drop_table("lesson_run_board_events")
