"""Add subjects table and subject_id columns

Revision ID: 024
Revises: 023
Create Date: 2026-06-08
"""
from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision = '024'
down_revision = '023'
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

    # Create subjects table if it doesn't exist
    if "subjects" not in inspector.get_table_names():
        op.create_table(
            "subjects",
            sa.Column("id", sa.Integer, primary_key=True),
            sa.Column("name", sa.String, nullable=False),
            sa.Column("task_number_label", sa.String, default="№ задания"),
            sa.Column("taxonomy_json", sa.Text, nullable=True),
            sa.Column("created_at", sa.DateTime),
            sa.UniqueConstraint("name", name="uq_subjects_name"),
        )
        # Create index separately
        op.create_index("ix_subjects_name", "subjects", ["name"])

    # Add subject_id to lessons table
    if not _column_exists("lessons", "subject_id"):
        with op.batch_alter_table("lessons") as batch_op:
            batch_op.add_column(
                sa.Column("subject_id", sa.Integer, nullable=True),
            )
            batch_op.create_foreign_key(
                "fk_lessons_subject_id",
                "subjects",
                ["subject_id"],
                ["id"],
            )

    # Add subject_id to tasks table
    if not _column_exists("tasks", "subject_id"):
        with op.batch_alter_table("tasks") as batch_op:
            batch_op.add_column(
                sa.Column("subject_id", sa.Integer, nullable=True),
            )
            batch_op.create_foreign_key(
                "fk_tasks_subject_id",
                "subjects",
                ["subject_id"],
                ["id"],
            )

    # Add subject_id to task_templates table
    if not _column_exists("task_templates", "subject_id"):
        with op.batch_alter_table("task_templates") as batch_op:
            batch_op.add_column(
                sa.Column("subject_id", sa.Integer, nullable=True),
            )
            batch_op.create_foreign_key(
                "fk_task_templates_subject_id",
                "subjects",
                ["subject_id"],
                ["id"],
            )

    # Insert default subject (Информатика)
    op.execute(
        "INSERT OR IGNORE INTO subjects (name, task_number_label) VALUES ('Информатика', '№ задания ОГЭ')"
    )


def downgrade():
    # Drop foreign keys first
    with op.batch_alter_table("task_templates") as batch_op:
        batch_op.drop_constraint("fk_task_templates_subject_id", type_="foreignkey")
        batch_op.drop_column("subject_id")

    with op.batch_alter_table("tasks") as batch_op:
        batch_op.drop_constraint("fk_tasks_subject_id", type_="foreignkey")
        batch_op.drop_column("subject_id")

    with op.batch_alter_table("lessons") as batch_op:
        batch_op.drop_constraint("fk_lessons_subject_id", type_="foreignkey")
        batch_op.drop_column("subject_id")

    op.drop_index("ix_subjects_name", table_name="subjects")
    op.drop_table("subjects")
