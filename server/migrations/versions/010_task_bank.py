"""Task bank — categorized OGE problems, templates, topic tree, ingest staging.

Revision ID: 010
Revises: 009
Create Date: 2026-06-01

Adds queryable bank columns to ``tasks`` and creates four new tables:
``task_topics`` (self-referential taxonomy tree), ``task_topic_links`` (M:N),
``task_templates`` (parameterized recipes), and ``task_drafts`` (ingestion review queue).
Idempotent and guarded so it is safe to re-run on existing databases.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "010"
down_revision: Union[str, None] = "009"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _column_exists(table: str, column: str) -> bool:
    bind = op.get_bind()
    cols = [c["name"] for c in sa.inspect(bind).get_columns(table)]
    return column in cols


def _table_exists(table: str) -> bool:
    bind = op.get_bind()
    return table in sa.inspect(bind).get_table_names()


_TASK_COLUMNS = [
    ("difficulty", sa.Column("difficulty", sa.String(), nullable=True)),
    ("difficulty_score", sa.Column("difficulty_score", sa.Integer(), nullable=True)),
    ("oge_task_number", sa.Column("oge_task_number", sa.Integer(), nullable=True)),
    ("answer_format", sa.Column("answer_format", sa.String(), nullable=True)),
    ("canonical_answer", sa.Column("canonical_answer", sa.Text(), nullable=True)),
    ("verify_kind", sa.Column("verify_kind", sa.String(), nullable=True)),
    ("verify_meta_json", sa.Column("verify_meta_json", sa.Text(), nullable=True)),
    ("bank_status", sa.Column("bank_status", sa.String(), nullable=True)),
    ("template_id", sa.Column("template_id", sa.Integer(), nullable=True)),
    ("variant_seed", sa.Column("variant_seed", sa.String(), nullable=True)),
    ("content_hash", sa.Column("content_hash", sa.String(), nullable=True)),
]


def upgrade() -> None:
    # ── Tables first, so the tasks.template_id FK target exists ────────────
    if not _table_exists("task_topics"):
        op.create_table(
            "task_topics",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("slug", sa.String(), nullable=False),
            sa.Column("title", sa.String(), nullable=False),
            sa.Column("parent_id", sa.Integer(), sa.ForeignKey("task_topics.id"), nullable=True),
            sa.Column("oge_task_number", sa.Integer(), nullable=True),
            sa.Column("sort_order", sa.Integer(), server_default="0"),
            sa.Column("meta_json", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=True),
        )
        op.create_index("ix_task_topics_slug", "task_topics", ["slug"], unique=True)
        op.create_index("ix_task_topics_oge_task_number", "task_topics", ["oge_task_number"])

    if not _table_exists("task_templates"):
        op.create_table(
            "task_templates",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("title", sa.String(), nullable=False),
            sa.Column("oge_task_number", sa.Integer(), nullable=True),
            sa.Column("difficulty", sa.String(), nullable=True),
            sa.Column("widget_type", sa.String(), nullable=True),
            sa.Column("base_topic_id", sa.Integer(), sa.ForeignKey("task_topics.id"), nullable=True),
            sa.Column("schema_version", sa.String(), nullable=True),
            sa.Column("template_json", sa.Text(), nullable=True),
            sa.Column("author_name", sa.String(), nullable=True),
            sa.Column("status", sa.String(), server_default="draft"),
            sa.Column("created_at", sa.DateTime(), nullable=True),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
        )
        op.create_index("ix_task_templates_oge_task_number", "task_templates", ["oge_task_number"])

    if not _table_exists("task_topic_links"):
        op.create_table(
            "task_topic_links",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("task_id", sa.Integer(), sa.ForeignKey("tasks.id"), nullable=False),
            sa.Column("topic_id", sa.Integer(), sa.ForeignKey("task_topics.id"), nullable=False),
            sa.Column("is_primary", sa.Boolean(), server_default=sa.false()),
            sa.UniqueConstraint("task_id", "topic_id", name="uq_task_topic"),
        )
        op.create_index("ix_task_topic_links_topic", "task_topic_links", ["topic_id"])

    if not _table_exists("task_drafts"):
        op.create_table(
            "task_drafts",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("source_kind", sa.String(), nullable=False),
            sa.Column("source_ref", sa.String(), nullable=True),
            sa.Column("raw_blob", sa.LargeBinary(), nullable=True),
            sa.Column("raw_text", sa.Text(), nullable=True),
            sa.Column("draft_json", sa.Text(), nullable=True),
            sa.Column("proposed_topic_slugs", sa.Text(), nullable=True),
            sa.Column("content_hash", sa.String(), nullable=True),
            sa.Column("status", sa.String(), server_default="new"),
            sa.Column("dup_of_task_id", sa.Integer(), sa.ForeignKey("tasks.id"), nullable=True),
            sa.Column("committed_task_id", sa.Integer(), sa.ForeignKey("tasks.id"), nullable=True),
            sa.Column("ingest_error", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=True),
            sa.Column("updated_at", sa.DateTime(), nullable=True),
        )
        op.create_index("ix_task_drafts_status", "task_drafts", ["status"])
        op.create_index("ix_task_drafts_content_hash", "task_drafts", ["content_hash"])

    # ── New columns on tasks (nullable, guarded) ──────────────────────────
    for name, column in _TASK_COLUMNS:
        if not _column_exists("tasks", name):
            with op.batch_alter_table("tasks") as batch_op:
                batch_op.add_column(column)
    # Helpful indexes for the primary quiz filters (best-effort; ignore if they already exist).
    for index_name, column_name in (
        ("ix_tasks_difficulty", "difficulty"),
        ("ix_tasks_oge_task_number", "oge_task_number"),
        ("ix_tasks_content_hash", "content_hash"),
    ):
        try:
            op.create_index(index_name, "tasks", [column_name])
        except Exception:
            pass


def downgrade() -> None:
    for index in ("ix_tasks_content_hash", "ix_tasks_oge_task_number", "ix_tasks_difficulty"):
        try:
            op.drop_index(index, table_name="tasks")
        except Exception:
            pass
    for name, _ in reversed(_TASK_COLUMNS):
        if _column_exists("tasks", name):
            with op.batch_alter_table("tasks") as batch_op:
                batch_op.drop_column(name)
    for table in ("task_drafts", "task_topic_links", "task_templates", "task_topics"):
        if _table_exists(table):
            op.drop_table(table)
