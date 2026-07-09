"""ExamTrack table + track_id/exam_task_number on Task, TaskTemplate, TaskTopic, TaskAttempt

Revision ID: 031
Revises: 030
Create Date: 2026-06-13

Introduces ExamTrack as the first-class axis ("ОГЭ", "ЕГЭ", "7 класс", …) so the
constructor can host multiple tracks side-by-side. Adds:

  - exam_tracks table + seed (oge, ege, grade-7..grade-11),
  - track_id FK on tasks, task_templates, task_topics, task_attempts,
  - exam_task_number column alongside oge_task_number (NOT a rename — coexist
    one release, code migrates to the new name in a follow-up).

Backfill: rows with oge_task_number set become track=oge (the only existing
track up to now); their exam_task_number mirrors oge_task_number.
"""
from alembic import op
import sqlalchemy as sa


revision = "031"
down_revision = "030"
branch_labels = None
depends_on = None


# Track seed rows. Keeping them inline so a fresh DB also gets them — re-running
# is harmless because slug is unique.
_TRACK_SEED = [
    # (slug,       title,                  short_title, task_count, sort_order, icon, color,     is_exam)
    ("oge",        "ОГЭ информатика",      "ОГЭ",       15,         10,         "📋", "#3b82f6", True),
    ("ege",        "ЕГЭ информатика",      "ЕГЭ",       27,         20,         "🎓", "#8b5cf6", True),
    ("grade-7",    "7 класс",              "7 кл",      None,       70,         "📚", "#10b981", False),
    ("grade-8",    "8 класс",              "8 кл",      None,       80,         "📚", "#10b981", False),
    ("grade-9",    "9 класс",              "9 кл",      None,       90,         "📚", "#10b981", False),
    ("grade-10",   "10 класс",             "10 кл",     None,       100,        "📚", "#f59e0b", False),
    ("grade-11",   "11 класс",             "11 кл",     None,       110,        "📚", "#f59e0b", False),
]


def _table_exists(bind, table: str) -> bool:
    return table in sa.inspect(bind).get_table_names()


def _column_exists(bind, table: str, column: str) -> bool:
    inspector = sa.inspect(bind)
    if table not in inspector.get_table_names():
        return False
    return column in {c["name"] for c in inspector.get_columns(table)}


def _add_track_columns(bind, table: str) -> None:
    """Adds track_id (FK) + exam_task_number to a table, idempotently."""
    if not _table_exists(bind, table):
        return
    has_track = _column_exists(bind, table, "track_id")
    has_etn = _column_exists(bind, table, "exam_task_number")
    if has_track and has_etn:
        return
    with op.batch_alter_table(table) as batch_op:
        if not has_track:
            batch_op.add_column(sa.Column("track_id", sa.Integer(), nullable=True))
            # Named FK so we can drop it cleanly on downgrade.
            batch_op.create_foreign_key(
                f"fk_{table}_track_id",
                "exam_tracks",
                ["track_id"],
                ["id"],
            )
            batch_op.create_index(f"ix_{table}_track_id", ["track_id"])
        if not has_etn:
            batch_op.add_column(sa.Column("exam_task_number", sa.Integer(), nullable=True))
            batch_op.create_index(f"ix_{table}_exam_task_number", ["exam_task_number"])


def _drop_track_columns(bind, table: str) -> None:
    if not _table_exists(bind, table):
        return
    with op.batch_alter_table(table) as batch_op:
        if _column_exists(bind, table, "exam_task_number"):
            batch_op.drop_index(f"ix_{table}_exam_task_number")
            batch_op.drop_column("exam_task_number")
        if _column_exists(bind, table, "track_id"):
            batch_op.drop_index(f"ix_{table}_track_id")
            batch_op.drop_constraint(f"fk_{table}_track_id", type_="foreignkey")
            batch_op.drop_column("track_id")


def upgrade():
    bind = op.get_bind()

    # 1. exam_tracks table -----------------------------------------------------
    if not _table_exists(bind, "exam_tracks"):
        op.create_table(
            "exam_tracks",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column("slug", sa.String(length=64), nullable=False, unique=True),
            sa.Column("title", sa.String(length=128), nullable=False),
            sa.Column("short_title", sa.String(length=32), nullable=False),
            sa.Column("task_count", sa.Integer(), nullable=True),
            sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("icon", sa.String(length=16), nullable=True),
            sa.Column("color", sa.String(length=16), nullable=True),
            sa.Column("is_exam", sa.Boolean(), nullable=False, server_default=sa.text("0")),
        )
        op.create_index("ix_exam_tracks_slug", "exam_tracks", ["slug"], unique=True)
        op.create_index("ix_exam_tracks_sort_order", "exam_tracks", ["sort_order"])

    # 2. Seed tracks (idempotent by slug) --------------------------------------
    tracks_table = sa.table(
        "exam_tracks",
        sa.column("slug", sa.String),
        sa.column("title", sa.String),
        sa.column("short_title", sa.String),
        sa.column("task_count", sa.Integer),
        sa.column("sort_order", sa.Integer),
        sa.column("icon", sa.String),
        sa.column("color", sa.String),
        sa.column("is_exam", sa.Boolean),
    )
    existing_slugs = {
        row[0] for row in bind.execute(sa.text("SELECT slug FROM exam_tracks")).fetchall()
    }
    rows_to_insert = [
        {
            "slug": slug, "title": title, "short_title": short_title,
            "task_count": task_count, "sort_order": sort_order,
            "icon": icon, "color": color, "is_exam": is_exam,
        }
        for (slug, title, short_title, task_count, sort_order, icon, color, is_exam) in _TRACK_SEED
        if slug not in existing_slugs
    ]
    if rows_to_insert:
        op.bulk_insert(tracks_table, rows_to_insert)

    # 3. Add track_id + exam_task_number on the four affected tables ----------
    for table in ("tasks", "task_templates", "task_topics", "task_attempts"):
        _add_track_columns(bind, table)

    # 4. Backfill ---------------------------------------------------------------
    # All existing rows with oge_task_number were authored as ОГЭ — the only track
    # the codebase knew until now. Pin them to the oge track and mirror the number.
    oge_row = bind.execute(sa.text("SELECT id FROM exam_tracks WHERE slug = 'oge'")).fetchone()
    if oge_row:
        oge_id = oge_row[0]
        for table in ("tasks", "task_templates", "task_topics", "task_attempts"):
            if not _column_exists(bind, table, "oge_task_number"):
                continue
            bind.execute(sa.text(
                f"UPDATE {table} "
                f"SET track_id = :track_id, "
                f"    exam_task_number = oge_task_number "
                f"WHERE oge_task_number IS NOT NULL "
                f"  AND (track_id IS NULL OR exam_task_number IS NULL)"
            ), {"track_id": oge_id})


def downgrade():
    bind = op.get_bind()
    for table in ("task_attempts", "task_topics", "task_templates", "tasks"):
        _drop_track_columns(bind, table)
    if _table_exists(bind, "exam_tracks"):
        op.drop_index("ix_exam_tracks_sort_order", table_name="exam_tracks")
        op.drop_index("ix_exam_tracks_slug", table_name="exam_tracks")
        op.drop_table("exam_tracks")
