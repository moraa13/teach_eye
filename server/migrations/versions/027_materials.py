"""Add materials, material_sections, material_chunks tables

Revision ID: 027
Revises: 026
Create Date: 2026-06-11
"""
from alembic import op
import sqlalchemy as sa


revision = '027'
down_revision = '026'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if "materials" not in inspector.get_table_names():
        op.create_table(
            "materials",
            sa.Column("id", sa.Integer, primary_key=True),
            sa.Column("title", sa.String, nullable=False),
            sa.Column("grade", sa.String, nullable=True),
            sa.Column("description", sa.Text, nullable=True),
            sa.Column("source_info", sa.String, nullable=True),
            sa.Column("subject_id", sa.Integer, sa.ForeignKey("subjects.id"), nullable=True),
            sa.Column("teacher_id", sa.Integer, sa.ForeignKey("teachers.id"), nullable=False),
            sa.Column("is_shared", sa.Boolean, nullable=False, server_default="1"),
            sa.Column("created_at", sa.DateTime),
            sa.Column("updated_at", sa.DateTime),
        )

    if "material_sections" not in inspector.get_table_names():
        op.create_table(
            "material_sections",
            sa.Column("id", sa.Integer, primary_key=True),
            sa.Column("material_id", sa.Integer, sa.ForeignKey("materials.id"), nullable=False),
            sa.Column("parent_id", sa.Integer, sa.ForeignKey("material_sections.id"), nullable=True),
            sa.Column("number", sa.String, nullable=True),
            sa.Column("title", sa.String, nullable=False),
            sa.Column("order_index", sa.Integer, nullable=False, server_default="0"),
            sa.Column("created_at", sa.DateTime),
        )
        op.create_index("ix_material_sections_material", "material_sections", ["material_id", "order_index"])

    if "material_chunks" not in inspector.get_table_names():
        op.create_table(
            "material_chunks",
            sa.Column("id", sa.Integer, primary_key=True),
            sa.Column("section_id", sa.Integer, sa.ForeignKey("material_sections.id"), nullable=False),
            sa.Column("order_index", sa.Integer, nullable=False, server_default="0"),
            sa.Column("chunk_type", sa.String, nullable=False),
            sa.Column("text_content", sa.Text, nullable=True),
            sa.Column("image_id", sa.Integer, sa.ForeignKey("uploaded_images.id"), nullable=True),
            sa.Column("task_id", sa.Integer, sa.ForeignKey("tasks.id"), nullable=True),
            sa.Column("caption", sa.String, nullable=True),
            sa.Column("meta_json", sa.Text, nullable=True),
        )
        op.create_index("ix_material_chunks_section", "material_chunks", ["section_id", "order_index"])


def downgrade():
    op.drop_index("ix_material_chunks_section", table_name="material_chunks")
    op.drop_index("ix_material_sections_material", table_name="material_sections")
    op.drop_table("material_chunks")
    op.drop_table("material_sections")
    op.drop_table("materials")
