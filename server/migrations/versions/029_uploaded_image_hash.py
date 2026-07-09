"""Add content_hash to uploaded_images for seed_materials dedupe

Revision ID: 029
Revises: 028
Create Date: 2026-06-12
"""
from alembic import op
import sqlalchemy as sa


revision = '029'
down_revision = '028'
branch_labels = None
depends_on = None


def _column_exists(bind, table: str, column: str) -> bool:
    inspector = sa.inspect(bind)
    return column in {c["name"] for c in inspector.get_columns(table)}


def upgrade():
    bind = op.get_bind()
    if "uploaded_images" not in sa.inspect(bind).get_table_names():
        return
    if not _column_exists(bind, "uploaded_images", "content_hash"):
        with op.batch_alter_table("uploaded_images") as batch_op:
            batch_op.add_column(sa.Column("content_hash", sa.String(), nullable=True))
        op.create_index(
            "ix_uploaded_images_content_hash", "uploaded_images", ["content_hash"]
        )


def downgrade():
    bind = op.get_bind()
    if not _column_exists(bind, "uploaded_images", "content_hash"):
        return
    op.drop_index("ix_uploaded_images_content_hash", table_name="uploaded_images")
    with op.batch_alter_table("uploaded_images") as batch_op:
        batch_op.drop_column("content_hash")
