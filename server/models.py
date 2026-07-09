# [VIBE-CONTEXT]
# Role: Defines all SQLAlchemy ORM models and the database engine for the Teacher's Eye backend.
# State: Session 24 — added Subject model for multi-subject support.
# Why: SQLite for development, PostgreSQL for production. DATABASE_URL from environment.

import os
from datetime import datetime

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    LargeBinary,
    String,
    Text,
    UniqueConstraint,
    create_engine,
    event,
)
from sqlalchemy.orm import backref, declarative_base, relationship, sessionmaker

# Database URL from environment, default to SQLite for development
DATABASE_URL = os.environ.get("DATABASE_URL", "sqlite:///./teacher_eye.db")

# Engine configuration depends on database type
if DATABASE_URL.startswith("sqlite"):
    # SQLite needs special handling for multi-threading
    engine = create_engine(DATABASE_URL, connect_args={"check_same_thread": False})

    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, connection_record):
        """WAL + busy_timeout reduce 'database is locked'; synchronous=NORMAL is typical with WAL."""
        cursor = dbapi_connection.cursor()
        try:
            cursor.execute("PRAGMA journal_mode=WAL")
            cursor.execute("PRAGMA synchronous=NORMAL")
            cursor.execute("PRAGMA busy_timeout=5000")
        finally:
            cursor.close()
else:
    # PostgreSQL and other databases
    engine = create_engine(DATABASE_URL)

SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)

Base = declarative_base()


class Subject(Base):
    """A school subject (informatics, math, physics, etc.).

    Allows the platform to support multiple subjects in the future.
    Each subject has its own task taxonomy and templates.
    """

    __tablename__ = "subjects"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False, unique=True, index=True)
    task_number_label = Column(String, default="№ задания")  # e.g., "№ задания ОГЭ"
    taxonomy_json = Column(Text, nullable=True)  # JSON tree of topics
    created_at = Column(DateTime, default=datetime.utcnow)


class Teacher(Base):
    """A teacher account with email/password authentication.

    Each teacher has isolated data: their own students, lessons, and messages.
    Admin teachers (is_admin=True) can manage other teachers and view school-wide statistics.
    """

    __tablename__ = "teachers"

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False, unique=True, index=True)
    email = Column(String, nullable=True)
    password_hash = Column(String, nullable=False)
    password_salt = Column(String, nullable=False)
    avatar_url = Column(String, nullable=True)
    is_admin = Column(Boolean, default=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    last_login_at = Column(DateTime, nullable=True)

    students = relationship("Student", back_populates="teacher")
    lessons = relationship("Lesson", back_populates="teacher")
    settings = relationship("TeacherSettings", back_populates="teacher", uselist=False, cascade="all, delete-orphan")
    sent_messages = relationship("Message", foreign_keys="Message.from_teacher_id", back_populates="from_teacher")
    received_messages = relationship("Message", foreign_keys="Message.to_teacher_id", back_populates="to_teacher")
    sent_shares = relationship("LessonShare", foreign_keys="LessonShare.from_teacher_id", back_populates="from_teacher")
    received_shares = relationship("LessonShare", foreign_keys="LessonShare.to_teacher_id", back_populates="to_teacher")


class TeacherSettings(Base):
    """Teacher-specific settings: default lesson duration, classes, subject.

    One-to-one with Teacher. Created automatically when teacher first saves settings.
    """

    __tablename__ = "teacher_settings"

    id = Column(Integer, primary_key=True, index=True)
    teacher_id = Column(Integer, ForeignKey("teachers.id"), nullable=False, unique=True)
    default_lesson_duration = Column(Integer, default=45)  # minutes
    classes_json = Column(Text, nullable=True)  # JSON array of class names
    subject = Column(String, default="Информатика")
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    teacher = relationship("Teacher", back_populates="settings")


class Student(Base):
    """Represents a registered student in the system.

    Identity is (name, class_name) so two students with identical ФИО in different
    classes are stored as separate records. Pre-Session-9 records have class_name=""
    and are treated as a legacy "no class" bucket.
    last_seen is updated by the client heartbeat (POST /ping) every 30 seconds
    and used by the admin dashboard to show online/offline status.
    """

    __tablename__ = "students"
    __table_args__ = (
        # [LOGIC-ANCHOR] Composite unique: same name is allowed across classes but not within one.
        UniqueConstraint("name", "class_name", name="uq_student_name_class"),
    )

    id = Column(Integer, primary_key=True, index=True)
    name = Column(String, nullable=False)
    class_name = Column(String, nullable=False, default="")
    teacher_id = Column(Integer, ForeignKey("teachers.id"), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    # [LOGIC-ANCHOR] last_seen drives the online indicator in the admin dashboard.
    # NULL means the student has never sent a heartbeat (pre-Session 5 records).
    last_seen = Column(DateTime, nullable=True)
    # ── Roster + PIN auth (Session 20) ─────────────────────────────────────
    # Students are pre-created by the teacher (the roster) and log in by picking
    # themselves and typing a short PIN. The PIN is salted+hashed (pbkdf2, see
    # server/auth.py) — the raw PIN is never stored. NULL pin_hash means "no PIN
    # set yet" (legacy rows, or the teacher hasn't issued one), which blocks login.
    pin_hash = Column(String, nullable=True)
    pin_salt = Column(String, nullable=True)

    teacher = relationship("Teacher", back_populates="students")
    sessions = relationship("Session", back_populates="student")


class Task(Base):
    """A content unit (EGE exam task) uploaded by the teacher as a screenshot + solution.

    image_data holds the raw PNG bytes pasted by the teacher via Ctrl+V.
    solution_code is the teacher's correct solution used to pre-analyse the task.
    ai_analysis is generated by Gemini in the background after upload and injected
    as context into every student-feedback prompt for this task.
    task_spec_json holds a versioned JSON blob for a future step-by-step agent.
    """

    __tablename__ = "tasks"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String, nullable=False)
    task_type = Column(String)
    subject_id = Column(Integer, ForeignKey("subjects.id"), nullable=True)
    # [LOGIC-ANCHOR] image_data stores raw PNG bytes — never returned in list endpoints, only via /tasks/{id}/image.
    image_data = Column(LargeBinary, nullable=True)
    solution_code = Column(Text, nullable=True)
    # Starts as NULL; populated asynchronously by Gemini after the teacher uploads the task.
    ai_analysis = Column(Text, nullable=True)
    task_spec_json = Column(Text, nullable=True)
    task_spec_version = Column(String, nullable=True)
    task_spec_status = Column(String, nullable=True)
    task_spec_error = Column(Text, nullable=True)
    task_source = Column(String, nullable=True)
    source_external_id = Column(String, nullable=True)

    # ── Task-bank fields (Session 19) ──────────────────────────────────────
    # These promote the queryable axes (difficulty, ОГЭ task number, template identity, dedupe
    # hash) to real columns; rich content keeps living in task_spec_json. bank_status is distinct
    # from task_spec_status: the former is the editorial lifecycle, the latter the AI-ingest state.
    difficulty = Column(String, nullable=True, index=True)        # easy | medium | hard
    difficulty_score = Column(Integer, nullable=True)             # optional fine 0..100 for sorting
    track_id = Column(Integer, ForeignKey("exam_tracks.id"), nullable=True, index=True)  # which track owns this task
    exam_task_number = Column(Integer, nullable=True, index=True) # 1..task_count within the track
    oge_task_number = Column(Integer, nullable=True, index=True)  # deprecated alias of exam_task_number — read-only fallback
    answer_format = Column(String, nullable=True)                 # denormalized from spec for filtering
    canonical_answer = Column(Text, nullable=True)                # verified answer in flat graded form
    verify_kind = Column(String, nullable=True)                   # exact | set | numeric | regex | none
    verify_meta_json = Column(Text, nullable=True)                # tolerance / separator / pattern rules
    bank_status = Column(String, nullable=True)                   # draft | review | published | archived
    template_id = Column(Integer, ForeignKey("task_templates.id"), nullable=True)
    variant_seed = Column(String, nullable=True)                  # seed used to generate this variant
    content_hash = Column(String, nullable=True, index=True)      # normalized(stem+answer) hash for dedupe
    hints_json = Column(Text, nullable=True)                      # 3-tier hint ladder for Socratic hints

    submissions = relationship("Submission", back_populates="task")
    subject = relationship("Subject")
    topic_links = relationship("TaskTopicLink", back_populates="task", cascade="all, delete-orphan")
    template = relationship("TaskTemplate", back_populates="variants")


class Session(Base):
    """A single focus window for one student.

    status transitions: "active" → "ended" (timer) or "terminated" (teacher).
    end_time is null while the session is running.
    session_code is the МЭШ-style number shown to the student at login.
    duration_seconds is the length of the session — set by the teacher before students log in
    via the Teacher Panel; defaults to SESSION_DURATION_SECONDS if not configured.
    Pre-Session-10 records have duration_seconds=NULL and fall back to the 50-min constant.
    """

    __tablename__ = "sessions"

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("students.id"), nullable=False)
    start_time = Column(DateTime, default=datetime.utcnow)
    end_time = Column(DateTime, nullable=True)
    # [LOGIC-ANCHOR] status is the canonical truth about whether the focus window is open.
    status = Column(String, default="active")
    # [LOGIC-ANCHOR] session_code is assigned at login and never changes for the lifetime of the session.
    session_code = Column(Integer, nullable=True)
    # [LOGIC-ANCHOR] duration_seconds is baked into the session at login time so changing the
    # config mid-lesson doesn't retroactively alter sessions already in progress.
    duration_seconds = Column(Integer, nullable=True)

    student = relationship("Student", back_populates="sessions")
    submissions = relationship("Submission", back_populates="session")
    lesson_participant_states = relationship("LessonParticipantState", back_populates="session")


class Submission(Base):
    """A single piece of student work submitted during a session.

    task_id is nullable so free-form submissions can still be stored if the
    client had a task-fetch failure. ai_feedback is populated asynchronously
    by the AI engine after the submission is persisted.
    """

    __tablename__ = "submissions"

    id = Column(Integer, primary_key=True, index=True)
    session_id = Column(Integer, ForeignKey("sessions.id"), nullable=False)
    task_id = Column(Integer, ForeignKey("tasks.id"), nullable=True)
    solution_text = Column(Text)
    submitted_at = Column(DateTime, default=datetime.utcnow)
    # [LOGIC-ANCHOR] Starts as NULL; the background Gemini task writes here once feedback is ready.
    ai_feedback = Column(Text, nullable=True)

    session = relationship("Session", back_populates="submissions")
    task = relationship("Task", back_populates="submissions")


class Lesson(Base):
    """Reusable lesson content for Lesson Mode.

    A lesson belongs to a specific teacher and is composed of ordered scenes.
    Tags, scene layouts, and widget configs are stored as JSON text for flexibility while
    the product is still discovering its ideal authoring model.
    """

    __tablename__ = "lessons"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String, nullable=False)
    teacher_id = Column(Integer, ForeignKey("teachers.id"), nullable=False)
    subject_id = Column(Integer, ForeignKey("subjects.id"), nullable=True)
    grade_band = Column(String, nullable=True)
    topic = Column(String, nullable=True)
    level = Column(String, nullable=True)
    author_name = Column(String, nullable=True)
    summary = Column(Text, nullable=True)
    tags_json = Column(Text, nullable=True)
    status = Column(String, default="draft")
    is_template = Column(Boolean, default=True)
    is_gallery_template = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    teacher = relationship("Teacher", back_populates="lessons")
    subject = relationship("Subject")
    scenes = relationship("LessonScene", back_populates="lesson", cascade="all, delete-orphan")
    runs = relationship("LessonRun", back_populates="lesson")


class LessonScene(Base):
    """One screen in a lesson flow.

    Scenes are ordered within a lesson and hold widget instances plus lightweight layout metadata.
    The teacher unlocks them progressively while students can keep local state per scene.
    """

    __tablename__ = "lesson_scenes"

    id = Column(Integer, primary_key=True, index=True)
    lesson_id = Column(Integer, ForeignKey("lessons.id"), nullable=False)
    title = Column(String, nullable=False)
    scene_type = Column(String, default="board")
    order_index = Column(Integer, default=0)
    layout_json = Column(Text, nullable=True)
    notes_text = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    lesson = relationship("Lesson", back_populates="scenes")
    widgets = relationship("LessonWidget", back_populates="scene", cascade="all, delete-orphan")


class LessonWidget(Base):
    """A reusable interactive block placed on a lesson scene.

    widget_type selects the mechanic (powers_of_two_picker, multiple_choice, etc.).
    config_json stores the educational logic while layout_json stores placement on the board.
    """

    __tablename__ = "lesson_widgets"

    id = Column(Integer, primary_key=True, index=True)
    scene_id = Column(Integer, ForeignKey("lesson_scenes.id"), nullable=False)
    widget_type = Column(String, nullable=False)
    title = Column(String, nullable=True)
    order_index = Column(Integer, default=0)
    layout_json = Column(Text, nullable=True)
    config_json = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    scene = relationship("LessonScene", back_populates="widgets")


class LessonRun(Base):
    """A live classroom instance of a lesson.

    The lesson is static library content; LessonRun is the teacher-driven runtime:
    current scene, unlocked frontier, and any board-level state shared with the class.
    """

    __tablename__ = "lesson_runs"
    __table_args__ = (
        Index("ix_lesson_runs_lesson_status", "lesson_id", "status"),
    )

    id = Column(Integer, primary_key=True, index=True)
    lesson_id = Column(Integer, ForeignKey("lessons.id"), nullable=False)
    class_name = Column(String, nullable=True)
    access_code = Column(String, nullable=True, unique=True, index=True)
    status = Column(String, default="active")
    current_scene_index = Column(Integer, default=0)
    highest_unlocked_scene_index = Column(Integer, default=0)
    teacher_state_json = Column(Text, nullable=True)
    lesson_snapshot_json = Column(Text, nullable=True)
    started_at = Column(DateTime, default=datetime.utcnow)
    ended_at = Column(DateTime, nullable=True)

    live_comment = Column(Text, nullable=True)
    quiz_json = Column(Text, nullable=True)

    lesson = relationship("Lesson", back_populates="runs")
    participants = relationship("LessonParticipantState", back_populates="lesson_run", cascade="all, delete-orphan")


class LessonParticipantState(Base):
    """Per-student runtime state inside a live lesson run.

    Stores the student's current scene, stars, activity, preview payload, and widget progress.
    This is the backbone for the mini-preview wall and the post-lesson analytics summary.
    """

    __tablename__ = "lesson_participant_states"
    __table_args__ = (
        UniqueConstraint("lesson_run_id", "session_id", name="uq_lesson_run_session"),
        Index("ix_lesson_participant_states_run", "lesson_run_id"),
        Index("ix_lesson_participant_states_session", "session_id"),
    )

    id = Column(Integer, primary_key=True, index=True)
    lesson_run_id = Column(Integer, ForeignKey("lesson_runs.id"), nullable=False)
    session_id = Column(Integer, ForeignKey("sessions.id"), nullable=False)
    current_scene_index = Column(Integer, default=0)
    highest_unlocked_scene_index = Column(Integer, default=0)
    stars_tenths = Column(Integer, default=0)
    activity_points = Column(Integer, default=0)
    preview_json = Column(Text, nullable=True)
    progress_json = Column(Text, nullable=True)
    progress_version = Column(Integer, default=0)
    last_event_at = Column(DateTime, default=datetime.utcnow)
    last_preview_at = Column(DateTime, nullable=True)
    is_guest = Column(Boolean, nullable=False, default=False)
    claimed_by_student_id = Column(Integer, ForeignKey("students.id"), nullable=True)

    lesson_run = relationship("LessonRun", back_populates="participants")
    session = relationship("Session", back_populates="lesson_participant_states")
    code_runs = relationship("CodeRun", back_populates="participant_state", cascade="all, delete-orphan")
    star_events = relationship("LessonStarEvent", back_populates="participant_state", cascade="all, delete-orphan")


class CodeRun(Base):
    """Stores one embedded Python execution attempt for Lesson Mode.

    Code runs are tied to a participant state so the teacher can later inspect what was executed,
    what output was produced, and what interpreter errors the student hit.
    """

    __tablename__ = "code_runs"
    __table_args__ = (
        Index("ix_code_runs_participant_created", "participant_state_id", "created_at"),
    )

    id = Column(Integer, primary_key=True, index=True)
    participant_state_id = Column(Integer, ForeignKey("lesson_participant_states.id"), nullable=False)
    scene_id = Column(Integer, ForeignKey("lesson_scenes.id"), nullable=True)
    source_code = Column(Text, nullable=False)
    status = Column(String, default="ok")
    exit_code = Column(Integer, nullable=True)
    stdout_text = Column(Text, nullable=True)
    stderr_text = Column(Text, nullable=True)
    friendly_error = Column(Text, nullable=True)
    duration_ms = Column(Integer, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    participant_state = relationship("LessonParticipantState", back_populates="code_runs")
    scene = relationship("LessonScene")


class LessonStarEvent(Base):
    """Append-only log of star changes for classroom audit and recap views.

    Star totals still live on LessonParticipantState for fast reads, while this table keeps the
    reason/source trail for manual rewards and automatic widget-completion bonuses.
    """

    __tablename__ = "lesson_star_events"
    __table_args__ = (
        Index("ix_lesson_star_events_participant_created", "participant_state_id", "created_at"),
    )

    id = Column(Integer, primary_key=True, index=True)
    participant_state_id = Column(Integer, ForeignKey("lesson_participant_states.id"), nullable=False)
    delta_tenths = Column(Integer, nullable=False, default=0)
    reason = Column(Text, nullable=True)
    source = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    participant_state = relationship("LessonParticipantState", back_populates="star_events")


# ===========================================================================
# Task bank (Session 19) — categorized OGE problem store, templates, ingest staging.
# Content stays in Task.task_spec_json; these tables hold the queryable axes and the
# ingestion pipeline's review queue. See shared/oge_taxonomy.py for the seeded topic tree.
# ===========================================================================


class ExamTrack(Base):
    """A study track that hosts numbered task families.

    Each track is one tab in the constructor: ОГЭ (15 numbers), ЕГЭ (27 numbers), or a school
    grade ("7 кл", "8 кл", …) with free-form task numbering. is_exam = True means the track has
    a fixed task count and number axis (the constructor renders a 1..task_count grid); is_exam =
    False means the track lists templates by topic instead. Seeded in migration 031.
    """

    __tablename__ = "exam_tracks"

    id = Column(Integer, primary_key=True)
    slug = Column(String(length=64), nullable=False, unique=True, index=True)
    title = Column(String(length=128), nullable=False)
    short_title = Column(String(length=32), nullable=False)
    task_count = Column(Integer, nullable=True)
    sort_order = Column(Integer, nullable=False, default=0, index=True)
    icon = Column(String(length=16), nullable=True)
    color = Column(String(length=16), nullable=True)
    is_exam = Column(Boolean, nullable=False, default=False)


class TaskTopic(Base):
    """A node in the informatics topic taxonomy (a self-referential tree).

    Kept as a tree (parent_id) so the taxonomy can deepen or be re-labelled by editing rows and
    re-running the seed — never an Alembic migration. exam_task_number links a topic to its
    fixed-track task slot (e.g. ОГЭ-4, ЕГЭ-13) when applicable; category nodes leave it NULL.
    track_id pins which exam_track the slot belongs to — needed once we have multiple tracks
    sharing task-number axes. oge_task_number is the pre-migration-031 alias and is kept until
    every reader has switched to exam_task_number.
    """

    __tablename__ = "task_topics"

    id = Column(Integer, primary_key=True, index=True)
    slug = Column(String, nullable=False, unique=True, index=True)
    title = Column(String, nullable=False)
    parent_id = Column(Integer, ForeignKey("task_topics.id"), nullable=True)
    track_id = Column(Integer, ForeignKey("exam_tracks.id"), nullable=True, index=True)
    exam_task_number = Column(Integer, nullable=True, index=True)
    oge_task_number = Column(Integer, nullable=True, index=True)  # deprecated alias of exam_task_number
    sort_order = Column(Integer, default=0)
    meta_json = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    # Adjacency-list tree: `children` is the collection side, `parent` (backref) the scalar side.
    # remote_side=[id] must sit on the parent backref so children resolves to the many side.
    children = relationship("TaskTopic", backref=backref("parent", remote_side=[id]))
    task_links = relationship("TaskTopicLink", back_populates="topic", cascade="all, delete-orphan")


class TaskTopicLink(Base):
    """Many-to-many between a Task and the topics it covers (one may be primary)."""

    __tablename__ = "task_topic_links"
    __table_args__ = (
        UniqueConstraint("task_id", "topic_id", name="uq_task_topic"),
        Index("ix_task_topic_links_topic", "topic_id"),
    )

    id = Column(Integer, primary_key=True, index=True)
    task_id = Column(Integer, ForeignKey("tasks.id"), nullable=False)
    topic_id = Column(Integer, ForeignKey("task_topics.id"), nullable=False)
    is_primary = Column(Boolean, default=False)

    task = relationship("Task", back_populates="topic_links")
    topic = relationship("TaskTopic", back_populates="task_links")


class TaskTemplate(Base):
    """A parameterized task recipe - toggling its params with a seed generates a Task variant.

    template_json holds the param schema + render recipe (schema_version "oge_template_v1").
    Generated variants are ordinary Task rows whose template_id points back here.
    """

    __tablename__ = "task_templates"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String, nullable=False)
    subject_id = Column(Integer, ForeignKey("subjects.id"), nullable=True)
    track_id = Column(Integer, ForeignKey("exam_tracks.id"), nullable=True, index=True)
    exam_task_number = Column(Integer, nullable=True, index=True)
    oge_task_number = Column(Integer, nullable=True, index=True)  # deprecated alias of exam_task_number
    difficulty = Column(String, nullable=True)
    widget_type = Column(String, nullable=True)
    base_topic_id = Column(Integer, ForeignKey("task_topics.id"), nullable=True)
    schema_version = Column(String, nullable=True)
    template_json = Column(Text, nullable=True)
    author_name = Column(String, nullable=True)
    status = Column(String, default="draft")
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    subject = relationship("Subject")

    base_topic = relationship("TaskTopic")
    variants = relationship("Task", back_populates="template")


class TaskDraft(Base):
    """Ingestion staging row — adapters write here, never directly to Task.

    A draft is reviewed (topics + difficulty confirmed) and then committed into a real Task, or
    rejected. content_hash collisions set dup_of_task_id so scraped/LLM noise never lands twice.
    """

    __tablename__ = "task_drafts"
    __table_args__ = (
        Index("ix_task_drafts_status", "status"),
        Index("ix_task_drafts_content_hash", "content_hash"),
    )

    id = Column(Integer, primary_key=True, index=True)
    source_kind = Column(String, nullable=False)   # scrape | pdf | docx | screenshot | manual
    source_ref = Column(String, nullable=True)     # url / filename / catalog id
    raw_blob = Column(LargeBinary, nullable=True)  # original image bytes, if any
    raw_text = Column(Text, nullable=True)         # extracted raw text, if any
    draft_json = Column(Text, nullable=True)       # CanonicalTaskDraft serialized for review/edit
    proposed_topic_slugs = Column(Text, nullable=True)  # JSON array of suggested topic slugs
    content_hash = Column(String, nullable=True)
    status = Column(String, default="new")         # new|needs_review|approved|rejected|committed|duplicate
    dup_of_task_id = Column(Integer, ForeignKey("tasks.id"), nullable=True)
    committed_task_id = Column(Integer, ForeignKey("tasks.id"), nullable=True)
    ingest_error = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


# ===========================================================================
# Auth (Session 20) — opaque bearer tokens for the role-aware web cabinets.
# We deliberately keep DB-backed opaque tokens (not JWT): it matches the project's
# existing session-row pattern, makes logout / "kick a student" a simple row delete,
# and needs no secret-key management. Validation lives in server/auth.py.
# ===========================================================================


class AuthToken(Base):
    """A bearer token tying a client to one identity (teacher or a specific student).

    subject_type is "teacher" or "student". For students, subject_id is the Student.id
    so every authenticated request resolves to a persistent roster identity. For teachers,
    teacher_id points to the Teacher.id and subject_id is NULL.
    expires_at lets stale tokens be rejected; revoking is just deleting the row.
    """

    __tablename__ = "auth_tokens"
    __table_args__ = (
        Index("ix_auth_tokens_subject", "subject_type", "subject_id"),
    )

    id = Column(Integer, primary_key=True, index=True)
    # [LOGIC-ANCHOR] token is the opaque secret the client sends as `Authorization: Bearer`.
    token = Column(String, nullable=False, unique=True, index=True)
    subject_type = Column(String, nullable=False)          # teacher | student
    subject_id = Column(Integer, nullable=True)            # Student.id for students; NULL for teachers
    teacher_id = Column(Integer, ForeignKey("teachers.id"), nullable=True)  # Teacher.id for teacher tokens
    created_at = Column(DateTime, default=datetime.utcnow)
    expires_at = Column(DateTime, nullable=True)
    last_used_at = Column(DateTime, nullable=True)


class TaskAttempt(Base):
    """One graded answer a student submitted to a bank task — the backbone of all statistics.

    Recorded server-side at grade time (see /bank/tasks/{id}/grade) against the student's persistent
    roster identity, so the student cabinet and the teacher dashboard both aggregate from one place.
    oge_task_number and topic_slug are denormalized from the task at write time so stats queries stay
    a single-table scan and survive later edits/deletes of the task. Every attempt is kept (retries
    included) — that history is what lets us tell "understood once" from "learned" over time.
    """

    __tablename__ = "task_attempts"
    __table_args__ = (
        Index("ix_task_attempts_student_created", "student_id", "created_at"),
        Index("ix_task_attempts_task", "task_id"),
    )

    id = Column(Integer, primary_key=True, index=True)
    student_id = Column(Integer, ForeignKey("students.id"), nullable=False, index=True)
    task_id = Column(Integer, ForeignKey("tasks.id"), nullable=True)
    lesson_run_id = Column(Integer, ForeignKey("lesson_runs.id"), nullable=True)
    scene_id = Column(Integer, nullable=True)
    track_id = Column(Integer, ForeignKey("exam_tracks.id"), nullable=True, index=True)  # denormalized from the task
    exam_task_number = Column(Integer, nullable=True, index=True) # denormalized from the task
    oge_task_number = Column(Integer, nullable=True, index=True)  # deprecated alias of exam_task_number
    topic_slug = Column(String, nullable=True, index=True)        # primary topic, denormalized
    answer_text = Column(Text, nullable=True)
    is_correct = Column(Boolean, nullable=False, default=False)
    stars_tenths = Column(Integer, nullable=False, default=0)
    # Scoring: populated at grade time (migration 021).
    attempt_number = Column(Integer, nullable=False, default=1)   # 1-based ordinal for (student,task)
    score_earned = Column(Float, nullable=False, default=0.0)     # post-penalty points
    star_available = Column(Boolean, nullable=False, default=False)  # server offered a flying star
    star_claimed = Column(Boolean, nullable=False, default=False)    # student collected the bonus
    created_at = Column(DateTime, default=datetime.utcnow, index=True)

    student = relationship("Student")
    task = relationship("Task")


class LessonScoreConfig(Base):
    """Teacher-defined scoring rules for a lesson run (or a reusable preset).

    intervals_json holds a JSON array of {min_score, grade} objects sorted descending by
    min_score, e.g. [{"min_score": 14, "grade": "5"}, {"min_score": 11, "grade": "4"}, ...].
    The grade returned for a student is the first entry whose min_score ≤ student total_score.
    """

    __tablename__ = "lesson_score_configs"
    __table_args__ = (
        Index("ix_lsc_teacher", "teacher_id"),
        Index("ix_lsc_lesson_run", "lesson_run_id"),
    )

    id = Column(Integer, primary_key=True, index=True)
    teacher_id = Column(Integer, ForeignKey("teachers.id"), nullable=True)
    lesson_run_id = Column(Integer, ForeignKey("lesson_runs.id"), nullable=True)
    name = Column(String, nullable=True)
    base_points_per_task = Column(Float, nullable=False, default=1.0)
    intervals_json = Column(Text, nullable=True)   # JSON: [{min_score, grade}] desc
    created_at = Column(DateTime, default=datetime.utcnow)


class UiLabel(Base):
    """One variant of a user-facing UI label, keyed by event and variant index.

    Filled once by the generator script (server/generate_labels.py) and read by the
    web client via GET /labels at boot. status="active" rows are the live bundle;
    "draft" rows are pending review; "retired" rows are kept for history/rollback.
    """

    __tablename__ = "ui_labels"
    __table_args__ = (
        Index("ix_ui_labels_key_status", "label_key", "status"),
        UniqueConstraint("label_key", "variant_idx", "status", name="uq_ui_labels_key_variant_status"),
    )

    id = Column(Integer, primary_key=True, index=True)
    label_key = Column(String, nullable=False, index=True)         # e.g. "task.correct.3"
    variant_idx = Column(Integer, nullable=False, default=0)       # 0..N-1
    text = Column(Text, nullable=False)
    status = Column(String, nullable=False, default="active")      # active | draft | retired
    model = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class UploadedImage(Base):
    """A teacher-uploaded image (screenshot, diagram) attached to lesson text blocks.

    Stored as raw bytes in SQLite; served via GET /uploads/image/{id}. The URL returned
    by POST /uploads/image points here so the board can reference images by ID.
    """

    __tablename__ = "uploaded_images"

    id = Column(Integer, primary_key=True, index=True)
    filename = Column(String, nullable=True)
    content_type = Column(String, default="image/png")
    data = Column(LargeBinary, nullable=False)
    # SHA-256 hex of `data`, set by seed_materials so re-runs dedupe by content. NULL on legacy
    # / uploaded images because filename uniqueness was the prior story; a backfill is not worth
    # the churn.
    content_hash = Column(String, nullable=True, index=True)
    created_at = Column(DateTime, default=datetime.utcnow)


class Message(Base):
    """A direct message between two teachers.

    Messages are private and only visible to the sender and recipient.
    read_at is NULL until the recipient opens the conversation.
    """

    __tablename__ = "messages"
    __table_args__ = (
        Index("ix_messages_from_teacher", "from_teacher_id"),
        Index("ix_messages_to_teacher", "to_teacher_id"),
        Index("ix_messages_created", "created_at"),
    )

    id = Column(Integer, primary_key=True, index=True)
    from_teacher_id = Column(Integer, ForeignKey("teachers.id"), nullable=False)
    to_teacher_id = Column(Integer, ForeignKey("teachers.id"), nullable=False)
    body = Column(Text, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
    read_at = Column(DateTime, nullable=True)

    from_teacher = relationship("Teacher", foreign_keys=[from_teacher_id], back_populates="sent_messages")
    to_teacher = relationship("Teacher", foreign_keys=[to_teacher_id], back_populates="received_messages")


class LessonShare(Base):
    """A lesson shared from one teacher to another.

    The recipient can copy the shared lesson into their own library.
    """

    __tablename__ = "lesson_shares"
    __table_args__ = (
        Index("ix_lesson_shares_from_teacher", "from_teacher_id"),
        Index("ix_lesson_shares_to_teacher", "to_teacher_id"),
    )

    id = Column(Integer, primary_key=True, index=True)
    lesson_id = Column(Integer, ForeignKey("lessons.id"), nullable=False)
    from_teacher_id = Column(Integer, ForeignKey("teachers.id"), nullable=False)
    to_teacher_id = Column(Integer, ForeignKey("teachers.id"), nullable=False)
    note = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    lesson = relationship("Lesson")
    from_teacher = relationship("Teacher", foreign_keys=[from_teacher_id], back_populates="sent_shares")
    to_teacher = relationship("Teacher", foreign_keys=[to_teacher_id], back_populates="received_shares")


class LessonSchedule(Base):
    """A recurring schedule entry for automatic lesson selection.

    Maps a weekday + lesson slot to a specific lesson and class.
    The start page uses this to show the teacher what lesson is coming up next.
    """

    __tablename__ = "lesson_schedule"
    __table_args__ = (
        Index("ix_lesson_schedule_teacher_weekday", "teacher_id", "weekday"),
        UniqueConstraint("teacher_id", "weekday", "lesson_number", "class_name", name="uq_schedule_slot"),
    )

    id = Column(Integer, primary_key=True, index=True)
    teacher_id = Column(Integer, ForeignKey("teachers.id"), nullable=False)
    lesson_id = Column(Integer, ForeignKey("lessons.id"), nullable=False)
    class_name = Column(String, nullable=False)
    weekday = Column(Integer, nullable=False)  # 0=Monday, 6=Sunday
    lesson_number = Column(Integer, nullable=False)  # 1-10 school lesson slot
    room = Column(String, nullable=True)  # classroom number, e.g., "4.21"
    active = Column(Boolean, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    lesson = relationship("Lesson")
    teacher = relationship("Teacher")


class Material(Base):
    __tablename__ = "materials"

    id = Column(Integer, primary_key=True, index=True)
    title = Column(String, nullable=False)
    grade = Column(String, nullable=True)
    description = Column(Text, nullable=True)
    source_info = Column(String, nullable=True)
    subject_id = Column(Integer, ForeignKey("subjects.id"), nullable=True)
    teacher_id = Column(Integer, ForeignKey("teachers.id"), nullable=False)
    is_shared = Column(Boolean, nullable=False, default=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    teacher = relationship("Teacher")
    subject = relationship("Subject")
    sections = relationship("MaterialSection", back_populates="material", cascade="all, delete-orphan")


class MaterialSection(Base):
    __tablename__ = "material_sections"
    __table_args__ = (
        Index("ix_material_sections_material", "material_id", "order_index"),
    )

    id = Column(Integer, primary_key=True, index=True)
    material_id = Column(Integer, ForeignKey("materials.id"), nullable=False)
    parent_id = Column(Integer, ForeignKey("material_sections.id"), nullable=True)
    number = Column(String, nullable=True)
    title = Column(String, nullable=False)
    order_index = Column(Integer, nullable=False, default=0)
    created_at = Column(DateTime, default=datetime.utcnow)

    material = relationship("Material", back_populates="sections")
    parent = relationship("MaterialSection", remote_side="MaterialSection.id", backref="children")
    chunks = relationship("MaterialChunk", back_populates="section", cascade="all, delete-orphan")


class MaterialChunk(Base):
    __tablename__ = "material_chunks"
    __table_args__ = (
        Index("ix_material_chunks_section", "section_id", "order_index"),
    )

    id = Column(Integer, primary_key=True, index=True)
    section_id = Column(Integer, ForeignKey("material_sections.id"), nullable=False)
    order_index = Column(Integer, nullable=False, default=0)
    chunk_type = Column(String, nullable=False)
    text_content = Column(Text, nullable=True)
    image_id = Column(Integer, ForeignKey("uploaded_images.id"), nullable=True)
    task_id = Column(Integer, ForeignKey("tasks.id"), nullable=True)
    caption = Column(String, nullable=True)
    meta_json = Column(Text, nullable=True)
    # Layout hint from the source book ("left" | "center" | "right") — used by the
    # "Вставить параграф" sidebar in the scene editor to drop each chunk into the same
    # column as in the printed page. NULL on legacy rows; UI defaults missing values to "left".
    layout_hint = Column(String(16), nullable=False, server_default="left", default="left")

    section = relationship("MaterialSection", back_populates="chunks")
    image = relationship("UploadedImage")
    task = relationship("Task")


class LessonRunBoardEvent(Base):
    __tablename__ = "lesson_run_board_events"
    __table_args__ = (Index("ix_board_events_run_seq", "lesson_run_id", "id"),)

    id = Column(Integer, primary_key=True)
    lesson_run_id = Column(Integer, ForeignKey("lesson_runs.id"), nullable=False)
    page_index = Column(Integer, nullable=False, default=0)
    event_type = Column(String, nullable=False)
    payload_json = Column(Text, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
