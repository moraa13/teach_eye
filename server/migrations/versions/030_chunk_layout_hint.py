"""Add layout_hint to material_chunks (left|center|right; default 'left')

Revision ID: 030
Revises: 029
Create Date: 2026-06-12
"""
from alembic import op
import sqlalchemy as sa


revision = "030"
down_revision = "029"
branch_labels = None
depends_on = None


def _column_exists(bind, table: str, column: str) -> bool:
    inspector = sa.inspect(bind)
    if table not in inspector.get_table_names():
        return False
    return column in {c["name"] for c in inspector.get_columns(table)}


def upgrade():
    bind = op.get_bind()
    if "material_chunks" not in sa.inspect(bind).get_table_names():
        return
    if _column_exists(bind, "material_chunks", "layout_hint"):
        return
    with op.batch_alter_table("material_chunks") as batch_op:
        # Default keeps old rows valid; the column is NOT NULL so new inserts must opt into a value.
        batch_op.add_column(
            sa.Column(
                "layout_hint",
                sa.String(length=16),
                nullable=False,
                server_default="left",
            )
        )


def downgrade():
    bind = op.get_bind()
    if not _column_exists(bind, "material_chunks", "layout_hint"):
        return
    with op.batch_alter_table("material_chunks") as batch_op:
        batch_op.drop_column("layout_hint")
