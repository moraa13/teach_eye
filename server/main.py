# [VIBE-CONTEXT]
# Role: FastAPI entry point for Teacher's Eye — auth, lessons, task bank, grading,
#       classroom control, admin monitoring, and data export.
# State: Session 23 — AI layer removed (no more Gemini/Anthropic). Feedback comes from
#        voice_pack.py (pre-written phrases) and deterministic grading via task_verify.py.
# Why: The platform runs entirely on rule-based logic — no external API dependencies for
#      core functionality. This makes it faster, cheaper, and fully offline-capable.

import base64
import csv
import io
import json
import math
import os
import random
import string
from contextlib import asynccontextmanager
from datetime import datetime, timedelta
from pathlib import Path

from alembic import command as alembic_command
from alembic.config import Config as AlembicConfig
from fastapi import Depends, FastAPI, HTTPException, Request, Response, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session as DBSession
from sqlalchemy import or_

from server.code_runner import run_python_code
from server.lesson_mode import (
    create_lesson_from_blueprint,
    dump_json,
    ensure_demo_lesson,
    load_json,
    materialize_scenes_from_board,
    serialize_code_run,
    serialize_lesson,
    serialize_participant,
    serialize_run,
    serialize_run_lesson,
    serialize_scene,
    sync_lesson_from_blueprint,
)
from server.models import (
    AuthToken,
    Base,
    CodeRun,
    Lesson,
    LessonParticipantState,
    LessonRun,
    LessonScene,
    LessonScoreConfig,
    LessonStarEvent,
    LessonWidget,
    LessonSchedule,
    SessionLocal,
    Session as SessionModel,
    Student,
    Submission,
    Subject,
    Task,
    TaskAttempt,
    TaskDraft,
    TaskTopic,
    TaskTopicLink,
    Teacher,
    TeacherSettings,
    UiLabel,
    UploadedImage,
    engine,
)
from server import task_bank
from server import template_engine
from server.auth import (
    Identity,
    bearer_token,
    current_identity,
    generate_pin,
    hash_secret,
    issue_token,
    optional_identity,
    require_admin,
    require_student,
    require_teacher,
    revoke_token,
    verify_secret,
)
from server.ingestion import commit_draft, get_adapter, ingest, reject_draft
from shared.config import (
    ALL_CLASSES,
    SESSION_DURATION_SECONDS,
    TASK_SOURCE_PREFIX,
    check_admin_password,
    class_display_code,
)

# A student is considered online if their last_seen is within this window.
_ONLINE_THRESHOLD_SECONDS = 90

# ---------------------------------------------------------------------------
# In-memory session config — teacher sets duration before students log in.
# Resets to the default when the server restarts (intentional for per-day control).
# ---------------------------------------------------------------------------

# [LOGIC-ANCHOR] This is the single source of truth for the NEXT session's duration.
# Past sessions are unaffected because duration_seconds is baked in at login time.
_session_config: dict = {
    "duration_seconds": SESSION_DURATION_SECONDS,
}

# ponytail: process-local only; use shared storage if multiple API workers need one counter.
_student_login_failures: dict[tuple[int, str], tuple[int, datetime]] = {}
_STUDENT_LOGIN_MAX_ATTEMPTS = 5
_STUDENT_LOGIN_WINDOW = timedelta(minutes=5)
_STUDENT_LOGIN_BLOCK = timedelta(minutes=5)
_STUDENT_LOGIN_ERROR = "Неверные данные входа"
_STUDENT_LOGIN_BLOCK_ERROR = "Слишком много попыток. Попробуйте позже"


def _student_login_key(student_id: int, request: Request) -> tuple[int, str]:
    host = request.client.host if request.client else ""
    return (student_id, host)


def _raise_student_login_failure(key: tuple[int, str]) -> None:
    now = datetime.utcnow()
    count, expires_at = _student_login_failures.get(key, (0, now + _STUDENT_LOGIN_WINDOW))
    if expires_at <= now:
        count, expires_at = 0, now + _STUDENT_LOGIN_WINDOW
    count += 1
    if count >= _STUDENT_LOGIN_MAX_ATTEMPTS:
        _student_login_failures[key] = (count, now + _STUDENT_LOGIN_BLOCK)
        raise HTTPException(status_code=429, detail=_STUDENT_LOGIN_BLOCK_ERROR)
    _student_login_failures[key] = (count, expires_at)
    raise HTTPException(status_code=401, detail=_STUDENT_LOGIN_ERROR)


def _check_student_login_block(key: tuple[int, str]) -> None:
    now = datetime.utcnow()
    entry = _student_login_failures.get(key)
    if not entry:
        return
    count, expires_at = entry
    if expires_at <= now:
        _student_login_failures.pop(key, None)
        return
    if count >= _STUDENT_LOGIN_MAX_ATTEMPTS:
        raise HTTPException(status_code=429, detail=_STUDENT_LOGIN_BLOCK_ERROR)


def _reset_student_login_failures(key: tuple[int, str]) -> None:
    _student_login_failures.pop(key, None)


# ---------------------------------------------------------------------------
# Lifespan — DB bootstrap via Alembic
# ---------------------------------------------------------------------------

def _run_migrations() -> None:
    """Runs all pending Alembic migrations against the live database.

    This replaces the former _add_column_if_missing hack with proper versioned
    migrations. The alembic.ini must exist at the project root.
    Skipped in test mode (TEACHEYE_TEST_MODE=1).
    """
    import os
    if os.environ.get("TEACHEYE_TEST_MODE") == "1":
        return
    # [LOGIC-ANCHOR] alembic upgrade head is idempotent — safe to call on every startup.
    # New installs get all tables created by migration 001; existing DBs get only the
    # missing columns added by migration 002 (and any future revisions).
    try:
        cfg = AlembicConfig("alembic.ini")
        alembic_command.upgrade(cfg, "head")
    except Exception as exc:
        # Fallback: if alembic.ini is missing (e.g. running from a packaged exe),
        # ensure tables exist via create_all so the app still starts.
        print(f"[migrations] Alembic unavailable ({exc}), falling back to create_all.")
        Base.metadata.create_all(bind=engine)


@asynccontextmanager
async def lifespan(app: FastAPI):
    _run_migrations()
    yield


app = FastAPI(title="Teacher's Eye API", version="0.4.0", lifespan=lifespan)

# Production is same-origin via the frontend proxy; dev uses Vite on localhost.
_extra_origins = [
    o.strip()
    for o in os.environ.get("TEACHEYE_ALLOWED_ORIGINS", "").split(",")
    if o.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5300",
        "http://127.0.0.1:5300",
        *_extra_origins,
    ],
    allow_origin_regex=r"https?://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# ---------------------------------------------------------------------------
# Dependency
# ---------------------------------------------------------------------------

def get_db():
    """Yields a SQLAlchemy session and guarantees cleanup even on exception."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


from server.materials import router as materials_router
app.include_router(materials_router)

from server.live_board import router as board_router
app.include_router(board_router)

from server.parsed_books import router as parsed_books_router
app.include_router(parsed_books_router)


# ---------------------------------------------------------------------------
# Request / Response schemas
# ---------------------------------------------------------------------------

class LoginRequest(BaseModel):
    student_name: str
    class_name: str = ""


class SessionEndRequest(BaseModel):
    session_id: int


class PingRequest(BaseModel):
    session_id: int


class SubmissionRequest(BaseModel):
    session_id: int
    task_id: int | None = None
    solution_text: str


class TaskUploadRequest(BaseModel):
    title: str
    task_type: str = ""
    image_b64: str        # base64-encoded PNG from the teacher panel
    solution_code: str = ""


class TaskBatchItemRequest(BaseModel):
    image_b64: str
    task_type: str = ""


class TaskBatchRequest(BaseModel):
    """Several screenshots at once; titles are {A|B|C}<id> from vision + catalog source."""

    source: str = Field(..., description="reshu_oge | kege | fipi")
    items: list[TaskBatchItemRequest] = Field(..., min_length=1, max_length=50)
    solution_code: str = ""


class SessionConfigRequest(BaseModel):
    duration_seconds: int


class LessonWidgetRequest(BaseModel):
    widget_type: str
    title: str = ""
    order_index: int = 0
    layout: dict = Field(default_factory=dict)
    config: dict = Field(default_factory=dict)


class LessonSceneRequest(BaseModel):
    title: str
    scene_type: str = "board"
    order_index: int = 0
    layout: dict = Field(default_factory=dict)
    notes_text: str = ""
    widgets: list[LessonWidgetRequest] = Field(default_factory=list)


class LessonCreateRequest(BaseModel):
    title: str
    subject_id: int | None = None
    grade_band: str = ""
    topic: str = ""
    level: str = ""
    author_name: str = ""
    summary: str = ""
    tags: list[str] = Field(default_factory=list)
    status: str = "draft"
    is_template: bool = True
    scenes: list[LessonSceneRequest] = Field(default_factory=list)


class LessonRunCreateRequest(BaseModel):
    lesson_id: int
    class_name: str = ""


class LessonRunJoinRequest(BaseModel):
    student_name: str = ""
    class_name: str = ""


class LessonRunAdvanceRequest(BaseModel):
    scene_index: int | None = None


class LessonRunCommentRequest(BaseModel):
    text: str | None = None


class ClaimGuestProgressRequest(BaseModel):
    target_student_id: int


class InjectWidgetRequest(BaseModel):
    task_id: int


class LessonParticipantNavigateRequest(BaseModel):
    scene_index: int


class LessonParticipantPreviewRequest(BaseModel):
    preview: dict = Field(default_factory=dict)


class LessonParticipantStarsRequest(BaseModel):
    delta_tenths: int = 1
    reason: str = ""


class LessonWidgetStateRequest(BaseModel):
    scene_id: int
    widget_id: int
    state: dict = Field(default_factory=dict)
    preview: dict | None = None
    activity_delta: int = 0
    expected_progress_version: int | None = None


class CodeRunRequest(BaseModel):
    lesson_run_id: int
    session_id: int
    scene_id: int | None = None
    source_code: str


# ── Task bank (Session 19) ─────────────────────────────────────────────────

class IngestManualRequest(BaseModel):
    title: str | None = None
    oge_task_number: int | None = None
    difficulty: str | None = None
    topic_slugs: list[str] = Field(default_factory=list)
    stem: str = ""
    question: str = ""
    answer_format: str | None = None
    canonical_answer: str | None = None
    verify_kind: str = "none"
    verify_meta: dict = Field(default_factory=dict)
    payload: dict = Field(default_factory=dict)
    source_ref: str | None = None


class DraftCommitRequest(BaseModel):
    # Reviewer edits applied over the staged draft before it becomes a Task.
    overrides: dict = Field(default_factory=dict)


class BankGradeRequest(BaseModel):
    answer: str
    # When a student grades inside a live lesson, these let the server persist the attempt
    # against their roster identity. Both optional so the legacy/anonymous path still works.
    lesson_run_id: int | None = None
    scene_id: int | None = None


class PhraseBankSaveRequest(BaseModel):
    bank: dict = Field(default_factory=dict)


class TemplatePreviewRequest(BaseModel):
    slot_values: dict = Field(default_factory=dict)
    extra_text: str = ""


class TemplateGenerateRequest(BaseModel):
    slot_values: dict = Field(default_factory=dict)
    extra_text: str = ""
    lesson_id: int | None = None  # if set, also adds the generated task to this lesson


# ── Auth & roster (Session 20) ─────────────────────────────────────────────

class TeacherLoginRequest(BaseModel):
    name: str
    password: str


class TeacherRegisterRequest(BaseModel):
    name: str
    password: str


class StudentLoginRequest(BaseModel):
    student_id: int
    pin: str


class StudentCreateRequest(BaseModel):
    name: str
    class_name: str


class StudentUpdateRequest(BaseModel):
    name: str | None = None
    class_name: str | None = None


class RosterImportItem(BaseModel):
    name: str
    class_name: str


class RosterImportRequest(BaseModel):
    students: list[RosterImportItem] = Field(default_factory=list)


# ---------------------------------------------------------------------------
# Background tasks
# ---------------------------------------------------------------------------

# ---------------------------------------------------------------------------
# Lesson-run access code helpers
# ---------------------------------------------------------------------------

# Unambiguous chars — excludes O, 0, I, 1, S, 5 to avoid misreading.
_ACCESS_CODE_CHARS = "ABCDEFGHJKLMNPQRTUVWXYZ2346789"


def _gen_access_code(db: DBSession) -> str:
    """Generates a unique 6-char alphanumeric code for a lesson run.

    Skips any code already used by an active run so students are never routed
    to the wrong classroom.
    """
    for _ in range(40):
        code = "".join(random.choices(_ACCESS_CODE_CHARS, k=6))
        clash = (
            db.query(LessonRun)
            .filter(LessonRun.access_code == code, LessonRun.status == "active")
            .first()
        )
        if not clash:
            return code
    return "".join(random.choices(_ACCESS_CODE_CHARS, k=8))


# ---------------------------------------------------------------------------
# Session-code helpers
# ---------------------------------------------------------------------------

def _next_class_student_number(class_name: str, db: DBSession) -> int:
    """Returns the next sequential login number for a student in their class.

    Numbers run 1, 2, 3 … in order of login for active sessions started today in the
    same class. Ended or terminated sessions from earlier today do NOT free their slot —
    the number is tied to the person who logged in, not a reusable slot.
    """
    # [LOGIC-ANCHOR] Count all sessions (any status) started today for this class so numbers
    # stay stable even after a session ends — prevents number re-use within one school day.
    today_start = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    count = (
        db.query(SessionModel)
        .join(Student, SessionModel.student_id == Student.id)
        .filter(
            Student.class_name == class_name,
            SessionModel.start_time >= today_start,
        )
        .count()
    )
    return count + 1  # 1-based; called before the new session is inserted


def _get_lesson_or_404(lesson_id: int, db: DBSession) -> Lesson:
    """Loads a lesson or raises a clean 404 for Lesson Mode routes."""
    lesson = db.query(Lesson).filter(Lesson.id == lesson_id).first()
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found")
    return lesson


def _get_lesson_for_teacher(lesson_id: int, teacher_id: int, db: DBSession) -> Lesson:
    """Loads a lesson and verifies it belongs to the given teacher."""
    lesson = db.query(Lesson).filter(Lesson.id == lesson_id, Lesson.teacher_id == teacher_id).first()
    if not lesson:
        raise HTTPException(status_code=404, detail="Lesson not found")
    return lesson


def _get_lesson_run_or_404(lesson_run_id: int, db: DBSession) -> LessonRun:
    """Loads a live lesson run or fails fast for teacher/student runtime calls."""
    run = db.query(LessonRun).filter(LessonRun.id == lesson_run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Lesson run not found")
    return run


def _get_participant_state_or_404(lesson_run_id: int, session_id: int, db: DBSession) -> LessonParticipantState:
    """Loads one student's runtime state inside a live lesson run."""
    participant = (
        db.query(LessonParticipantState)
        .filter(
            LessonParticipantState.lesson_run_id == lesson_run_id,
            LessonParticipantState.session_id == session_id,
        )
        .first()
    )
    if not participant:
        raise HTTPException(status_code=404, detail="Lesson participant state not found")
    return participant


def _lesson_scene_count(lesson: Lesson) -> int:
    """Returns the number of scenes currently authored for the lesson."""
    return len(lesson.scenes or [])


def _run_scene_count(run: LessonRun) -> int:
    """Returns the number of scenes frozen into the live run snapshot."""
    return len(serialize_run_lesson(run).get("scenes", []))


def _find_scene_payload(run: LessonRun, scene_id: int) -> dict:
    """Looks up a scene inside the run snapshot so active lessons survive template edits."""
    lesson_payload = serialize_run_lesson(run)
    for scene in lesson_payload.get("scenes", []):
        if scene.get("id") == scene_id:
            return scene
    raise HTTPException(status_code=404, detail="Scene not found in this lesson")


def _find_widget_payload(scene_payload: dict, widget_id: int) -> dict:
    """Loads one widget from the frozen scene payload used by the live classroom run."""
    for widget in scene_payload.get("widgets", []):
        if widget.get("id") == widget_id:
            return widget
    raise HTTPException(status_code=404, detail="Widget not found in this scene")


def _current_scene_payload(run: LessonRun, participant: LessonParticipantState | None = None) -> dict:
    """Returns the scene payload currently relevant to the teacher or selected participant."""
    lesson_payload = serialize_run_lesson(run)
    scene_index = participant.current_scene_index if participant else run.current_scene_index
    scenes = lesson_payload.get("scenes", [])
    if not (0 <= scene_index < len(scenes)):
        raise HTTPException(status_code=404, detail="Scene not found in this lesson")
    return scenes[scene_index]


def _record_star_event(
    db: DBSession,
    participant: LessonParticipantState,
    delta_tenths: int,
    source: str,
    reason: str = "",
) -> None:
    """Stores an audit trail entry for any star delta applied during the lesson runtime."""
    if delta_tenths == 0:
        return
    db.add(
        LessonStarEvent(
            participant_state_id=participant.id,
            delta_tenths=delta_tenths,
            source=source,
            reason=reason,
        )
    )


# ---------------------------------------------------------------------------
# Core routes
# ---------------------------------------------------------------------------

@app.get("/health")
def health_check():
    """Quick liveness probe — returns immediately without touching the DB."""
    return {"status": "alive"}


# ---------------------------------------------------------------------------
# Session configuration endpoints (teacher-facing)
# ---------------------------------------------------------------------------

@app.get("/config/session_duration")
def get_session_duration():
    """Returns the duration that will be applied to the NEXT student login."""
    return {"duration_seconds": _session_config["duration_seconds"]}


@app.post("/config/session_duration")
def set_session_duration(payload: SessionConfigRequest):
    """Sets the duration for upcoming sessions. Does not affect sessions already in progress.

    The teacher calls this from the Teacher Panel before students start logging in.
    Valid range: 5 – 180 minutes.
    """
    mins = payload.duration_seconds // 60
    if not (5 <= mins <= 180):
        raise HTTPException(status_code=400, detail="Duration must be between 5 and 180 minutes.")
    # [LOGIC-ANCHOR] Only _session_config is mutated — existing Session rows are untouched.
    _session_config["duration_seconds"] = payload.duration_seconds
    return {"duration_seconds": payload.duration_seconds, "minutes": mins}


@app.post("/login", status_code=201)
def login(payload: LoginRequest, db: DBSession = Depends(get_db)):
    """Opens a new 50-minute session for the given student.

    Identity is (name, class_name) so two students with the same ФИО in different
    classes get separate Student records. The session_code is the student's sequential
    login number within their class for the current school day (1, 2, 3 …).
    """
    # [LOGIC-ANCHOR] Upsert by (name, class_name) so duplicate ФИО across classes coexist safely.
    class_name = payload.class_name.strip().upper()
    student = (
        db.query(Student)
        .filter(Student.name == payload.student_name, Student.class_name == class_name)
        .first()
    )
    if not student:
        student = Student(name=payload.student_name, class_name=class_name)
        db.add(student)
        db.commit()
        db.refresh(student)

    # Stamp last_seen immediately on login so the dashboard shows them online right away.
    student.last_seen = datetime.utcnow()

    # [LOGIC-ANCHOR] Number is assigned before the session row is written so the count doesn't
    # include the new session itself — student 1 gets 1, student 2 gets 2, etc.
    code = _next_class_student_number(class_name, db)
    # [LOGIC-ANCHOR] Bake the current configured duration into the session so that changing
    # the config mid-lesson does not affect timers already running on student screens.
    duration = _session_config["duration_seconds"]
    new_session = SessionModel(student_id=student.id, session_code=code, duration_seconds=duration)
    db.add(new_session)
    db.commit()
    db.refresh(new_session)

    display = class_display_code(class_name, code)
    return {
        "student_id": student.id,
        "session_id": new_session.id,
        "class_name": class_name,
        "session_code": new_session.session_code,
        "session_display_code": display,
        "duration_seconds": new_session.duration_seconds,
        "start_time": new_session.start_time.isoformat(),
    }


@app.post("/ping")
def ping(payload: PingRequest, db: DBSession = Depends(get_db)):
    """Heartbeat endpoint — called by the client every 30 seconds to signal the student is alive.

    Updates last_seen on the Student record so the admin dashboard can distinguish
    online students from those who lost connection or closed the app.
    """
    session = db.query(SessionModel).filter(SessionModel.id == payload.session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    # [LOGIC-ANCHOR] Writing last_seen here (not on the Session) means all sessions for the
    # same student share a single freshness signal — simpler for the dashboard query.
    student = db.query(Student).filter(Student.id == session.student_id).first()
    if student:
        student.last_seen = datetime.utcnow()
        db.commit()

    return {"ok": True}


@app.post("/sessions/end")
def end_session(payload: SessionEndRequest, db: DBSession = Depends(get_db)):
    """Closes an active session — sets end_time and transitions status to 'ended'."""
    session = db.query(SessionModel).filter(SessionModel.id == payload.session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    # [LOGIC-ANCHOR] This write is the canonical close of the focus window on the server side.
    session.end_time = datetime.utcnow()
    session.status = "ended"
    db.commit()

    return {"session_id": session.id, "status": "ended"}


# ---------------------------------------------------------------------------
# Auth — role-aware web cabinets (Session 20)
#
# Roster + PIN model: the teacher logs in with the shared admin password; students are
# pre-created by the teacher (see /teacher/students below) and log in by picking themselves
# from their class roster and typing their PIN. Identity is carried by an opaque bearer token.
# ---------------------------------------------------------------------------

def _identity_profile(identity: Identity) -> dict:
    """Client-facing profile for the current identity (used by login responses and /auth/me)."""
    return {
        "role": identity.subject_type,
        "student_id": identity.subject_id,
        "teacher_id": identity.teacher_id,
        "name": identity.name,
        "class_name": identity.class_name,
        "is_admin": identity.is_admin,
    }


@app.post("/auth/teacher/login", status_code=201)
def teacher_login(payload: TeacherLoginRequest, db: DBSession = Depends(get_db)):
    """Validates teacher name+password and returns a teacher bearer token."""
    from server.auth import login_teacher
    result = login_teacher(db, payload.name, payload.password)
    if not result:
        raise HTTPException(status_code=401, detail="Неверное имя или пароль")
    token, identity = result
    return {
        "token": token,
        "profile": {
            "role": "teacher",
            "student_id": None,
            "teacher_id": identity.teacher_id,
            "name": identity.name,
            "class_name": "",
            "is_admin": identity.is_admin,
        },
    }


@app.post("/auth/teacher/register", status_code=201)
def teacher_register(payload: TeacherRegisterRequest, db: DBSession = Depends(get_db)):
    """Creates a new teacher account and returns a bearer token."""
    from server.auth import hash_secret, issue_token

    # Check if name already exists (case-insensitive)
    existing = db.query(Teacher).filter(Teacher.name.ilike(payload.name.strip())).first()
    if existing:
        raise HTTPException(status_code=409, detail="Учитель с таким именем уже существует")

    # Hash password
    password_hash, password_salt = hash_secret(payload.password)

    # Create teacher
    teacher = Teacher(
        name=payload.name.strip(),
        password_hash=password_hash,
        password_salt=password_salt,
        is_admin=False,
        created_at=datetime.utcnow(),
    )
    db.add(teacher)
    db.flush()

    # Issue token
    token = issue_token(db, "teacher", None, teacher_id=teacher.id)

    return {
        "token": token,
        "profile": {
            "role": "teacher",
            "student_id": None,
            "teacher_id": teacher.id,
            "name": teacher.name,
            "class_name": "",
            "is_admin": False,
        },
    }


@app.post("/auth/student/login", status_code=201)
def student_login(payload: StudentLoginRequest, request: Request, db: DBSession = Depends(get_db)):
    """Validates a roster student's PIN and returns a student bearer token bound to their id."""
    login_key = _student_login_key(payload.student_id, request)
    _check_student_login_block(login_key)

    student = db.query(Student).filter(Student.id == payload.student_id).first()
    if not student:
        _raise_student_login_failure(login_key)
        raise HTTPException(status_code=404, detail="Ученик не найден")
    if not verify_secret(payload.pin, student.pin_hash, student.pin_salt):
        _raise_student_login_failure(login_key)
        raise HTTPException(status_code=401, detail="Неверный PIN")

    # Stamp last_seen so the teacher dashboard shows them active right after login.
    _reset_student_login_failures(login_key)
    student.last_seen = datetime.utcnow()
    db.commit()

    token = issue_token(db, "student", student.id)
    return {
        "token": token,
        "profile": {
            "role": "student",
            "student_id": student.id,
            "name": student.name,
            "class_name": student.class_name,
        },
    }


@app.post("/auth/logout")
def logout(token: str | None = Depends(bearer_token), db: DBSession = Depends(get_db)):
    """Revokes the caller's bearer token. Idempotent — an unknown/absent token is a no-op."""
    if token:
        revoke_token(db, token)
    return {"ok": True}


@app.get("/auth/me")
def auth_me(identity: Identity = Depends(current_identity)):
    """Returns the current identity's profile, or 401 if the token is missing/expired."""
    return _identity_profile(identity)


# ---------------------------------------------------------------------------
# Teacher profile & settings
# ---------------------------------------------------------------------------


class TeacherProfileUpdate(BaseModel):
    name: str | None = None
    email: str | None = None


class TeacherPasswordChange(BaseModel):
    current_password: str
    new_password: str


class TeacherSettingsUpdate(BaseModel):
    default_lesson_duration: int | None = None
    classes: list[str] | None = None
    subject: str | None = None


@app.get("/teacher/profile")
def get_teacher_profile(
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Returns the teacher's profile (name, email, avatar)."""
    t = db.query(Teacher).filter(Teacher.id == teacher.teacher_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Учитель не найден")
    return {
        "id": t.id,
        "name": t.name,
        "email": t.email or "",
        "avatar_url": t.avatar_url or "",
        "is_admin": t.is_admin,
        "created_at": t.created_at.isoformat() if t.created_at else None,
    }


@app.put("/teacher/profile")
def update_teacher_profile(
    payload: TeacherProfileUpdate,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Updates the teacher's profile (name, email)."""
    t = db.query(Teacher).filter(Teacher.id == teacher.teacher_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Учитель не найден")

    if payload.name is not None and payload.name.strip():
        # Check if new name conflicts with existing teacher
        existing = db.query(Teacher).filter(
            Teacher.id != t.id,
            Teacher.name.ilike(payload.name.strip())
        ).first()
        if existing:
            raise HTTPException(status_code=409, detail="Имя уже занято")
        t.name = payload.name.strip()

    if payload.email is not None:
        t.email = payload.email.strip() if payload.email.strip() else None

    db.commit()
    return {"ok": True}


@app.post("/teacher/change-password")
def change_teacher_password(
    payload: TeacherPasswordChange,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Changes the teacher's password after verifying the current one."""
    from server.auth import hash_secret, verify_secret

    t = db.query(Teacher).filter(Teacher.id == teacher.teacher_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Учитель не найден")

    if not verify_secret(payload.current_password, t.password_hash, t.password_salt):
        raise HTTPException(status_code=401, detail="Неверный текущий пароль")

    if len(payload.new_password) < 6:
        raise HTTPException(status_code=400, detail="Пароль должен быть не короче 6 символов")

    password_hash, password_salt = hash_secret(payload.new_password)
    t.password_hash = password_hash
    t.password_salt = password_salt
    db.commit()
    return {"ok": True}


@app.get("/teacher/settings")
def get_teacher_settings(
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Returns the teacher's settings (default duration, classes, subject)."""
    settings = db.query(TeacherSettings).filter(TeacherSettings.teacher_id == teacher.teacher_id).first()
    if not settings:
        # Return defaults if no settings saved yet
        return {
            "default_lesson_duration": 45,
            "classes": [],
            "subject": "Информатика",
        }
    return {
        "default_lesson_duration": settings.default_lesson_duration,
        "classes": load_json(settings.classes_json, []),
        "subject": settings.subject or "Информатика",
    }


@app.put("/teacher/settings")
def update_teacher_settings(
    payload: TeacherSettingsUpdate,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Updates the teacher's settings."""
    settings = db.query(TeacherSettings).filter(TeacherSettings.teacher_id == teacher.teacher_id).first()
    if not settings:
        # Create settings if they don't exist
        settings = TeacherSettings(teacher_id=teacher.teacher_id)
        db.add(settings)

    if payload.default_lesson_duration is not None:
        if not (5 <= payload.default_lesson_duration <= 180):
            raise HTTPException(status_code=400, detail="Длительность должна быть от 5 до 180 минут")
        settings.default_lesson_duration = payload.default_lesson_duration

    if payload.classes is not None:
        settings.classes_json = dump_json(payload.classes)

    if payload.subject is not None:
        settings.subject = payload.subject

    db.commit()
    return {
        "default_lesson_duration": settings.default_lesson_duration,
        "classes": load_json(settings.classes_json, []),
        "subject": settings.subject or "Информатика",
    }


# ---------------------------------------------------------------------------
# Subjects
# ---------------------------------------------------------------------------


class SubjectCreate(BaseModel):
    name: str
    task_number_label: str = "№ задания"


@app.get("/subjects")
def list_subjects(db: DBSession = Depends(get_db)):
    """Returns all subjects (informatics, math, physics, etc.)."""
    subjects = db.query(Subject).order_by(Subject.name).all()
    return [
        {
            "id": s.id,
            "name": s.name,
            "task_number_label": s.task_number_label or "№ задания",
        }
        for s in subjects
    ]


@app.post("/subjects", status_code=201)
def create_subject(
    payload: SubjectCreate,
    teacher: Identity = Depends(require_admin),
    db: DBSession = Depends(get_db),
):
    """Creates a new subject. Admin only."""
    existing = db.query(Subject).filter(Subject.name == payload.name.strip()).first()
    if existing:
        raise HTTPException(status_code=409, detail="Предмет уже существует")

    subject = Subject(
        name=payload.name.strip(),
        task_number_label=payload.task_number_label.strip() or "№ задания",
    )
    db.add(subject)
    db.commit()
    db.refresh(subject)
    return {"id": subject.id, "name": subject.name, "task_number_label": subject.task_number_label}


@app.get("/classes")
def list_classes():
    """Public list of class names for the student-login class picker (from the roster config)."""
    return {"classes": ALL_CLASSES}


@app.get("/roster/{class_name}")
def public_roster(class_name: str, db: DBSession = Depends(get_db)):
    """Public name picker for student login: ids + names of students in a class who have a PIN.

    Only id + name are exposed, and only students the teacher has issued a PIN to appear — so the
    picker doubles as an "activated" filter and never lists a student who cannot yet log in.
    """
    norm = class_name.strip().upper()
    students = (
        db.query(Student)
        .filter(Student.class_name == norm, Student.pin_hash.isnot(None))
        .order_by(Student.name)
        .all()
    )
    return {"class_name": norm, "students": [{"id": s.id, "name": s.name} for s in students]}


# ---------------------------------------------------------------------------
# Teacher — roster management (Session 20)
#
# The teacher owns the student list: students are created here and activated by issuing a PIN
# (the only moment the raw PIN is ever visible). All routes are teacher-gated.
# ---------------------------------------------------------------------------

def _teacher_student_view(s: Student) -> dict:
    """Roster row for the teacher UI — exposes PIN *status* (has_pin) but never the PIN itself."""
    return {
        "id": s.id,
        "name": s.name,
        "class_name": s.class_name,
        "has_pin": bool(s.pin_hash),
        "last_seen": s.last_seen.isoformat() if s.last_seen else None,
        "created_at": s.created_at.isoformat() if s.created_at else None,
    }


@app.get("/teacher/students")
def teacher_list_students(
    class_name: str | None = None,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Roster list, optionally filtered to one class, ordered by class then name."""
    query = db.query(Student).filter(Student.teacher_id == _teacher.teacher_id)
    if class_name:
        query = query.filter(Student.class_name == class_name.strip().upper())
    students = query.order_by(Student.class_name, Student.name).all()
    return [_teacher_student_view(s) for s in students]


@app.post("/teacher/students", status_code=201)
def teacher_create_student(
    payload: StudentCreateRequest,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Adds one student to the roster. (name, class) must be unique — same as the login identity."""
    name = payload.name.strip()
    class_name = payload.class_name.strip().upper()
    if not name:
        raise HTTPException(status_code=400, detail="Имя обязательно")
    existing = (
        db.query(Student)
        .filter(
            Student.name == name,
            Student.class_name == class_name,
            Student.teacher_id == _teacher.teacher_id,
        )
        .first()
    )
    if existing:
        raise HTTPException(status_code=409, detail="Такой ученик уже есть в этом классе")
    student = Student(name=name, class_name=class_name, teacher_id=_teacher.teacher_id)
    db.add(student)
    db.commit()
    db.refresh(student)
    return _teacher_student_view(student)


@app.patch("/teacher/students/{student_id}")
def teacher_update_student(
    student_id: int,
    payload: StudentUpdateRequest,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Renames or reassigns a student's class."""
    student = (
        db.query(Student)
        .filter(Student.id == student_id, Student.teacher_id == _teacher.teacher_id)
        .first()
    )
    if not student:
        raise HTTPException(status_code=404, detail="Ученик не найден")
    if payload.name is not None:
        student.name = payload.name.strip()
    if payload.class_name is not None:
        student.class_name = payload.class_name.strip().upper()
    db.commit()
    db.refresh(student)
    return _teacher_student_view(student)


@app.delete("/teacher/students/{student_id}")
def teacher_delete_student(
    student_id: int,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Removes a student from the roster and revokes any tokens they hold.

    Past sessions/submissions are left intact as historical record (they no longer surface in the
    roster). Deleting is a roster action, not a data purge.
    """
    student = (
        db.query(Student)
        .filter(Student.id == student_id, Student.teacher_id == _teacher.teacher_id)
        .first()
    )
    if not student:
        raise HTTPException(status_code=404, detail="Ученик не найден")
    db.query(AuthToken).filter(
        AuthToken.subject_type == "student", AuthToken.subject_id == student_id
    ).delete()
    db.delete(student)
    db.commit()
    return {"ok": True, "deleted": student_id}


@app.post("/teacher/students/{student_id}/pin", status_code=201)
def teacher_set_pin(
    student_id: int,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """(Re)issues a random PIN for a student and returns it ONCE — the teacher must relay it now.

    The raw PIN is never persisted; only its salted hash. Re-issuing invalidates the old PIN.
    """
    student = (
        db.query(Student)
        .filter(Student.id == student_id, Student.teacher_id == _teacher.teacher_id)
        .first()
    )
    if not student:
        raise HTTPException(status_code=404, detail="Ученик не найден")
    pin = generate_pin()
    student.pin_hash, student.pin_salt = hash_secret(pin)
    db.commit()
    return {"student_id": student.id, "name": student.name, "pin": pin}


@app.post("/teacher/students/import", status_code=201)
def teacher_import_students(
    payload: RosterImportRequest,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Bulk-adds students from a pasted list. Duplicates (by name+class) are skipped, not errored."""
    created = 0
    skipped = 0
    for item in payload.students:
        name = item.name.strip()
        class_name = item.class_name.strip().upper()
        if not name:
            skipped += 1
            continue
        exists = (
            db.query(Student)
            .filter(
                Student.name == name,
                Student.class_name == class_name,
                Student.teacher_id == _teacher.teacher_id,
            )
            .first()
        )
        if exists:
            skipped += 1
            continue
        db.add(Student(name=name, class_name=class_name, teacher_id=_teacher.teacher_id))
        created += 1
    db.commit()
    return {"created": created, "skipped": skipped}


# ---------------------------------------------------------------------------
# Lesson Mode — library, runs, previews, and code execution
# ---------------------------------------------------------------------------

@app.get("/lessons")
def list_lessons(
    q: str | None = None,
    grade_band: str | None = None,
    author: str | None = None,
    include_scenes: bool = False,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Returns the teacher's own lessons with lightweight metadata."""
    query = db.query(Lesson).filter(
        Lesson.teacher_id == teacher.teacher_id,
        Lesson.is_gallery_template == False,
    )
    if q:
        query = query.filter(
            or_(Lesson.title.ilike(f"%{q}%"), Lesson.topic.ilike(f"%{q}%"))
        )
    if grade_band:
        query = query.filter(Lesson.grade_band == grade_band)
    if author:
        query = query.filter(Lesson.author_name.ilike(f"%{author}%"))
    lessons = query.order_by(Lesson.updated_at.desc(), Lesson.id.desc()).all()

    result = []
    for lesson in lessons:
        lesson_data = {
            "id": lesson.id,
            "title": lesson.title,
            "grade_band": lesson.grade_band or "",
            "topic": lesson.topic or "",
            "level": lesson.level or "",
            "author_name": lesson.author_name or "",
            "summary": lesson.summary or "",
            "tags": load_json(lesson.tags_json, []),
            "status": lesson.status or "draft",
            "is_template": bool(lesson.is_template),
            "scene_count": len(lesson.scenes),
            "updated_at": lesson.updated_at.isoformat() if lesson.updated_at else None,
        }
        if include_scenes:
            lesson_data["scenes"] = [serialize_scene(scene) for scene in sorted(lesson.scenes, key=lambda s: (s.order_index, s.id))]
        result.append(lesson_data)
    return result


@app.post("/lessons", status_code=201)
def create_lesson(
    payload: LessonCreateRequest,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Creates a new lesson with nested scenes and widgets for Lesson Mode."""
    data = payload.model_dump()
    data["teacher_id"] = teacher.teacher_id
    lesson = create_lesson_from_blueprint(db, data)
    db.commit()
    db.refresh(lesson)
    return serialize_lesson(lesson)


@app.put("/lessons/{lesson_id}")
def update_lesson(
    lesson_id: int,
    payload: LessonCreateRequest,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Updates an existing lesson in place so scene/widget ids remain stable where possible."""
    lesson = _get_lesson_for_teacher(lesson_id, teacher.teacher_id, db)
    lesson = sync_lesson_from_blueprint(db, lesson, payload.model_dump())
    db.commit()
    db.refresh(lesson)
    return serialize_lesson(lesson)


@app.get("/lesson-templates")
def list_lesson_templates(
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Returns gallery templates visible to all teachers."""
    templates = (
        db.query(Lesson)
        .filter(Lesson.is_gallery_template == True)
        .order_by(Lesson.id.asc())
        .all()
    )
    result = []
    for lesson in templates:
        scenes = sorted(lesson.scenes, key=lambda s: (s.order_index, s.id))
        scene_titles = [s.title for s in scenes]
        lesson_data = {
            "id": lesson.id,
            "title": lesson.title,
            "grade_band": lesson.grade_band or "",
            "topic": lesson.topic or "",
            "level": lesson.level or "",
            "author_name": lesson.author_name or "",
            "summary": lesson.summary or "",
            "tags": load_json(lesson.tags_json, []),
            "status": lesson.status or "draft",
            "is_template": bool(lesson.is_template),
            "scene_count": len(scenes),
            "scene_titles": scene_titles,
            "updated_at": lesson.updated_at.isoformat() if lesson.updated_at else None,
        }
        result.append(lesson_data)
    return result


@app.post("/lesson-templates/{template_id}/clone", status_code=201)
def clone_lesson_template(
    template_id: int,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Deep-copies a gallery template into the teacher's own lesson library."""
    template = db.query(Lesson).filter(
        Lesson.id == template_id,
        Lesson.is_gallery_template == True,
    ).first()
    if not template:
        raise HTTPException(status_code=404, detail="Template not found")

    cloned = Lesson(
        title=template.title,
        teacher_id=teacher.teacher_id,
        subject_id=template.subject_id,
        grade_band=template.grade_band or "",
        topic=template.topic or "",
        level=template.level or "",
        author_name=template.author_name or "",
        summary=template.summary or "",
        tags_json=template.tags_json,
        status="draft",
        is_template=template.is_template,
        is_gallery_template=False,
    )
    db.add(cloned)
    db.flush()

    for scene in sorted(template.scenes, key=lambda s: (s.order_index, s.id)):
        new_scene = LessonScene(
            lesson_id=cloned.id,
            title=scene.title,
            scene_type=scene.scene_type,
            order_index=scene.order_index,
            layout_json=scene.layout_json,
            notes_text=scene.notes_text,
        )
        db.add(new_scene)
        db.flush()

        for widget in sorted(scene.widgets, key=lambda w: (w.order_index, w.id)):
            new_widget = LessonWidget(
                scene_id=new_scene.id,
                widget_type=widget.widget_type,
                title=widget.title,
                order_index=widget.order_index,
                layout_json=widget.layout_json,
                config_json=widget.config_json,
            )
            db.add(new_widget)

    db.commit()
    db.refresh(cloned)
    return serialize_lesson(cloned)


@app.post("/lessons/demo/ip-powers", status_code=201)
def create_ip_demo_lesson(
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Ensures the first IP/powers-of-two demonstration lesson exists for this teacher."""
    lesson = ensure_demo_lesson(db, teacher_id=teacher.teacher_id)
    db.commit()
    db.refresh(lesson)
    return serialize_lesson(lesson)


@app.get("/lessons/authors")
def list_lesson_authors(
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Returns distinct author names from the teacher's own lessons."""
    rows = (
        db.query(Lesson.author_name)
        .filter(Lesson.teacher_id == teacher.teacher_id, Lesson.author_name.isnot(None))
        .distinct()
        .all()
    )
    return [r[0] for r in rows if r[0]]


@app.get("/lessons/{lesson_id}")
def get_lesson(
    lesson_id: int,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Returns one lesson with all scenes and widgets for runtime hydration."""
    lesson = _get_lesson_for_teacher(lesson_id, teacher.teacher_id, db)
    return serialize_lesson(lesson)


@app.delete("/lessons/{lesson_id}", status_code=204)
def delete_lesson(
    lesson_id: int,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Deletes a lesson and all its scenes/widgets via SQLAlchemy cascade."""
    lesson = _get_lesson_for_teacher(lesson_id, teacher.teacher_id, db)
    db.delete(lesson)
    db.commit()


class AssignAuthorRequest(BaseModel):
    author_name: str


@app.patch("/lessons/{lesson_id}/author")
def assign_lesson_author(
    lesson_id: int,
    body: AssignAuthorRequest,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Updates the author_name field on a lesson."""
    lesson = _get_lesson_for_teacher(lesson_id, teacher.teacher_id, db)
    lesson.author_name = body.author_name
    db.commit()
    return {"ok": True}


# ---------------------------------------------------------------------------
# Schedule endpoints
# ---------------------------------------------------------------------------

class ScheduleEntryCreate(BaseModel):
    lesson_id: int
    class_name: str
    weekday: int  # 0=Monday, 6=Sunday
    lesson_number: int  # 1-10
    room: str | None = None


class ScheduleEntryUpdate(BaseModel):
    lesson_id: int | None = None
    class_name: str | None = None
    lesson_number: int | None = None
    room: str | None = None
    active: bool | None = None


def serialize_schedule_entry(entry: LessonSchedule) -> dict:
    return {
        "id": entry.id,
        "lesson_id": entry.lesson_id,
        "lesson_title": entry.lesson.title if entry.lesson else None,
        "class_name": entry.class_name,
        "weekday": entry.weekday,
        "lesson_number": entry.lesson_number,
        "room": entry.room,
        "active": entry.active,
        "created_at": entry.created_at.isoformat() if entry.created_at else None,
    }


@app.get("/schedule")
def list_schedule(
    weekday: int | None = None,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Returns the teacher's schedule, optionally filtered by weekday."""
    query = db.query(LessonSchedule).filter(
        LessonSchedule.teacher_id == teacher.teacher_id,
        LessonSchedule.active == True,
    )
    if weekday is not None:
        query = query.filter(LessonSchedule.weekday == weekday)
    entries = query.order_by(LessonSchedule.weekday, LessonSchedule.lesson_number).all()
    return [serialize_schedule_entry(e) for e in entries]


@app.post("/schedule", status_code=201)
def create_schedule_entry(
    body: ScheduleEntryCreate,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Adds a new schedule entry."""
    lesson = _get_lesson_for_teacher(body.lesson_id, teacher.teacher_id, db)
    existing = db.query(LessonSchedule).filter(
        LessonSchedule.teacher_id == teacher.teacher_id,
        LessonSchedule.weekday == body.weekday,
        LessonSchedule.lesson_number == body.lesson_number,
        LessonSchedule.class_name == body.class_name.upper(),
    ).first()
    if existing:
        raise HTTPException(status_code=409, detail="Schedule slot already exists")
    entry = LessonSchedule(
        teacher_id=teacher.teacher_id,
        lesson_id=lesson.id,
        class_name=body.class_name.upper(),
        weekday=body.weekday,
        lesson_number=body.lesson_number,
        room=body.room,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return serialize_schedule_entry(entry)


@app.put("/schedule/{entry_id}")
def update_schedule_entry(
    entry_id: int,
    body: ScheduleEntryUpdate,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Updates a schedule entry."""
    entry = db.query(LessonSchedule).filter(
        LessonSchedule.id == entry_id,
        LessonSchedule.teacher_id == teacher.teacher_id,
    ).first()
    if not entry:
        raise HTTPException(status_code=404, detail="Schedule entry not found")
    if body.lesson_id is not None:
        lesson = _get_lesson_for_teacher(body.lesson_id, teacher.teacher_id, db)
        entry.lesson_id = lesson.id
    if body.class_name is not None:
        entry.class_name = body.class_name.upper()
    if body.lesson_number is not None:
        entry.lesson_number = body.lesson_number
    if body.room is not None:
        entry.room = body.room
    if body.active is not None:
        entry.active = body.active
    db.commit()
    db.refresh(entry)
    return serialize_schedule_entry(entry)


@app.delete("/schedule/{entry_id}", status_code=204)
def delete_schedule_entry(
    entry_id: int,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Soft-deletes a schedule entry (sets active=False)."""
    entry = db.query(LessonSchedule).filter(
        LessonSchedule.id == entry_id,
        LessonSchedule.teacher_id == teacher.teacher_id,
    ).first()
    if not entry:
        raise HTTPException(status_code=404, detail="Schedule entry not found")
    entry.active = False
    db.commit()


@app.get("/schedule/next-lesson")
def get_next_lesson(
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Returns the next upcoming lesson based on current day/time and schedule."""
    from datetime import datetime as dt
    now = dt.now()
    current_weekday = now.weekday()  # 0=Monday
    current_hour = now.hour
    current_minute = now.minute
    current_time_minutes = current_hour * 60 + current_minute

    # Lesson time slots (start, end) in minutes from midnight
    LESSON_TIMES = [
        (8*60+30, 9*60+15),    # 1: 8:30-9:15
        (9*60+30, 10*60+15),   # 2: 9:30-10:15
        (10*60+30, 11*60+15),  # 3: 10:30-11:15
        (11*60+30, 12*60+15),  # 4: 11:30-12:15
        (12*60+35, 13*60+20),  # 5: 12:35-13:20
        (13*60+40, 14*60+25),  # 6: 13:40-14:25
        (14*60+45, 15*60+30),  # 7: 14:45-15:30
        (15*60+40, 16*60+25),  # 8: 15:40-16:25
        (16*60+35, 17*60+20),  # 9: 16:35-17:20
        (17*60+30, 18*60+15),  # 10: 17:30-18:15
    ]

    entries = db.query(LessonSchedule).filter(
        LessonSchedule.teacher_id == teacher.teacher_id,
        LessonSchedule.active == True,
    ).order_by(LessonSchedule.weekday, LessonSchedule.lesson_number).all()

    # Find current or next lesson
    for entry in entries:
        if entry.weekday < current_weekday:
            continue
        if entry.weekday == current_weekday:
            lesson_num = entry.lesson_number
            if lesson_num < 1 or lesson_num > len(LESSON_TIMES):
                continue
            start_min = LESSON_TIMES[lesson_num - 1][0]
            if start_min < current_time_minutes:
                continue
        # Found next lesson
        return {
            "entry": serialize_schedule_entry(entry),
            "lesson": serialize_lesson(entry.lesson) if entry.lesson else None,
        }

    # No upcoming lesson today, return first lesson of next school day
    if entries:
        first = entries[0]
        return {
            "entry": serialize_schedule_entry(first),
            "lesson": serialize_lesson(first.lesson) if first.lesson else None,
        }
    return None


@app.post("/lesson-runs", status_code=201)
def create_lesson_run(
    payload: LessonRunCreateRequest,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Starts a live classroom run from a lesson template."""
    lesson = _get_lesson_for_teacher(payload.lesson_id, _teacher.teacher_id, db)
    if _lesson_scene_count(lesson) == 0:
        raise HTTPException(status_code=409, detail="Lesson has no scenes yet")

    base_snapshot = serialize_lesson(lesson)
    materialized_scenes = materialize_scenes_from_board(lesson, db)
    if materialized_scenes:
        base_snapshot["scenes"] = materialized_scenes

    for scene in base_snapshot.get("scenes", []):
        scene["layout"] = {}

    run = LessonRun(
        lesson_id=lesson.id,
        class_name=payload.class_name.strip().upper(),
        access_code=_gen_access_code(db),
        status="active",
        current_scene_index=0,
        highest_unlocked_scene_index=0,
        teacher_state_json=dump_json({"mode": "lesson_runtime"}),
        lesson_snapshot_json=dump_json(base_snapshot),
    )
    db.add(run)
    db.flush()

    default_intervals = [
        {"min_score": 9, "grade": "5"},
        {"min_score": 7, "grade": "4"},
        {"min_score": 5, "grade": "3"},
        {"min_score": 0, "grade": "2"},
    ]
    score_config = LessonScoreConfig(
        lesson_run_id=run.id,
        name=f"Конфиг урока #{run.id}",
        base_points_per_task=1.0,
        intervals_json=dump_json(default_intervals),
    )
    db.add(score_config)

    db.commit()
    db.refresh(run)
    return {"run": serialize_run(run, db=db), "lesson": serialize_run_lesson(run)}


@app.post("/lesson-runs/{run_id}/scenes/{scene_index}/widgets")
def inject_widget_into_scene(
    run_id: int,
    scene_index: int,
    payload: InjectWidgetRequest,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Injects a task from the bank into an active lesson run's scene (live addition)."""
    from server.task_bank import task_to_widget

    run = _get_lesson_run_or_404(run_id, db)
    if run.lesson.teacher_id != _teacher.teacher_id:
        raise HTTPException(status_code=403, detail="Это не ваш урок")
    if run.status != "active":
        raise HTTPException(status_code=409, detail="Lesson run is not active")

    snapshot = load_json(run.lesson_snapshot_json, {})
    scenes = snapshot.get("scenes", [])
    if scene_index < 0 or scene_index >= len(scenes):
        raise HTTPException(status_code=404, detail="Scene index out of range")

    scene = scenes[scene_index]
    widgets = scene.get("widgets", [])

    for w in widgets:
        if w.get("config", {}).get("task_id") == payload.task_id:
            raise HTTPException(status_code=409, detail="Task already in this scene")

    task = db.get(Task, payload.task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")

    widget = task_to_widget(task)
    all_widget_ids = [
        w.get("id", 0)
        for s in scenes
        for w in s.get("widgets", [])
    ]
    widget["id"] = (max(all_widget_ids) + 1) if all_widget_ids else 1
    widgets.append(widget)
    scene["widgets"] = widgets

    run.lesson_snapshot_json = dump_json(snapshot)
    db.commit()
    db.refresh(run)
    return {"snapshot": snapshot, "widget": widget}


@app.get("/lesson-runs")
def list_lesson_runs(
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Returns lesson runs for the current teacher, most recent first."""
    runs = (
        db.query(LessonRun)
        .join(Lesson, LessonRun.lesson_id == Lesson.id)
        .filter(Lesson.teacher_id == _teacher.teacher_id)
        .order_by(LessonRun.id.desc())
        .all()
    )
    return [serialize_run(run, db=db) for run in runs]


@app.get("/lesson-runs/by-code/{code}")
def get_lesson_run_by_code(code: str, db: DBSession = Depends(get_db)):
    """Looks up an active lesson run by its human-readable access code."""
    run = (
        db.query(LessonRun)
        .filter(LessonRun.access_code == code.strip().upper(), LessonRun.status == "active")
        .first()
    )
    if not run:
        raise HTTPException(status_code=404, detail="Код урока не найден или урок завершён")
    return {"run": serialize_run(run, db=db), "lesson": serialize_run_lesson(run)}


@app.get("/lesson-runs/{lesson_run_id}")
def get_lesson_run(lesson_run_id: int, db: DBSession = Depends(get_db)):
    """Returns the current classroom state plus the static lesson content."""
    run = _get_lesson_run_or_404(lesson_run_id, db)
    return {"run": serialize_run(run, db=db), "lesson": serialize_run_lesson(run)}


@app.get("/lesson-runs/{lesson_run_id}/participants/{session_id}")
def get_lesson_participant(lesson_run_id: int, session_id: int, db: DBSession = Depends(get_db)):
    """Returns one student's current runtime state for the student-facing client poll loop."""
    participant = _get_participant_state_or_404(lesson_run_id, session_id, db)
    return serialize_participant(participant)


@app.get("/lesson-runs/{lesson_run_id}/participants/{session_id}/inspect")
def inspect_lesson_participant(lesson_run_id: int, session_id: int, db: DBSession = Depends(get_db)):
    """Returns the teacher-facing deep view of one participant: scene, progress, and recent code."""
    run = _get_lesson_run_or_404(lesson_run_id, db)
    participant = _get_participant_state_or_404(lesson_run_id, session_id, db)
    lesson_payload = serialize_run_lesson(run)
    scene_payload = _current_scene_payload(run, participant)
    code_runs = (
        db.query(CodeRun)
        .filter(CodeRun.participant_state_id == participant.id)
        .order_by(CodeRun.created_at.desc(), CodeRun.id.desc())
        .limit(10)
        .all()
    )
    return {
        "participant": serialize_participant(participant),
        "scene": scene_payload,
        "lesson": {
            "id": lesson_payload.get("id"),
            "title": lesson_payload.get("title", ""),
        },
        "code_runs": [serialize_code_run(code_run, lesson_payload) for code_run in code_runs],
    }


@app.post("/lesson-runs/{lesson_run_id}/join", status_code=201)
def join_lesson_run(
    lesson_run_id: int,
    payload: LessonRunJoinRequest,
    identity: Identity | None = Depends(optional_identity),
    db: DBSession = Depends(get_db),
):
    """Creates or returns the student's participant state inside a live lesson run.

    A logged-in student is bound by their token (name/class come from the roster, not the body).
    Anonymous web clients may pass student_name + class_name to create a guest session inline.
    """
    run = _get_lesson_run_or_404(lesson_run_id, db)

    if identity and identity.is_student and identity.subject_id:
        # Authenticated student — bind participation to their persistent roster identity, reusing
        # the session they already joined this run with so a refresh doesn't fork their progress.
        existing = (
            db.query(LessonParticipantState)
            .join(SessionModel, LessonParticipantState.session_id == SessionModel.id)
            .filter(
                LessonParticipantState.lesson_run_id == lesson_run_id,
                SessionModel.student_id == identity.subject_id,
            )
            .first()
        )
        if existing:
            session = db.query(SessionModel).filter(SessionModel.id == existing.session_id).first()
        else:
            session = SessionModel(
                student_id=identity.subject_id,
                duration_seconds=_session_config["duration_seconds"],
                status="active",
                start_time=datetime.utcnow(),
            )
            db.add(session)
            db.flush()
    else:
        # Web path: create or upsert student + fresh session in one shot.
        name = payload.student_name.strip()
        class_name = payload.class_name.strip().upper()
        if not name:
            raise HTTPException(status_code=400, detail="student_name is required")

        owner_teacher_id = run.lesson.teacher_id
        student = (
            db.query(Student)
            .filter(
                Student.name == name,
                Student.class_name == class_name,
                Student.teacher_id == owner_teacher_id,
            )
            .first()
        )
        if not student:
            student = Student(name=name, class_name=class_name, teacher_id=owner_teacher_id)
            db.add(student)
            db.flush()

        code = _next_class_student_number(class_name, db)
        session = SessionModel(
            student_id=student.id,
            session_code=code,
            duration_seconds=_session_config["duration_seconds"],
            status="active",
            start_time=datetime.utcnow(),
        )
        db.add(session)
        db.flush()

    participant = (
        db.query(LessonParticipantState)
        .filter(
            LessonParticipantState.lesson_run_id == lesson_run_id,
            LessonParticipantState.session_id == session.id,
        )
        .first()
    )
    if not participant:
        is_guest_path = not (identity and identity.is_student and identity.subject_id)
        participant = LessonParticipantState(
            lesson_run_id=lesson_run_id,
            session_id=session.id,
            current_scene_index=run.current_scene_index,
            highest_unlocked_scene_index=run.highest_unlocked_scene_index,
            preview_json=dump_json({"scene_index": run.current_scene_index, "status": "joined"}),
            progress_json=dump_json({}),
            last_event_at=datetime.utcnow(),
            last_preview_at=datetime.utcnow(),
            is_guest=is_guest_path,
        )
        db.add(participant)

    db.commit()
    db.refresh(participant)
    return {"run": serialize_run(run, db=db), "participant": serialize_participant(participant, db=db, current_run_id=run.id), "session_id": session.id}


@app.post("/lesson-runs/{lesson_run_id}/advance")
def advance_lesson_run(
    lesson_run_id: int,
    payload: LessonRunAdvanceRequest,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Moves the class to a new scene and expands the unlocked frontier."""
    run = _get_lesson_run_or_404(lesson_run_id, db)
    scene_count = _run_scene_count(run)
    if scene_count == 0:
        raise HTTPException(status_code=409, detail="Lesson has no scenes")

    next_scene_index = payload.scene_index
    if next_scene_index is None:
        next_scene_index = min(run.current_scene_index + 1, scene_count - 1)

    if not (0 <= next_scene_index < scene_count):
        raise HTTPException(status_code=400, detail="scene_index is out of range")

    # [LOGIC-ANCHOR] The run owns the canonical lesson pace; students can go back, but only the
    # teacher expands the unlocked frontier and moves the shared classroom focus forward.
    run.current_scene_index = next_scene_index
    run.highest_unlocked_scene_index = max(run.highest_unlocked_scene_index, next_scene_index)
    run.live_comment = None

    # Reset visible block index when changing scenes
    teacher_state = load_json(run.teacher_state_json, {})
    teacher_state["visible_block_index"] = 0
    run.teacher_state_json = dump_json(teacher_state)

    db.commit()
    db.refresh(run)
    return serialize_run(run, db=db)


@app.post("/lesson-runs/{lesson_run_id}/end")
def end_lesson_run(
    lesson_run_id: int,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    run = _get_lesson_run_or_404(lesson_run_id, db)
    run.status = "ended"
    run.ended_at = datetime.utcnow()
    db.commit()
    db.refresh(run)
    return serialize_run(run, db=db)


@app.post("/lesson-runs/{lesson_run_id}/comment")
def set_lesson_comment(
    lesson_run_id: int,
    payload: LessonRunCommentRequest,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    run = _get_lesson_run_or_404(lesson_run_id, db)
    run.live_comment = payload.text.strip() if payload.text else None
    db.commit()
    db.refresh(run)
    return serialize_run(run, db=db)


class QuizStartRequest(BaseModel):
    task_ids: list[int]


class QuizAnswerRequest(BaseModel):
    answer: str


class QuizControlRequest(BaseModel):
    action: str


@app.post("/lesson-runs/{lesson_run_id}/quiz/start")
def start_quiz(
    lesson_run_id: int,
    payload: QuizStartRequest,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Starts a quiz relay on the current run. Questions are distributed round-robin to participants."""
    run = _get_lesson_run_or_404(lesson_run_id, db)
    if run.status != "active":
        raise HTTPException(status_code=409, detail="Lesson run is not active")

    existing_quiz = load_json(run.quiz_json, None)
    if existing_quiz and existing_quiz.get("status") == "active":
        raise HTTPException(status_code=409, detail="Quiz already in progress")

    if not payload.task_ids:
        raise HTTPException(status_code=400, detail="No tasks selected")

    participants = sorted(run.participants, key=lambda p: p.session_id)
    if not participants:
        raise HTTPException(status_code=409, detail="No participants to quiz")

    order = [p.session_id for p in participants]
    quiz_state = {
        "mode": "relay",
        "status": "active",
        "questions": payload.task_ids,
        "current_index": 0,
        "order": order,
        "current_turn": 0,
        "current_session_id": order[0] if order else None,
        "scores": {str(sid): 0 for sid in order},
    }
    run.quiz_json = dump_json(quiz_state)
    db.commit()
    db.refresh(run)
    return serialize_run(run, db=db)


@app.post("/lesson-runs/{lesson_run_id}/quiz/answer")
def quiz_answer(
    lesson_run_id: int,
    payload: QuizAnswerRequest,
    identity: Identity = Depends(require_student),
    db: DBSession = Depends(get_db),
):
    """Submits an answer for the current quiz turn. Only the current student can answer."""
    run = _get_lesson_run_or_404(lesson_run_id, db)
    quiz = load_json(run.quiz_json, None)
    if not quiz or quiz.get("status") != "active":
        raise HTTPException(status_code=409, detail="No active quiz")

    student = db.query(Student).filter(Student.id == identity.subject_id).first()
    if not student:
        raise HTTPException(status_code=404, detail="Student not found")

    participant = (
        db.query(LessonParticipantState)
        .join(SessionModel, LessonParticipantState.session_id == SessionModel.id)
        .filter(
            LessonParticipantState.lesson_run_id == lesson_run_id,
            SessionModel.student_id == student.id,
        )
        .first()
    )
    if not participant:
        raise HTTPException(status_code=404, detail="Not a participant")

    current_session_id = quiz.get("current_session_id")
    if participant.session_id != current_session_id:
        raise HTTPException(status_code=409, detail="Not your turn")

    questions = quiz.get("questions", [])
    current_idx = quiz.get("current_index", 0)
    if current_idx >= len(questions):
        raise HTTPException(status_code=409, detail="Quiz finished")

    task_id = questions[current_idx]
    task = db.get(Task, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")

    from server.task_bank import grade_task_answer
    is_correct = grade_task_answer(task, payload.answer)

    scores = quiz.get("scores", {})
    session_key = str(participant.session_id)
    if is_correct:
        scores[session_key] = scores.get(session_key, 0) + 1
        _record_attempt(db, identity, task, payload.answer, True, run.id, None)

    order = quiz.get("order", [])
    current_turn = quiz.get("current_turn", 0) + 1
    new_index = current_idx + 1

    if new_index >= len(questions):
        quiz["status"] = "ended"
        quiz["scores"] = scores
    else:
        next_turn = current_turn % len(order) if order else 0
        quiz["current_index"] = new_index
        quiz["current_turn"] = next_turn
        quiz["current_session_id"] = order[next_turn] if order else None
        quiz["scores"] = scores

    run.quiz_json = dump_json(quiz)
    db.commit()
    db.refresh(run)
    return {"correct": is_correct, "quiz": quiz}


@app.post("/lesson-runs/{lesson_run_id}/quiz/control")
def quiz_control(
    lesson_run_id: int,
    payload: QuizControlRequest,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Teacher controls the quiz: skip current turn or stop the quiz."""
    run = _get_lesson_run_or_404(lesson_run_id, db)
    quiz = load_json(run.quiz_json, None)
    if not quiz:
        raise HTTPException(status_code=409, detail="No active quiz")

    if payload.action == "skip":
        order = quiz.get("order", [])
        current_turn = quiz.get("current_turn", 0) + 1
        current_idx = quiz.get("current_index", 0) + 1
        if current_idx >= len(quiz.get("questions", [])):
            quiz["status"] = "ended"
        else:
            next_turn = current_turn % len(order) if order else 0
            quiz["current_index"] = current_idx
            quiz["current_turn"] = next_turn
            quiz["current_session_id"] = order[next_turn] if order else None
    elif payload.action == "stop":
        quiz["status"] = "ended"
    else:
        raise HTTPException(status_code=400, detail="Unknown action")

    run.quiz_json = dump_json(quiz)
    db.commit()
    db.refresh(run)
    return serialize_run(run, db=db)


class SpotlightRequest(BaseModel):
    session_id: int | None = None


@app.post("/lesson-runs/{lesson_run_id}/spotlight")
def set_spotlight(
    lesson_run_id: int,
    payload: SpotlightRequest,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Sets or clears the spotlight on a participant. The spotlighted student's work is shown to the class."""
    run = _get_lesson_run_or_404(lesson_run_id, db)

    teacher_state = load_json(run.teacher_state_json, {})
    if payload.session_id is not None:
        participant = (
            db.query(LessonParticipantState)
            .filter(
                LessonParticipantState.lesson_run_id == lesson_run_id,
                LessonParticipantState.session_id == payload.session_id,
            )
            .first()
        )
        if not participant:
            raise HTTPException(status_code=404, detail="Participant not found")
        teacher_state["spotlight_session_id"] = payload.session_id
    else:
        teacher_state.pop("spotlight_session_id", None)

    run.teacher_state_json = dump_json(teacher_state)
    db.commit()
    db.refresh(run)
    return serialize_run(run, db=db)


class BlockAdvanceRequest(BaseModel):
    block_index: int | None = None


@app.post("/lesson-runs/{lesson_run_id}/block-advance")
def advance_visible_block(
    lesson_run_id: int,
    payload: BlockAdvanceRequest,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Advances the visible block index for step-by-step content reveal.

    If block_index is provided, sets visible_block_index to that value.
    Otherwise, increments by 1 (reveals next block).
    Students only see blocks up to visible_block_index.
    """
    run = _get_lesson_run_or_404(lesson_run_id, db)

    teacher_state = load_json(run.teacher_state_json, {})

    if payload.block_index is not None:
        teacher_state["visible_block_index"] = payload.block_index
    else:
        current = teacher_state.get("visible_block_index", 0)
        teacher_state["visible_block_index"] = current + 1

    run.teacher_state_json = dump_json(teacher_state)
    db.commit()
    db.refresh(run)
    return serialize_run(run, db=db)


class InjectTextBlockRequest(BaseModel):
    text: str
    variant: str = "paragraph"
    reveal: bool = False
    reveal_delay_ms: int | None = None


@app.post("/lesson-runs/{lesson_run_id}/scenes/{scene_index}/text-block")
def inject_text_block(
    lesson_run_id: int,
    scene_index: int,
    payload: InjectTextBlockRequest,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Injects a text block into a live scene snapshot. Students see it on the next poll."""
    run = _get_lesson_run_or_404(lesson_run_id, db)
    if run.status != "active":
        raise HTTPException(status_code=409, detail="Lesson run is not active")

    snapshot = load_json(run.lesson_snapshot_json, {})
    scenes = snapshot.get("scenes", [])
    if scene_index < 0 or scene_index >= len(scenes):
        raise HTTPException(status_code=404, detail="Scene index out of range")

    scene = scenes[scene_index]
    text_blocks = scene.get("text_blocks", [])

    block_id = f"live-text-{len(text_blocks)}-{int(datetime.utcnow().timestamp())}"
    new_block = {
        "id": block_id,
        "text": payload.text,
        "variant": payload.variant,
        "order_index": len(text_blocks),
        "widget_ids": [],
    }
    if payload.reveal:
        new_block["reveal"] = True
        new_block["reveal_delay_ms"] = payload.reveal_delay_ms or 2000

    text_blocks.append(new_block)
    scene["text_blocks"] = text_blocks
    snapshot["scenes"] = scenes
    run.lesson_snapshot_json = dump_json(snapshot)
    db.commit()
    db.refresh(run)
    return serialize_run(run, db=db)


class InjectImageRequest(BaseModel):
    url: str


@app.post("/lesson-runs/{lesson_run_id}/scenes/{scene_index}/image")
def inject_image(
    lesson_run_id: int,
    scene_index: int,
    payload: InjectImageRequest,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Injects an image into a live scene. Appended to the last text block's images or as floating."""
    run = _get_lesson_run_or_404(lesson_run_id, db)
    if run.status != "active":
        raise HTTPException(status_code=409, detail="Lesson run is not active")

    snapshot = load_json(run.lesson_snapshot_json, {})
    scenes = snapshot.get("scenes", [])
    if scene_index < 0 or scene_index >= len(scenes):
        raise HTTPException(status_code=404, detail="Scene index out of range")

    scene = scenes[scene_index]
    text_blocks = scene.get("text_blocks", [])

    if text_blocks:
        last_block = text_blocks[-1]
        images = last_block.get("images", [])
        images.append(payload.url)
        last_block["images"] = images
    else:
        block_id = f"live-img-{int(datetime.utcnow().timestamp())}"
        text_blocks.append({
            "id": block_id,
            "text": "",
            "variant": "paragraph",
            "order_index": 0,
            "widget_ids": [],
            "images": [payload.url],
        })

    scene["text_blocks"] = text_blocks
    snapshot["scenes"] = scenes
    run.lesson_snapshot_json = dump_json(snapshot)
    db.commit()
    db.refresh(run)
    return serialize_run(run, db=db)


@app.post("/lesson-runs/{lesson_run_id}/participants/{session_id}/claim")
def claim_guest_progress(
    lesson_run_id: int,
    session_id: int,
    payload: ClaimGuestProgressRequest,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    run = _get_lesson_run_or_404(lesson_run_id, db)
    guest = _get_participant_state_or_404(lesson_run_id, session_id, db)

    if not guest.is_guest:
        raise HTTPException(status_code=409, detail="Участник не является гостем")

    target_student = db.query(Student).filter(Student.id == payload.target_student_id).first()
    if not target_student:
        raise HTTPException(status_code=404, detail="Ученик не найден")

    existing_target = (
        db.query(LessonParticipantState)
        .join(SessionModel, LessonParticipantState.session_id == SessionModel.id)
        .filter(
            LessonParticipantState.lesson_run_id == lesson_run_id,
            SessionModel.student_id == payload.target_student_id,
        )
        .first()
    )
    if existing_target:
        raise HTTPException(status_code=409, detail="Ученик уже участвовал в этом уроке")

    new_session = SessionModel(
        student_id=target_student.id,
        duration_seconds=_session_config["duration_seconds"],
        status="active",
        start_time=datetime.utcnow(),
    )
    db.add(new_session)
    db.flush()

    new_participant = LessonParticipantState(
        lesson_run_id=lesson_run_id,
        session_id=new_session.id,
        current_scene_index=guest.current_scene_index,
        highest_unlocked_scene_index=guest.highest_unlocked_scene_index,
        stars_tenths=guest.stars_tenths,
        activity_points=guest.activity_points,
        preview_json=guest.preview_json,
        progress_json=guest.progress_json,
        progress_version=guest.progress_version,
        is_guest=False,
    )
    db.add(new_participant)

    guest.claimed_by_student_id = target_student.id
    db.commit()
    db.refresh(new_participant)

    return {
        "ok": True,
        "new_session_id": new_session.id,
        "target_student": {"id": target_student.id, "name": target_student.name},
    }


@app.post("/lesson-runs/{lesson_run_id}/participants/{session_id}/navigate")
def navigate_participant_scene(
    lesson_run_id: int,
    session_id: int,
    payload: LessonParticipantNavigateRequest,
    db: DBSession = Depends(get_db),
):
    """Moves one student between already-opened scenes without letting them skip ahead."""
    run = _get_lesson_run_or_404(lesson_run_id, db)
    participant = _get_participant_state_or_404(lesson_run_id, session_id, db)
    if payload.scene_index > run.highest_unlocked_scene_index:
        raise HTTPException(status_code=409, detail="Scene is still locked by the teacher")
    if payload.scene_index < 0:
        raise HTTPException(status_code=400, detail="scene_index cannot be negative")

    participant.current_scene_index = payload.scene_index
    participant.highest_unlocked_scene_index = max(
        participant.highest_unlocked_scene_index,
        min(run.highest_unlocked_scene_index, payload.scene_index),
    )
    participant.last_event_at = datetime.utcnow()
    db.commit()
    db.refresh(participant)
    return serialize_run(run, db=db)


@app.post("/lesson-runs/{lesson_run_id}/participants/{session_id}/preview")
def update_participant_preview(
    lesson_run_id: int,
    session_id: int,
    payload: LessonParticipantPreviewRequest,
    db: DBSession = Depends(get_db),
):
    """Updates the teacher-visible mini-preview state for one student."""
    participant = _get_participant_state_or_404(lesson_run_id, session_id, db)
    participant.preview_json = dump_json(payload.preview)
    participant.last_preview_at = datetime.utcnow()
    participant.last_event_at = datetime.utcnow()
    db.commit()
    db.refresh(participant)
    return {"participant": serialize_participant(participant)}


@app.post("/lesson-runs/{lesson_run_id}/participants/{session_id}/stars")
def award_participant_stars(
    lesson_run_id: int,
    session_id: int,
    payload: LessonParticipantStarsRequest,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Adjusts a student's star progress in tenths so the teacher can reward growth manually."""
    participant = _get_participant_state_or_404(lesson_run_id, session_id, db)
    if not (-10 <= payload.delta_tenths <= 10):
        raise HTTPException(status_code=400, detail="delta_tenths must be between -10 and 10")

    participant.stars_tenths = max(0, participant.stars_tenths + payload.delta_tenths)
    participant.last_event_at = datetime.utcnow()
    _record_star_event(db, participant, payload.delta_tenths, source="teacher_manual", reason=payload.reason)
    db.commit()
    db.refresh(participant)
    return {"stars_tenths": participant.stars_tenths}


@app.post("/lesson-runs/{lesson_run_id}/participants/{session_id}/widget-state")
def update_widget_state(
    lesson_run_id: int,
    session_id: int,
    payload: LessonWidgetStateRequest,
    db: DBSession = Depends(get_db),
):
    """Stores one widget's local progress so students can leave and return without losing work."""
    run = _get_lesson_run_or_404(lesson_run_id, db)
    participant = _get_participant_state_or_404(lesson_run_id, session_id, db)
    scene_payload = _find_scene_payload(run, payload.scene_id)
    widget_payload = _find_widget_payload(scene_payload, payload.widget_id)

    if (
        payload.expected_progress_version is not None
        and payload.expected_progress_version != participant.progress_version
    ):
        raise HTTPException(
            status_code=409,
            detail="Widget progress is stale. Refresh the lesson state and try again.",
        )

    progress = load_json(participant.progress_json, {})
    scene_key = str(payload.scene_id)
    scene_progress = progress.setdefault(scene_key, {})
    previous_state = scene_progress.get(str(payload.widget_id), {})
    scene_progress[str(payload.widget_id)] = payload.state

    # [LOGIC-ANCHOR] First completion of a widget grants its configured reward once.
    previous_completed = bool(previous_state.get("completed")) if isinstance(previous_state, dict) else False
    current_completed = bool(payload.state.get("completed")) if isinstance(payload.state, dict) else False
    if current_completed and not previous_completed:
        widget_config = widget_payload.get("config", {})
        reward_tenths = int(widget_config.get("reward_tenths", 0) or 0)
        participant.stars_tenths = max(0, participant.stars_tenths + reward_tenths)
        _record_star_event(
            db,
            participant,
            reward_tenths,
            source="widget_completion",
            reason=f"{widget_payload.get('widget_type', 'widget')} completed",
        )

    participant.progress_json = dump_json(progress)
    participant.progress_version += 1

    if payload.preview is not None:
        participant.preview_json = dump_json(payload.preview)
        participant.last_preview_at = datetime.utcnow()

    participant.activity_points = max(0, participant.activity_points + max(payload.activity_delta, 0))
    participant.last_event_at = datetime.utcnow()
    db.commit()
    db.refresh(participant)

    voice_line = None
    if current_completed and not previous_completed:
        from shared.voice_pack import pick as voice_pick
        event = "correct_first_try" if participant.progress_version <= 1 else "correct_after_struggle"
        voice_line = voice_pick(event, seed=participant.id)

    return {
        "progress": load_json(participant.progress_json, {}),
        "activity_points": participant.activity_points,
        "voice_line": voice_line,
    }


@app.post("/lesson-mode/code-runs", status_code=201)
def create_code_run(payload: CodeRunRequest, db: DBSession = Depends(get_db)):
    """Runs a student's Python code and persists the result for later teacher inspection."""
    participant = _get_participant_state_or_404(payload.lesson_run_id, payload.session_id, db)
    run = _get_lesson_run_or_404(payload.lesson_run_id, db)

    if payload.scene_id is not None:
        _find_scene_payload(run, payload.scene_id)

    execution = run_python_code(payload.source_code)
    code_run = CodeRun(
        participant_state_id=participant.id,
        scene_id=payload.scene_id,
        source_code=payload.source_code,
        status=str(execution["status"]),
        exit_code=execution["exit_code"],
        stdout_text=str(execution["stdout_text"]),
        stderr_text=str(execution["stderr_text"]),
        friendly_error=execution["friendly_error"],
        duration_ms=execution["duration_ms"],
    )
    db.add(code_run)

    participant.activity_points += 1
    participant.last_event_at = datetime.utcnow()
    db.commit()
    db.refresh(code_run)
    return {"code_run_id": code_run.id, **execution}


# ---------------------------------------------------------------------------
# Task endpoints
# ---------------------------------------------------------------------------

@app.post("/tasks", status_code=201)
def create_task(
    payload: TaskUploadRequest,
    db: DBSession = Depends(get_db),
):
    """Accepts a teacher-uploaded task (screenshot + solution)."""
    try:
        image_bytes = base64.b64decode(payload.image_b64)
    except Exception:
        raise HTTPException(status_code=400, detail="image_b64 is not valid base64")

    task = Task(
        title=payload.title,
        task_type=payload.task_type,
        image_data=image_bytes,
        solution_code=payload.solution_code,
    )
    db.add(task)
    db.commit()
    db.refresh(task)

    return {"task_id": task.id, "status": "uploaded"}


@app.post("/tasks/batch", status_code=201)
def create_tasks_batch(
    payload: TaskBatchRequest,
    db: DBSession = Depends(get_db),
):
    """Imports several task screenshots."""
    if payload.source not in TASK_SOURCE_PREFIX:
        raise HTTPException(
            status_code=400,
            detail=f"Invalid source {payload.source!r}; expected one of {sorted(TASK_SOURCE_PREFIX)}",
        )
    prefix = TASK_SOURCE_PREFIX[payload.source]
    created: list[dict] = []

    for item in payload.items:
        try:
            image_bytes = base64.b64decode(item.image_b64)
        except Exception:
            raise HTTPException(status_code=400, detail="Invalid base64 in one of the images")

        task = Task(
            title=f"{prefix}import",
            task_type=item.task_type,
            image_data=image_bytes,
            solution_code=payload.solution_code,
            task_source=payload.source,
        )
        db.add(task)
        db.flush()
        task.title = f"{prefix}{task.id}"
        db.commit()
        db.refresh(task)

        created.append(
            {
                "task_id": task.id,
                "title": task.title,
            }
        )

    return {"status": "uploaded", "count": len(created), "tasks": created}


@app.get("/tasks")
def list_tasks(db: DBSession = Depends(get_db)):
    """Returns all tasks ordered by id — excludes image_data and solution_code (too heavy)."""
    tasks = db.query(Task).order_by(Task.id).all()
    return [
        {
            "id": t.id,
            "title": t.title,
            "task_type": t.task_type,
            "analysis_ready": t.ai_analysis is not None,
            "spec_ready": (t.task_spec_status or "") == "ok",
            "spec_status": t.task_spec_status or "pending",
            "task_source": t.task_source,
            "source_external_id": t.source_external_id,
        }
        for t in tasks
    ]


@app.get("/tasks/{task_id}/spec")
def get_task_spec(task_id: int, db: DBSession = Depends(get_db)):
    """Returns the parsed agent spec JSON when structured ingest succeeded."""
    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    if task.task_spec_status != "ok" or not task.task_spec_json:
        raise HTTPException(
            status_code=404,
            detail={
                "message": "Spec not available",
                "spec_status": task.task_spec_status,
                "error": task.task_spec_error,
            },
        )
    try:
        return json.loads(task.task_spec_json)
    except json.JSONDecodeError:
        raise HTTPException(status_code=500, detail="Stored spec is not valid JSON")


@app.get("/tasks/{task_id}/image")
def get_task_image(task_id: int, db: DBSession = Depends(get_db)):
    """Returns the raw PNG bytes of a task's screenshot."""
    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    if not task.image_data:
        raise HTTPException(status_code=404, detail="No image for this task")
    return Response(content=task.image_data, media_type="image/png")


@app.post("/uploads/image")
def upload_image(
    file: UploadFile,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Accepts a multipart image upload and persists it as an UploadedImage row."""
    content_type = file.content_type or "image/png"
    if not content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="Only image files allowed")

    data = file.file.read()
    if not data:
        raise HTTPException(status_code=400, detail="Empty file")

    MAX_SIZE = 10 * 1024 * 1024
    if len(data) > MAX_SIZE:
        raise HTTPException(status_code=400, detail="File too large (max 10MB)")

    img = UploadedImage(
        filename=file.filename,
        content_type=content_type,
        data=data,
    )
    db.add(img)
    db.commit()
    db.refresh(img)
    return {"id": img.id, "url": f"/api/uploads/image/{img.id}"}


@app.get("/uploads/image/{image_id}")
def get_uploaded_image(image_id: int, db: DBSession = Depends(get_db)):
    """Returns the raw bytes of a teacher-uploaded image."""
    img = db.query(UploadedImage).filter(UploadedImage.id == image_id).first()
    if not img:
        raise HTTPException(status_code=404, detail="Image not found")
    return Response(
        content=img.data,
        media_type=img.content_type,
        headers={"Cache-Control": "public, max-age=31536000"},
    )


@app.get("/tasks/{task_id}/hint")
def get_task_hint(task_id: int, tier: int, student_id: int | None = None, db: DBSession = Depends(get_db)):
    """Returns one hint variant for the given tier (1/2/3).

    The seed (student_id + task_id + tier) makes the choice stable per student.
    """
    from shared.voice_pack import pick as voice_pick

    if tier not in (1, 2, 3):
        raise HTTPException(status_code=400, detail="Tier must be 1, 2, or 3")

    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")

    hints = load_json(task.hints_json, {})
    tier_key = f"tier_{tier}"
    tier_hints = hints.get(tier_key, []) if isinstance(hints, dict) else []

    if not tier_hints:
        raise HTTPException(status_code=404, detail=f"No hints for tier {tier}")

    seed = f"{student_id or 0}-{task_id}-{tier}"
    text = voice_pick(tier_key, seed=seed) if tier_hints else tier_hints[0]
    if not text or text == "Идём дальше — у тебя получается.":
        text = tier_hints[0]

    return {"task_id": task_id, "tier": tier, "text": text}


@app.get("/tasks/{task_id}/hint-status")
def get_hint_status(task_id: int, student_id: int, db: DBSession = Depends(get_db)):
    """Returns the highest available hint tier based on failed attempts."""
    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")

    failed_count = (
        db.query(TaskAttempt)
        .filter(
            TaskAttempt.student_id == student_id,
            TaskAttempt.task_id == task_id,
            TaskAttempt.is_correct == False,
        )
        .count()
    )

    available_tier = min(failed_count, 3)
    return {"task_id": task_id, "student_id": student_id, "failed_attempts": failed_count, "available_tier": available_tier}


@app.delete("/tasks/{task_id}", status_code=204)
def delete_task(task_id: int, db: DBSession = Depends(get_db)):
    """Removes a task from the bank.

    Also nullifies task_id on any existing submissions so referential integrity
    is maintained — student work is never deleted, only unlinked from the task.
    """
    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")

    # [VIBE-CHECK] Unlink submissions before deleting — we keep student work even if the task is gone.
    for sub in task.submissions:
        sub.task_id = None
    db.commit()

    db.delete(task)
    db.commit()


# ---------------------------------------------------------------------------
# Task bank — ingestion, review queue, taxonomy, and answer-free task listing
# (Session 19). Thin HTTP layer over server/ingestion + server/task_bank.
# ---------------------------------------------------------------------------

# Review-queue fields a reviewer may edit before committing a draft.
_DRAFT_EDITABLE_KEYS = {
    "title", "oge_task_number", "difficulty", "topic_slugs", "stem", "question",
    "answer_format", "canonical_answer", "verify_kind", "verify_meta", "payload",
}


def _serialize_draft(draft: TaskDraft) -> dict:
    """Full draft view for the review UI (includes the staged content, not the raw image bytes)."""
    return {
        "id": draft.id,
        "source_kind": draft.source_kind,
        "source_ref": draft.source_ref,
        "status": draft.status,
        "content_hash": draft.content_hash,
        "dup_of_task_id": draft.dup_of_task_id,
        "committed_task_id": draft.committed_task_id,
        "has_image": draft.raw_blob is not None,
        "draft": load_json(draft.draft_json, {}),
        "warnings": load_json(draft.ingest_error, []),
        "created_at": draft.created_at.isoformat() if draft.created_at else None,
    }


def _serialize_bank_task(task: Task, topics: list[dict] | None = None) -> dict:
    """Answer-free summary of a bank task. The canonical answer is NEVER included."""
    return {
        "id": task.id,
        "title": task.title,
        "oge_task_number": task.oge_task_number,
        "difficulty": task.difficulty,
        "answer_format": task.answer_format,
        "verify_kind": task.verify_kind,
        "bank_status": task.bank_status,
        "task_source": task.task_source,
        "exam_task_number": task.exam_task_number if task.exam_task_number is not None else task.oge_task_number,
        "topics": topics if topics is not None else [],
    }


@app.post("/ingest/manual", status_code=201)
def ingest_manual(payload: IngestManualRequest, db: DBSession = Depends(get_db)):
    """Stages a manually entered task as a review draft (never a Task directly)."""
    drafts = ingest(get_adapter("manual"), payload.model_dump(), db)
    return [_serialize_draft(d) for d in drafts]


@app.get("/bank/drafts")
def list_drafts(status: str | None = None, db: DBSession = Depends(get_db)):
    """Lists ingestion drafts, newest first, optionally filtered by status (e.g. needs_review)."""
    query = db.query(TaskDraft)
    if status:
        query = query.filter(TaskDraft.status == status)
    drafts = query.order_by(TaskDraft.id.desc()).all()
    return [_serialize_draft(d) for d in drafts]


def _get_draft_or_404(draft_id: int, db: DBSession) -> TaskDraft:
    draft = db.query(TaskDraft).filter(TaskDraft.id == draft_id).first()
    if not draft:
        raise HTTPException(status_code=404, detail="Draft not found")
    return draft


@app.get("/bank/drafts/{draft_id}")
def get_draft(draft_id: int, db: DBSession = Depends(get_db)):
    """Returns one draft with its staged content for review."""
    return _serialize_draft(_get_draft_or_404(draft_id, db))


@app.patch("/bank/drafts/{draft_id}")
def patch_draft(draft_id: int, body: dict, db: DBSession = Depends(get_db)):
    """Applies reviewer edits to a draft's staged content (allowed fields only)."""
    draft = _get_draft_or_404(draft_id, db)
    if draft.status == "committed":
        raise HTTPException(status_code=409, detail="Draft already committed")
    data = load_json(draft.draft_json, {}) or {}
    for key, value in (body or {}).items():
        if key in _DRAFT_EDITABLE_KEYS:
            data[key] = value
    draft.draft_json = dump_json(data)
    if "topic_slugs" in data:
        draft.proposed_topic_slugs = dump_json(data.get("topic_slugs") or [])
    db.commit()
    return _serialize_draft(draft)


@app.post("/bank/drafts/{draft_id}/commit", status_code=201)
def commit_draft_endpoint(draft_id: int, payload: DraftCommitRequest, db: DBSession = Depends(get_db)):
    """Promotes a reviewed draft into a published bank Task (idempotent)."""
    draft = _get_draft_or_404(draft_id, db)
    overrides = {k: v for k, v in (payload.overrides or {}).items() if k in _DRAFT_EDITABLE_KEYS}
    task = commit_draft(draft, db, overrides=overrides)
    return {"task_id": task.id, "draft_id": draft.id, "status": draft.status}


@app.post("/bank/drafts/{draft_id}/reject")
def reject_draft_endpoint(draft_id: int, db: DBSession = Depends(get_db)):
    """Drops a draft from the review queue without creating a task."""
    draft = _get_draft_or_404(draft_id, db)
    reject_draft(draft, db)
    return {"draft_id": draft.id, "status": draft.status}


@app.get("/bank/drafts/{draft_id}/image")
def get_draft_image(draft_id: int, db: DBSession = Depends(get_db)):
    """Returns the original screenshot bytes staged with a draft, if any."""
    draft = _get_draft_or_404(draft_id, db)
    if not draft.raw_blob:
        raise HTTPException(status_code=404, detail="No image for this draft")
    return Response(content=draft.raw_blob, media_type="image/png")


# ── Kompege preset corpus (dev-side reference bank for the EGE constructor) ──
# Reads JSON dumps under data/raw/kompege/task_{N}/ that the scraper wrote, exposes them
# to the constructor UI so the teacher can pick a "real" kompege variant as a starting
# point instead of authoring from scratch. The corpus is dev-only (not shipped in prod)
# — endpoint returns [] when the directory is missing. Per-process cache avoids re-reading
# 169+ JSON files on every request.

_KOMPEGE_PRESETS_ROOT = Path(__file__).resolve().parent.parent / "data" / "raw" / "kompege"
_kompege_preset_cache: dict[int, list[dict]] = {}


def _load_kompege_presets(task_number: int) -> list[dict]:
    """Reads and caches the per-task preset corpus. Returns [] if dumps are absent.

    Each entry mirrors the TaskDump schema from scripts/scrape_kompege/parser.py minus
    fields the UI doesn't need (we drop `assets` to keep payloads small).
    """
    if task_number in _kompege_preset_cache:
        return _kompege_preset_cache[task_number]
    task_dir = _KOMPEGE_PRESETS_ROOT / f"task_{task_number}"
    if not task_dir.is_dir():
        _kompege_preset_cache[task_number] = []
        return []
    out: list[dict] = []
    for path in sorted(task_dir.glob("*.json")):
        try:
            d = load_json(path.read_text("utf-8"), {})
        except OSError:
            continue
        out.append({
            "external_id": d.get("external_id"),
            "label": d.get("label"),
            "difficulty": d.get("difficulty"),
            "stem_text": d.get("stem_text"),
            "stem_html": d.get("stem_html"),
            "answer": d.get("answer"),
            "source_url": d.get("source_url"),
        })
    _kompege_preset_cache[task_number] = out
    return out


@app.get("/kompege-presets")
def list_kompege_presets(
    task_number: int,
    limit: int = 200,
    _teacher: Identity = Depends(require_teacher),
):
    """Returns scraped kompege variants for the given EGE task number.

    The UI shows these as starter-templates the teacher can click to auto-populate slots
    (per-family extractors on the frontend). Empty list = no corpus on disk yet.
    """
    return _load_kompege_presets(task_number)[: max(0, limit)]


@app.get("/exam-tracks")
def list_exam_tracks(db: DBSession = Depends(get_db)):
    """All study tracks (ОГЭ, ЕГЭ, классы школы) for the constructor's tab/class picker.

    Frontend renders one tab per track sorted by sort_order. Tracks with is_exam=True
    show a 1..task_count grid (ОГЭ/ЕГЭ); is_exam=False tracks (school grades) render
    a topic list instead. Seeded in migration 031.
    """
    from server.models import ExamTrack
    tracks = db.query(ExamTrack).order_by(ExamTrack.sort_order, ExamTrack.id).all()
    return [
        {
            "id": t.id,
            "slug": t.slug,
            "title": t.title,
            "short_title": t.short_title,
            "task_count": t.task_count,
            "sort_order": t.sort_order,
            "icon": t.icon,
            "color": t.color,
            "is_exam": t.is_exam,
        }
        for t in tracks
    ]


@app.get("/bank/topics")
def list_bank_topics(db: DBSession = Depends(get_db)):
    """Returns the topic taxonomy tree (flat, with parent_id) for tagging and filtering."""
    topics = db.query(TaskTopic).order_by(TaskTopic.sort_order, TaskTopic.id).all()
    return [
        {
            "id": t.id,
            "slug": t.slug,
            "title": t.title,
            "parent_id": t.parent_id,
            "oge_task_number": t.oge_task_number,
            "sort_order": t.sort_order,
            "meta": load_json(t.meta_json, {}),
        }
        for t in topics
    ]


@app.get("/bank/tasks")
def list_bank_tasks(
    oge_task_number: int | None = None,
    exam_task_number: int | None = None,
    task_source: str | None = None,
    difficulty: str | None = None,
    topic_slug: str | None = None,
    q: str | None = None,
    db: DBSession = Depends(get_db),
):
    """Lists published bank tasks (answer-free), filterable by number / difficulty / topic / source."""
    query = db.query(Task).filter(Task.bank_status == "published")
    if exam_task_number is not None:
        query = query.filter(
            or_(Task.exam_task_number == exam_task_number, Task.oge_task_number == exam_task_number)
        )
    elif oge_task_number is not None:
        query = query.filter(Task.oge_task_number == oge_task_number)
    if task_source:
        query = query.filter(Task.task_source == task_source)
    if difficulty:
        query = query.filter(Task.difficulty == difficulty)
    if topic_slug:
        query = (
            query.join(TaskTopicLink, TaskTopicLink.task_id == Task.id)
            .join(TaskTopic, TaskTopic.id == TaskTopicLink.topic_id)
            .filter(TaskTopic.slug == topic_slug)
        )
    if q:
        query = query.filter(Task.title.ilike(f"%{q}%"))
    tasks = query.order_by(Task.id.desc()).all()
    result = []
    for task in tasks:
        topic_titles = [
            {"slug": link.topic.slug, "title": link.topic.title, "is_primary": link.is_primary}
            for link in task.topic_links
            if link.topic is not None
        ]
        result.append(_serialize_bank_task(task, topic_titles))
    return result


class FreeformTaskRequest(BaseModel):
    title: str
    oge_task_number: int | None = None
    difficulty: str = "easy"
    stem_html: str
    answer_type: str
    answer: str
    widget_type: str
    widget_config: dict = Field(default_factory=dict)


@app.post("/bank/tasks/freeform", status_code=201)
def create_freeform_task_endpoint(
    payload: FreeformTaskRequest,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Creates a freeform task with rich-text content (teacher-authored)."""
    task = task_bank.create_freeform_task(
        db,
        title=payload.title,
        stem_html=payload.stem_html,
        answer=payload.answer,
        answer_type=payload.answer_type,
        widget_type=payload.widget_type,
        widget_config=payload.widget_config,
        oge_task_number=payload.oge_task_number,
        difficulty=payload.difficulty,
    )
    db.commit()
    db.refresh(task)
    return {
        "id": task.id,
        "title": task.title,
        "oge_task_number": task.oge_task_number,
        "difficulty": task.difficulty,
        "answer_format": task.answer_format,
    }


@app.get("/bank/tasks/{task_id}/full")
def get_bank_task_full(task_id: int, db: DBSession = Depends(get_db)):
    """Returns the full freeform task payload (including answer) for the teacher editor."""
    task = db.get(Task, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    return task_bank.load_freeform_task(task)


@app.patch("/bank/tasks/{task_id}")
def update_freeform_task_endpoint(
    task_id: int,
    payload: FreeformTaskRequest,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Updates an existing freeform task in place (teacher-authored edits)."""
    task = db.get(Task, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    task_bank.update_freeform_task(
        db,
        task,
        title=payload.title,
        stem_html=payload.stem_html,
        answer=payload.answer,
        answer_type=payload.answer_type,
        widget_config=payload.widget_config,
        oge_task_number=payload.oge_task_number,
        difficulty=payload.difficulty,
    )
    db.commit()
    db.refresh(task)
    return {
        "id": task.id,
        "title": task.title,
        "oge_task_number": task.oge_task_number,
        "difficulty": task.difficulty,
        "answer_format": task.answer_format,
    }


@app.delete("/bank/tasks/{task_id}", status_code=204)
def delete_bank_task(task_id: int, db: DBSession = Depends(get_db)):
    """Soft-deletes a bank task by setting bank_status to 'archived'."""
    task = db.get(Task, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    task.bank_status = "archived"
    db.commit()


@app.post("/bank/tasks/{task_id}/publish")
def publish_bank_task(task_id: int, db: DBSession = Depends(get_db)):
    """Publishes a bank task by setting bank_status to 'published'."""
    task = db.get(Task, task_id)
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    task.bank_status = "published"
    db.commit()
    return {"ok": True, "task_id": task.id}


@app.get("/bank/tasks/{task_id}/widget")
def get_bank_task_widget(task_id: int, db: DBSession = Depends(get_db)):
    """Returns the CLIENT-SAFE widget spec for dropping a bank task into a lesson (no answer)."""
    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    return task_bank.task_to_widget(task)


def _primary_topic_slug(task: Task) -> str | None:
    """The task's primary topic slug (denormalized onto each attempt for cheap stats grouping)."""
    links = task.topic_links or []
    primary = next((l for l in links if l.is_primary), None)
    link = primary or (links[0] if links else None)
    return link.topic.slug if link and link.topic else None


def _score_for_attempt(base_pts: float, attempt_number: int) -> float:
    """Points for a correct answer on the given attempt, rounded UP to 2 dp (student's favour).

    Penalty: each retry halves the value.  1st → 100 %, 2nd → 50 %, 3rd → 25 %, …
    """
    raw = base_pts * (0.5 ** (attempt_number - 1))
    return math.ceil(raw * 100) / 100


def _star_prob(attempt_number: int) -> float:
    """Probability that a flying star is offered on this attempt.  70 % on 1st, halving each retry."""
    return 0.7 * (0.5 ** (attempt_number - 1))


def _apply_grade(total_score: float, intervals: list[dict]) -> str | None:
    """Returns the grade label for a score given a descending list of {min_score, grade} intervals."""
    for iv in sorted(intervals, key=lambda x: x["min_score"], reverse=True):
        if total_score >= iv["min_score"]:
            return str(iv["grade"])
    return None


def _record_attempt(
    db: DBSession,
    identity: Identity | None,
    task: Task,
    answer,
    correct: bool,
    lesson_run_id: int | None,
    scene_id: int | None,
) -> dict | None:
    """Persists a graded answer against the student's roster identity. No-op for anonymous callers.

    Returns {attempt_number, score_earned, star_available} for the grade response, or None.
    """
    if not (identity and identity.is_student and identity.subject_id):
        return None

    # How many times has this student attempted this exact task before?
    prior_count = (
        db.query(TaskAttempt)
        .filter(TaskAttempt.student_id == identity.subject_id, TaskAttempt.task_id == task.id)
        .count()
    )
    attempt_number = prior_count + 1

    base_pts = 1.0
    if lesson_run_id:
        score_cfg = (
            db.query(LessonScoreConfig)
            .filter(LessonScoreConfig.lesson_run_id == lesson_run_id)
            .first()
        )
        if score_cfg:
            base_pts = score_cfg.base_points_per_task

    score = _score_for_attempt(base_pts, attempt_number) if correct else 0.0
    stars = task_bank.reward_tenths_for(task) if correct else 0
    star_available = correct and (random.random() < _star_prob(attempt_number))
    answer_text = None if answer is None else str(answer)[:2000]

    db.add(
        TaskAttempt(
            student_id=identity.subject_id,
            task_id=task.id,
            lesson_run_id=lesson_run_id,
            scene_id=scene_id,
            oge_task_number=task.oge_task_number,
            topic_slug=_primary_topic_slug(task),
            answer_text=answer_text,
            is_correct=bool(correct),
            stars_tenths=stars,
            attempt_number=attempt_number,
            score_earned=score,
            star_available=star_available,
            star_claimed=False,
        )
    )
    db.commit()
    return {"attempt_number": attempt_number, "score_earned": score, "star_available": star_available}


@app.post("/bank/tasks/{task_id}/grade")
def grade_bank_task(
    task_id: int,
    payload: BankGradeRequest,
    identity: Identity | None = Depends(optional_identity),
    db: DBSession = Depends(get_db),
):
    """Grades a student's answer server-side. Returns only correctness — never the answer.

    When an authenticated student grades inside a live lesson, the attempt is persisted (with the
    lesson_run_id/scene_id from the payload) so it shows up in their stats and the teacher dashboard.
    """
    # Grading is a student-facing action; teacher tokens are rejected up-front so a teacher
    # accidentally hitting this endpoint never pollutes their own attempt history.
    if identity and identity.is_teacher:
        raise HTTPException(status_code=403, detail="Grading is for students")
    task = db.query(Task).filter(Task.id == task_id).first()
    if not task:
        raise HTTPException(status_code=404, detail="Task not found")
    correct = task_bank.grade_task_answer(task, payload.answer)
    scoring = _record_attempt(db, identity, task, payload.answer, correct, payload.lesson_run_id, payload.scene_id)
    attempt_number = int(scoring.get("attempt_number", 1)) if scoring else 1
    from shared.phrase_bank import feedback_event, pick as phrase_pick, topic_key_for_oge_task
    topic_key = topic_key_for_oge_task(task.oge_task_number)
    voice_seed = f"{identity.subject_id if identity else 'anon'}:{task.id}:{attempt_number}"
    voice_line = phrase_pick(topic_key, feedback_event(correct, attempt_number), seed=voice_seed)
    # [LOGIC-ANCHOR] oge_task_number is returned so the web client can pick the right
    # ui_labels key (task.correct.N / task.incorrect.N) without a second fetch.
    resp: dict = {"correct": correct, "oge_task_number": task.oge_task_number}
    if voice_line:
        resp["voice_line"] = voice_line
    if scoring:
        resp.update(scoring)
    return resp


@app.post("/bank/tasks/{task_id}/claim-star")
def claim_star(
    task_id: int,
    identity: Identity = Depends(require_student),
    db: DBSession = Depends(get_db),
):
    """Student claims the flying-star bonus (+0.05) for their most recent correct attempt on a task.

    The server must have flagged star_available=True on that attempt, and it must not have been
    claimed yet.  A 60-second window prevents retroactive claims after the animation is gone.
    """
    from datetime import timezone
    cutoff = datetime.utcnow() - timedelta(seconds=60)
    attempt = (
        db.query(TaskAttempt)
        .filter(
            TaskAttempt.student_id == identity.subject_id,
            TaskAttempt.task_id == task_id,
            TaskAttempt.star_available == True,  # noqa: E712
            TaskAttempt.star_claimed == False,   # noqa: E712
            TaskAttempt.created_at >= cutoff,
        )
        .order_by(TaskAttempt.created_at.desc())
        .first()
    )
    if not attempt:
        raise HTTPException(status_code=404, detail="No claimable star found")
    attempt.score_earned = round(attempt.score_earned + 0.05, 2)
    attempt.star_claimed = True
    db.commit()
    return {"score_earned": attempt.score_earned, "claimed": True}


# ---------------------------------------------------------------------------
# Task templates — parametric OGE variant builder
# ---------------------------------------------------------------------------

@app.get("/templates")
def list_templates(
    oge_task_number: int | None = None,
    track: str | None = None,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Lists published task templates, filtered by OGE task number and/or track slug.

    `track` filters by ExamTrack.slug (e.g. "oge", "ege"). Constructor UI passes this
    when the teacher is inside a class-track view so they only see the templates for
    that track.
    """
    from server.models import TaskTemplate, ExamTrack
    q = db.query(TaskTemplate).filter(TaskTemplate.status == "published")
    if oge_task_number is not None:
        q = q.filter(TaskTemplate.oge_task_number == oge_task_number)
    if track is not None:
        track_row = db.query(ExamTrack).filter(ExamTrack.slug == track).first()
        if not track_row:
            return []
        q = q.filter(TaskTemplate.track_id == track_row.id)
    templates = q.order_by(TaskTemplate.exam_task_number, TaskTemplate.oge_task_number).all()
    return [_serialize_template(t) for t in templates]


@app.get("/templates/{template_id}")
def get_template(
    template_id: int,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Returns one template with its full slot definition."""
    from server.models import TaskTemplate
    t = db.query(TaskTemplate).filter(TaskTemplate.id == template_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Template not found")
    return _serialize_template(t)


@app.post("/templates/{template_id}/preview")
def preview_template(
    template_id: int,
    payload: TemplatePreviewRequest,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Renders a task variant without saving — for live preview in the editor UI."""
    from server.models import TaskTemplate
    t = db.query(TaskTemplate).filter(TaskTemplate.id == template_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Template not found")
    tj = load_json(t.template_json, {})
    errors = template_engine.validate_slots(tj, payload.slot_values)
    if errors:
        raise HTTPException(status_code=422, detail=errors)
    return template_engine.preview(tj, payload.slot_values, payload.extra_text)


@app.post("/templates/{template_id}/generate", status_code=201)
def generate_from_template(
    template_id: int,
    payload: TemplateGenerateRequest,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Creates a Task variant from a template + slot values and optionally adds it to a lesson.

    Idempotent by content_hash — repeated calls with the same slots return the existing task.
    Returns the widget spec (safe, no answer) plus the new task_id and content_hash.
    Also returns already_in_lesson: true if the task was already present in the given lesson.
    """
    from server.models import TaskTemplate, LessonScene, LessonWidget
    t = db.query(TaskTemplate).filter(TaskTemplate.id == template_id).first()
    if not t:
        raise HTTPException(status_code=404, detail="Template not found")

    tj = load_json(t.template_json, {})
    errors = template_engine.validate_slots(tj, payload.slot_values)
    if errors:
        raise HTTPException(status_code=422, detail=errors)

    task = template_engine.generate_variant(db, t, payload.slot_values, payload.extra_text)
    db.commit()
    db.refresh(task)

    widget_spec = task_bank.task_to_widget(task)
    already_in_lesson = False

    if payload.lesson_id:
        lesson = _get_lesson_or_404(payload.lesson_id, db)
        # Check dedup by content_hash across all widgets in this lesson
        existing_task_ids = {
            w.config_json and load_json(w.config_json, {}).get("task_id")
            for scene in lesson.scenes
            for w in scene.widgets
        }
        if task.id in existing_task_ids:
            already_in_lesson = True
        else:
            # Add to the first scene (or create a new one if no scenes exist)
            if not lesson.scenes:
                scene = LessonScene(
                    lesson_id=lesson.id,
                    title="Задания",
                    order_index=0,
                    notes_text="",
                )
                db.add(scene)
                db.flush()
            else:
                scene = sorted(lesson.scenes, key=lambda s: s.order_index)[0]

            max_order = max((w.order_index for w in scene.widgets), default=-1)
            widget = LessonWidget(
                scene_id=scene.id,
                widget_type=widget_spec["widget_type"],
                title=widget_spec["title"],
                order_index=max_order + 1,
                config_json=dump_json(widget_spec["config"]),
            )
            db.add(widget)
            db.commit()

    return {
        "task_id": task.id,
        "content_hash": task.content_hash,
        "already_in_lesson": already_in_lesson,
        "widget": widget_spec,
    }


# ---------------------------------------------------------------------------
# EGE numeric-file generator (Задания 17/25/26/27)
# ---------------------------------------------------------------------------

class EgeFileGenerateRequest(BaseModel):
    n: int = Field(ge=1, le=100_000)
    value_min: int
    value_max: int
    seed: int = 42
    condition_id: str
    params: dict = Field(default_factory=dict)


@app.get("/ege-files/conditions")
def list_ege_file_conditions(_teacher: Identity = Depends(require_teacher)):
    """Catalogue of supported wordings for file-based tasks (17/25/26/27)."""
    from server.ege_files import CONDITIONS
    return [
        {
            "id": c.id,
            "label": c.label,
            "description": c.description,
            "params": [
                {"id": p.id, "label": p.label, "type": p.type, "default": p.default}
                for p in c.params
            ],
        }
        for c in CONDITIONS.values()
    ]


@app.post("/ege-files/generate")
def generate_ege_file(
    payload: EgeFileGenerateRequest,
    _teacher: Identity = Depends(require_teacher),
):
    """Generate a deterministic .txt file + canonical answer for the chosen condition."""
    from server.ege_files import FileSpec, TaskSpec, generate
    if payload.value_min > payload.value_max:
        raise HTTPException(status_code=422, detail="value_min must be ≤ value_max")
    spec = TaskSpec(
        file=FileSpec(
            n=payload.n,
            value_min=payload.value_min,
            value_max=payload.value_max,
            seed=payload.seed,
        ),
        condition_id=payload.condition_id,
        params=payload.params,
    )
    try:
        text, answer = generate(spec)
    except KeyError as e:
        raise HTTPException(status_code=422, detail=str(e))
    return {"file_text": text, "answer": answer}


# ---------------------------------------------------------------------------
# Trace pairs API (Задание 6 — генерация пар)
# ---------------------------------------------------------------------------

@app.get("/trace-pairs/sets")
def get_trace_pair_sets(
    _teacher: Identity = Depends(require_teacher),
):
    """Возвращает список доступных наборов пар для задания 6."""
    from server.trace_pairs import get_pair_sets_summary
    return get_pair_sets_summary()


@app.get("/trace-pairs/conditions")
def get_trace_conditions(
    _teacher: Identity = Depends(require_teacher),
):
    """Возвращает список доступных условий для задания 6."""
    from server.trace_pairs import get_conditions_summary
    return get_conditions_summary()


@app.get("/trace-pairs/table")
def get_trace_pairs_table(
    _teacher: Identity = Depends(require_teacher),
):
    """Возвращает полную таблицу всех комбинаций наборов пар и условий с ответами."""
    from server.trace_pairs import get_all_combinations
    return get_all_combinations()


class TracePairsGenerateRequest(BaseModel):
    condition_id: str
    pair_set_id: str | None = None
    count: int = 9
    target_yes: int | None = None
    seed: int | None = None


@app.post("/trace-pairs/generate")
def generate_trace_pairs(
    payload: TracePairsGenerateRequest,
    _teacher: Identity = Depends(require_teacher),
):
    """Генерирует пары для задания 6 с указанными параметрами.

    Возвращает пары, ответ и trace_json для использования в шаблоне.
    """
    from server.trace_pairs import generate_pairs_for_condition, pairs_to_trace_json

    try:
        result = generate_pairs_for_condition(
            condition_id=payload.condition_id,
            pair_set_id=payload.pair_set_id,
            count=payload.count,
            target_yes=payload.target_yes,
            seed=payload.seed,
        )
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))

    trace_json = pairs_to_trace_json(
        pairs=result["pairs"],
        condition_id=payload.condition_id,
        mode="count",
    )

    return {
        "pairs": result["pairs"],
        "pairs_str": result["pairs_str"],
        "answer": result["answer"],
        "count": result["count"],
        "condition": {
            "id": result["condition"]["id"],
            "label": result["condition"]["label"],
            "difficulty": result["condition"]["difficulty"],
        },
        "trace_json": trace_json,
    }


def _serialize_template(t) -> dict:
    """Safe serialization of a TaskTemplate for client consumption."""
    from server.lesson_mode import load_json as _lj
    tj = _lj(t.template_json, {})
    return {
        "id": t.id,
        "title": t.title,
        "oge_task_number": t.oge_task_number,
        "exam_task_number": t.exam_task_number,
        "difficulty": t.difficulty or "easy",
        "task_family": t.widget_type or "",
        "slots": tj.get("slots", []),
        "stem_template": tj.get("stem_template", ""),
        "question": tj.get("question", ""),
        "answer_format": tj.get("answer_format", ""),
        "status": t.status,
    }


# ---------------------------------------------------------------------------
# Statistics — student cabinet ("что сделал / понял / выучил") & teacher drill-down
#
# Everything aggregates from task_attempts (denormalized at grade time) plus the live star totals
# on lesson_participant_states, so a student's own /me/stats and the teacher's per-student view
# share one shape and one code path (_student_stats).
# ---------------------------------------------------------------------------

# A topic counts as "learned" once the student has a real track record on it, not a lucky guess.
_MASTERY_MIN_ATTEMPTS = 3
_MASTERY_MIN_ACCURACY = 0.75


def _accuracy(correct: int, attempts: int) -> float:
    return round(correct / attempts, 3) if attempts else 0.0


def _student_stats(db: DBSession, student: Student) -> dict:
    """Per-student statistics: totals, breakdown by ОГЭ task number and topic, and a daily timeline.

    Pure aggregation over the student's own rows — safe to expose to the student themselves and to
    reuse for the teacher's drill-down. Done in Python (classroom-scale data) for readability.
    """
    attempts = db.query(TaskAttempt).filter(TaskAttempt.student_id == student.id).all()
    total = len(attempts)
    correct = sum(1 for a in attempts if a.is_correct)
    unique_tasks = len({a.task_id for a in attempts if a.task_id})
    total_score = round(sum(a.score_earned or 0.0 for a in attempts), 2)

    by_oge: dict[int, dict] = {}
    by_topic: dict[str, dict] = {}
    timeline: dict[str, dict] = {}
    for a in attempts:
        ok = 1 if a.is_correct else 0
        sc = a.score_earned or 0.0
        if a.oge_task_number is not None:
            d = by_oge.setdefault(a.oge_task_number, {"attempts": 0, "correct": 0, "score": 0.0})
            d["attempts"] += 1
            d["correct"] += ok
            d["score"] += sc
        if a.topic_slug:
            d = by_topic.setdefault(a.topic_slug, {"attempts": 0, "correct": 0, "score": 0.0})
            d["attempts"] += 1
            d["correct"] += ok
            d["score"] += sc
        if a.created_at:
            day = a.created_at.date().isoformat()
            d = timeline.setdefault(day, {"attempts": 0, "correct": 0, "score": 0.0})
            d["attempts"] += 1
            d["correct"] += ok
            d["score"] += sc

    # Resolve topic titles in one query.
    titles: dict[str, str] = {}
    if by_topic:
        for t in db.query(TaskTopic).filter(TaskTopic.slug.in_(list(by_topic.keys()))).all():
            titles[t.slug] = t.title

    by_oge_list = [
        {"oge_task_number": k, "attempts": v["attempts"], "correct": v["correct"],
         "accuracy": _accuracy(v["correct"], v["attempts"]),
         "score_earned": round(v["score"], 2)}
        for k, v in sorted(by_oge.items())
    ]
    by_topic_list = [
        {"topic_slug": slug, "title": titles.get(slug, slug),
         "attempts": v["attempts"], "correct": v["correct"],
         "accuracy": _accuracy(v["correct"], v["attempts"]),
         "score_earned": round(v["score"], 2),
         "mastered": v["attempts"] >= _MASTERY_MIN_ATTEMPTS
                     and _accuracy(v["correct"], v["attempts"]) >= _MASTERY_MIN_ACCURACY}
        for slug, v in sorted(by_topic.items(), key=lambda kv: -kv[1]["attempts"])
    ]
    timeline_list = [
        {"date": day, "attempts": v["attempts"], "correct": v["correct"],
         "score": round(v["score"], 2)}
        for day, v in sorted(timeline.items())
    ]

    # Live star total + lessons attended come from participant state (one row per run the student joined).
    pstates = (
        db.query(LessonParticipantState)
        .join(SessionModel, LessonParticipantState.session_id == SessionModel.id)
        .filter(SessionModel.student_id == student.id)
        .all()
    )
    stars_tenths = sum(p.stars_tenths or 0 for p in pstates)
    lessons = len({p.lesson_run_id for p in pstates})

    return {
        "student": {"id": student.id, "name": student.name, "class_name": student.class_name},
        "totals": {
            "attempts": total,
            "correct": correct,
            "accuracy": _accuracy(correct, total),
            "unique_tasks": unique_tasks,
            "stars_tenths": stars_tenths,
            "lessons": lessons,
            "mastered_topics": sum(1 for t in by_topic_list if t["mastered"]),
            "total_score": total_score,
        },
        "by_oge": by_oge_list,
        "by_topic": by_topic_list,
        "timeline": timeline_list,
    }


@app.get("/me/stats")
def my_stats(identity: Identity = Depends(require_student), db: DBSession = Depends(get_db)):
    """The signed-in student's own statistics window."""
    student = db.query(Student).filter(Student.id == identity.subject_id).first()
    if not student:
        raise HTTPException(status_code=404, detail="Ученик не найден")
    return _student_stats(db, student)


@app.get("/me/homework")
def my_homework(identity: Identity = Depends(require_student), db: DBSession = Depends(get_db)):
    """Returns uncompleted homework runs and missed lessons for the signed-in student's class.

    Homework = runs whose snapshot contains at least one scene with scene_type="homework".
    Missed = runs for the student's class where the student has no participant record.
    """
    student = db.query(Student).filter(Student.id == identity.subject_id).first()
    if not student:
        raise HTTPException(status_code=404, detail="Ученик не найден")

    class_name = student.class_name
    all_class_runs = (
        db.query(LessonRun)
        .filter(LessonRun.class_name == class_name)
        .order_by(LessonRun.started_at.desc())
        .all()
    )

    student_sessions = (
        db.query(SessionModel.id)
        .filter(SessionModel.student_id == student.id)
        .all()
    )
    student_session_ids = [s.id for s in student_sessions]

    homework_items = []
    missed_items = []

    for run in all_class_runs:
        snapshot = load_json(run.lesson_snapshot_json, {})
        scenes = snapshot.get("scenes", [])
        has_homework_scene = any(
            s.get("scene_type") == "homework" for s in scenes if isinstance(s, dict)
        )

        participant = None
        if student_session_ids:
            participant = (
                db.query(LessonParticipantState)
                .filter(
                    LessonParticipantState.lesson_run_id == run.id,
                    LessonParticipantState.session_id.in_(student_session_ids),
                )
                .first()
            )

        if has_homework_scene:
            completed = False
            stars = 0
            if participant:
                progress = load_json(participant.progress_json, {})
                homework_scenes = [s for s in scenes if isinstance(s, dict) and s.get("scene_type") == "homework"]
                total_widgets = sum(len(s.get("widgets", [])) for s in homework_scenes)
                solved = 0
                for s in homework_scenes:
                    scene_id = str(s.get("id", ""))
                    scene_progress = progress.get(scene_id, {})
                    for w_state in scene_progress.values():
                        if isinstance(w_state, dict) and w_state.get("completed"):
                            solved += 1
                completed = total_widgets > 0 and solved >= total_widgets
                stars = participant.stars_tenths or 0

            homework_items.append({
                "run_id": run.id,
                "lesson_title": run.lesson.title if run.lesson else "",
                "class_name": run.class_name,
                "status": run.status,
                "completed": completed,
                "stars_tenths": stars,
                "started_at": run.started_at.isoformat() if run.started_at else None,
                "ended_at": run.ended_at.isoformat() if run.ended_at else None,
            })
        elif not participant:
            missed_items.append({
                "run_id": run.id,
                "lesson_title": run.lesson.title if run.lesson else "",
                "class_name": run.class_name,
                "status": run.status,
                "started_at": run.started_at.isoformat() if run.started_at else None,
                "ended_at": run.ended_at.isoformat() if run.ended_at else None,
            })

    return {"homework": homework_items, "missed": missed_items}


@app.get("/teacher/students/{student_id}/stats")
def teacher_student_stats(
    student_id: int,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Teacher drill-down into one student — same shape as /me/stats, so the UI reuses one view."""
    student = db.query(Student).filter(Student.id == student_id).first()
    if not student:
        raise HTTPException(status_code=404, detail="Ученик не найден")
    return _student_stats(db, student)


@app.get("/teacher/overview")
def teacher_overview(
    class_name: str | None = None,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Class dashboard: per-student summary, class-wide ОГЭ/topic heatmaps, and an at-risk count.

    A student is "at risk" if they have not engaged at all, or have a real track record that is
    mostly wrong (>= 3 attempts under 50% correct) — the two signals a teacher acts on first.
    """
    norm = class_name.strip().upper() if class_name else None
    roster = db.query(Student)
    if norm:
        roster = roster.filter(Student.class_name == norm)
    students = roster.order_by(Student.class_name, Student.name).all()
    ids = [s.id for s in students]

    attempts = (
        db.query(TaskAttempt).filter(TaskAttempt.student_id.in_(ids)).all() if ids else []
    )
    pstates = (
        db.query(
            SessionModel.student_id,
            LessonParticipantState.lesson_run_id,
            LessonParticipantState.stars_tenths,
        )
        .join(LessonParticipantState, LessonParticipantState.session_id == SessionModel.id)
        .filter(SessionModel.student_id.in_(ids))
        .all()
        if ids
        else []
    )

    per: dict[int, dict] = {sid: {"attempts": 0, "correct": 0, "stars": 0, "runs": set(), "score": 0.0} for sid in ids}
    by_oge: dict[int, dict] = {}
    by_topic: dict[str, dict] = {}
    for a in attempts:
        ok = 1 if a.is_correct else 0
        p = per[a.student_id]
        p["attempts"] += 1
        p["correct"] += ok
        p["score"] += a.score_earned or 0.0
        if a.oge_task_number is not None:
            d = by_oge.setdefault(a.oge_task_number, {"attempts": 0, "correct": 0})
            d["attempts"] += 1
            d["correct"] += ok
        if a.topic_slug:
            d = by_topic.setdefault(a.topic_slug, {"attempts": 0, "correct": 0})
            d["attempts"] += 1
            d["correct"] += ok
    for student_id, lesson_run_id, stars in pstates:
        p = per[student_id]
        p["stars"] += stars or 0
        p["runs"].add(lesson_run_id)

    titles: dict[str, str] = {}
    if by_topic:
        for t in db.query(TaskTopic).filter(TaskTopic.slug.in_(list(by_topic.keys()))).all():
            titles[t.slug] = t.title

    student_rows = []
    for s in students:
        p = per[s.id]
        acc = _accuracy(p["correct"], p["attempts"])
        at_risk = p["attempts"] == 0 or (p["attempts"] >= 3 and acc < 0.5)
        student_rows.append({
            "id": s.id,
            "name": s.name,
            "class_name": s.class_name,
            "attempts": p["attempts"],
            "correct": p["correct"],
            "accuracy": acc,
            "stars_tenths": p["stars"],
            "lessons": len(p["runs"]),
            "total_score": round(p["score"], 2),
            "last_seen": s.last_seen.isoformat() if s.last_seen else None,
            "at_risk": at_risk,
        })

    total_attempts = sum(p["attempts"] for p in per.values())
    total_correct = sum(p["correct"] for p in per.values())
    active = [r for r in student_rows if r["attempts"] > 0]
    avg_accuracy = round(sum(r["accuracy"] for r in active) / len(active), 3) if active else 0.0

    return {
        "class_name": norm,
        "totals": {
            "students": len(students),
            "attempts": total_attempts,
            "correct": total_correct,
            "accuracy": _accuracy(total_correct, total_attempts),
            "avg_accuracy": avg_accuracy,
            "at_risk": sum(1 for r in student_rows if r["at_risk"]),
        },
        "students": student_rows,
        "by_oge": [
            {"oge_task_number": k, "attempts": v["attempts"], "correct": v["correct"],
             "accuracy": _accuracy(v["correct"], v["attempts"])}
            for k, v in sorted(by_oge.items())
        ],
        "by_topic": [
            {"topic_slug": k, "title": titles.get(k, k), "attempts": v["attempts"],
             "correct": v["correct"], "accuracy": _accuracy(v["correct"], v["attempts"])}
            for k, v in sorted(by_topic.items(), key=lambda kv: -kv[1]["attempts"])
        ],
    }


# ---------------------------------------------------------------------------
# Lesson-run statistics (per-session breakdown for teacher)
# ---------------------------------------------------------------------------

def _serialize_score_config(cfg: LessonScoreConfig) -> dict:
    return {
        "id": cfg.id,
        "teacher_id": cfg.teacher_id,
        "lesson_run_id": cfg.lesson_run_id,
        "name": cfg.name,
        "base_points_per_task": cfg.base_points_per_task,
        "intervals": load_json(cfg.intervals_json, []),
        "created_at": cfg.created_at.isoformat() if cfg.created_at else None,
    }


@app.get("/teacher/lessons/{lesson_run_id}/stats")
def lesson_run_stats(
    lesson_run_id: int,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Per-task, per-student breakdown for a lesson run.

    Returns a grid: rows = students, columns = tasks attempted in this run.
    Includes the score config attached to this run if one exists.
    """
    run = db.query(LessonRun).filter(LessonRun.id == lesson_run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Урок не найден")

    attempts = (
        db.query(TaskAttempt)
        .filter(TaskAttempt.lesson_run_id == lesson_run_id)
        .order_by(TaskAttempt.student_id, TaskAttempt.created_at)
        .all()
    )

    # Score config for this run (if any)
    cfg = db.query(LessonScoreConfig).filter(LessonScoreConfig.lesson_run_id == lesson_run_id).first()
    intervals = load_json(cfg.intervals_json, []) if cfg else []

    # Group by student, then by task (last attempt wins for scoring)
    from collections import defaultdict
    student_tasks: dict[int, dict[int, TaskAttempt]] = defaultdict(dict)
    student_ids: list[int] = []
    for a in attempts:
        if a.student_id not in student_tasks:
            student_ids.append(a.student_id)
        student_tasks[a.student_id][a.task_id or -a.id] = a  # last attempt per task

    # Fetch student names
    students_map = {
        s.id: s
        for s in db.query(Student).filter(Student.id.in_(student_ids)).all()
    } if student_ids else {}

    # All unique task_ids seen
    all_task_ids = sorted({a.task_id for a in attempts if a.task_id})

    by_task_acc: dict[int, dict] = {}
    for a in attempts:
        if not a.task_id:
            continue
        d = by_task_acc.setdefault(a.task_id, {
            "task_id": a.task_id,
            "oge_task_number": a.oge_task_number,
            "total_students": 0,
            "correct_count": 0,
            "total_score": 0.0,
        })
        d["total_students"] += 1
        if a.is_correct:
            d["correct_count"] += 1
        d["total_score"] += a.score_earned or 0.0

    student_rows = []
    for sid in student_ids:
        s = students_map.get(sid)
        task_map = student_tasks[sid]
        tasks_out = [
            {
                "task_id": a.task_id,
                "oge_task_number": a.oge_task_number,
                "attempt_number": a.attempt_number,
                "is_correct": a.is_correct,
                "score_earned": a.score_earned,
                "star_claimed": a.star_claimed,
            }
            for a in task_map.values()
        ]
        total_score = round(sum(a.score_earned or 0.0 for a in task_map.values()), 2)
        correct_count = sum(1 for a in task_map.values() if a.is_correct)
        grade = _apply_grade(total_score, intervals) if intervals else None
        student_rows.append({
            "id": sid,
            "name": s.name if s else str(sid),
            "class_name": s.class_name if s else "",
            "tasks": tasks_out,
            "total_score": total_score,
            "correct_count": correct_count,
            "grade": grade,
        })

    by_task_list = [
        {**v, "avg_score": round(v["total_score"] / v["total_students"], 2) if v["total_students"] else 0.0}
        for v in sorted(by_task_acc.values(), key=lambda x: x.get("oge_task_number") or 9999)
    ]

    return {
        "lesson_run_id": lesson_run_id,
        "students": student_rows,
        "by_task": by_task_list,
        "config": _serialize_score_config(cfg) if cfg else None,
    }


# ---------------------------------------------------------------------------
# Score configs — grade-interval tables (teacher CRUD)
# ---------------------------------------------------------------------------

class ScoreIntervalIn(BaseModel):
    min_score: float
    grade: str


class ScoreConfigCreate(BaseModel):
    lesson_run_id: int | None = None
    name: str | None = None
    base_points_per_task: float = Field(default=1.0, ge=0.1)
    intervals: list[ScoreIntervalIn] = []


@app.get("/teacher/score-configs")
def list_score_configs(
    lesson_run_id: int | None = None,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Lists the teacher's score configs, optionally filtered by lesson_run_id."""
    q = db.query(LessonScoreConfig).filter(LessonScoreConfig.teacher_id == teacher.teacher_id)
    if lesson_run_id is not None:
        q = q.filter(LessonScoreConfig.lesson_run_id == lesson_run_id)
    return [_serialize_score_config(c) for c in q.order_by(LessonScoreConfig.created_at.desc()).all()]


@app.post("/teacher/score-configs", status_code=201)
def create_score_config(
    payload: ScoreConfigCreate,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Creates a new score config (grade-interval table) for a lesson run or as a preset."""
    cfg = LessonScoreConfig(
        teacher_id=teacher.teacher_id,
        lesson_run_id=payload.lesson_run_id,
        name=payload.name,
        base_points_per_task=payload.base_points_per_task,
        intervals_json=dump_json(
            sorted([iv.model_dump() for iv in payload.intervals], key=lambda x: x["min_score"], reverse=True)
        ),
        created_at=datetime.utcnow(),
    )
    db.add(cfg)
    db.commit()
    db.refresh(cfg)
    return _serialize_score_config(cfg)


@app.put("/teacher/score-configs/{config_id}")
def update_score_config(
    config_id: int,
    payload: ScoreConfigCreate,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Updates an existing score config."""
    cfg = db.query(LessonScoreConfig).filter(
        LessonScoreConfig.id == config_id,
        LessonScoreConfig.teacher_id == teacher.teacher_id,
    ).first()
    if not cfg:
        raise HTTPException(status_code=404, detail="Config not found")
    cfg.lesson_run_id = payload.lesson_run_id
    cfg.name = payload.name
    cfg.base_points_per_task = payload.base_points_per_task
    cfg.intervals_json = dump_json(
        sorted([iv.model_dump() for iv in payload.intervals], key=lambda x: x["min_score"], reverse=True)
    )
    db.commit()
    return _serialize_score_config(cfg)


@app.delete("/teacher/score-configs/{config_id}")
def delete_score_config(
    config_id: int,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    cfg = db.query(LessonScoreConfig).filter(
        LessonScoreConfig.id == config_id,
        LessonScoreConfig.teacher_id == teacher.teacher_id,
    ).first()
    if not cfg:
        raise HTTPException(status_code=404, detail="Config not found")
    db.delete(cfg)
    db.commit()
    return {"ok": True, "deleted": config_id}


# ---------------------------------------------------------------------------
# Excel export
# ---------------------------------------------------------------------------

@app.get("/teacher/export/excel")
def export_excel(
    class_name: str | None = None,
    lesson_run_id: int | None = None,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Exports student statistics as a formatted Excel workbook.

    If lesson_run_id is given: per-task grade sheet for that run.
    If class_name is given (or neither): class-wide summary sheet.
    """
    import openpyxl
    from openpyxl.styles import Alignment, Font, PatternFill
    from openpyxl.utils import get_column_letter

    wb = openpyxl.Workbook()
    ws = wb.active

    HEADER_FONT = Font(bold=True, color="FFFFFF")
    HEADER_FILL = PatternFill("solid", fgColor="3B5BDB")
    CENTER = Alignment(horizontal="center", vertical="center")

    def _header_row(ws, values: list[str], row: int = 1):
        for col, val in enumerate(values, 1):
            cell = ws.cell(row=row, column=col, value=val)
            cell.font = HEADER_FONT
            cell.fill = HEADER_FILL
            cell.alignment = CENTER

    def _autofit(ws):
        for col in ws.columns:
            max_len = max((len(str(c.value or "")) for c in col), default=8)
            ws.column_dimensions[get_column_letter(col[0].column)].width = min(max_len + 4, 40)

    if lesson_run_id:
        # --- Per-lesson-run sheet ---
        ws.title = "Урок"
        run = db.query(LessonRun).filter(LessonRun.id == lesson_run_id).first()

        attempts = (
            db.query(TaskAttempt)
            .filter(TaskAttempt.lesson_run_id == lesson_run_id)
            .order_by(TaskAttempt.student_id, TaskAttempt.created_at)
            .all()
        )
        cfg = db.query(LessonScoreConfig).filter(LessonScoreConfig.lesson_run_id == lesson_run_id).first()
        intervals = load_json(cfg.intervals_json, []) if cfg else []

        from collections import defaultdict
        student_tasks: dict[int, dict] = defaultdict(dict)
        student_order: list[int] = []
        all_task_ids_set: set = set()
        for a in attempts:
            if a.student_id not in student_tasks:
                student_order.append(a.student_id)
            student_tasks[a.student_id][a.task_id or -a.id] = a
            if a.task_id:
                all_task_ids_set.add((a.oge_task_number or 0, a.task_id))

        ordered_tasks = [tid for _, tid in sorted(all_task_ids_set)]
        oge_map = {a.task_id: a.oge_task_number for a in attempts if a.task_id}

        students_map = {
            s.id: s
            for s in db.query(Student).filter(Student.id.in_(student_order)).all()
        } if student_order else {}

        headers = ["Ученик", "Класс"] + [
            f"Зад.{oge_map.get(tid, tid)}" for tid in ordered_tasks
        ] + ["Итого", "Верно", "Оценка"]
        _header_row(ws, headers)

        for r, sid in enumerate(student_order, 2):
            s = students_map.get(sid)
            row_vals: list = [s.name if s else str(sid), s.class_name if s else ""]
            task_map = student_tasks[sid]
            total_score = 0.0
            correct_count = 0
            for tid in ordered_tasks:
                a = task_map.get(tid)
                if a:
                    sc = a.score_earned or 0.0
                    total_score += sc
                    correct_count += int(a.is_correct)
                    row_vals.append(f"{sc:.2f}" + (f" (п.{a.attempt_number})" if a.attempt_number > 1 else ""))
                else:
                    row_vals.append("—")
            total_score = round(total_score, 2)
            grade = _apply_grade(total_score, intervals) if intervals else "—"
            row_vals += [total_score, correct_count, grade]
            for col, val in enumerate(row_vals, 1):
                ws.cell(row=r, column=col, value=val)
    else:
        # --- Class summary sheet ---
        ws.title = "Сводка по классу"
        norm = class_name.strip().upper() if class_name else None
        roster_q = db.query(Student)
        if norm:
            roster_q = roster_q.filter(Student.class_name == norm)
        students = roster_q.order_by(Student.class_name, Student.name).all()
        ids = [s.id for s in students]
        attempts_all = (
            db.query(TaskAttempt).filter(TaskAttempt.student_id.in_(ids)).all() if ids else []
        )
        per: dict[int, dict] = {sid: {"attempts": 0, "correct": 0, "score": 0.0} for sid in ids}
        for a in attempts_all:
            p = per[a.student_id]
            p["attempts"] += 1
            if a.is_correct:
                p["correct"] += 1
            p["score"] += a.score_earned or 0.0

        headers = ["Ученик", "Класс", "Решений", "Верно", "Точность", "Итого баллов"]
        _header_row(ws, headers)
        for r, s in enumerate(students, 2):
            p = per[s.id]
            acc = round(p["correct"] / p["attempts"] * 100, 1) if p["attempts"] else 0.0
            ws.cell(row=r, column=1, value=s.name)
            ws.cell(row=r, column=2, value=s.class_name)
            ws.cell(row=r, column=3, value=p["attempts"])
            ws.cell(row=r, column=4, value=p["correct"])
            ws.cell(row=r, column=5, value=f"{acc}%")
            ws.cell(row=r, column=6, value=round(p["score"], 2))

    _autofit(ws)

    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    filename = f"teachereye_stats_{lesson_run_id or class_name or 'all'}.xlsx"
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ---------------------------------------------------------------------------
# Submission endpoints
# ---------------------------------------------------------------------------

@app.post("/submissions", status_code=201)
def create_submission(
    payload: SubmissionRequest,
    db: DBSession = Depends(get_db),
):
    """Accepts a student's solution and persists it immediately."""
    session = db.query(SessionModel).filter(SessionModel.id == payload.session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    if session.status != "active":
        raise HTTPException(status_code=409, detail="Session is already ended")

    submission = Submission(
        session_id=payload.session_id,
        task_id=payload.task_id,
        solution_text=payload.solution_text,
    )
    db.add(submission)
    db.commit()
    db.refresh(submission)

    return {"submission_id": submission.id, "status": "received"}


@app.get("/submissions/{submission_id}/feedback")
def get_submission_feedback(submission_id: int, db: DBSession = Depends(get_db)):
    """Legacy endpoint — AI feedback removed. Returns empty feedback."""
    submission = db.query(Submission).filter(Submission.id == submission_id).first()
    if not submission:
        raise HTTPException(status_code=404, detail="Submission not found")

    return {"ready": True, "feedback": None}


@app.get("/admin/sessions/{session_id}/submissions")
def list_session_submissions(
    session_id: int,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Returns all submissions for a session, ordered newest-first.

    Used by the admin dashboard to display full submission history for the
    selected student — not just the latest entry as returned by /admin/stats.
    """
    session = db.query(SessionModel).filter(SessionModel.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")

    submissions = (
        db.query(Submission)
        .filter(Submission.session_id == session_id)
        .order_by(Submission.submitted_at.desc())
        .all()
    )

    result = []
    for sub in submissions:
        task = db.query(Task).filter(Task.id == sub.task_id).first() if sub.task_id else None
        result.append({
            "submission_id": sub.id,
            "task_title": task.title if task else "(задание удалено)",
            "task_type": task.task_type if task else "",
            "solution_text": sub.solution_text or "",
            "ai_feedback": sub.ai_feedback,
            "submitted_at": sub.submitted_at.isoformat() if sub.submitted_at else None,
        })
    return result


@app.get("/sessions/{session_id}/status")
def get_session_status(session_id: int, db: DBSession = Depends(get_db)):
    """Returns the current status of a session for client-side polling.

    The student client calls this every 60 seconds. If status is 'terminated',
    the client immediately locks the UI without waiting for the timer to expire.
    """
    session = db.query(SessionModel).filter(SessionModel.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    return {"session_id": session_id, "status": session.status}


# ---------------------------------------------------------------------------
# Admin endpoints
# ---------------------------------------------------------------------------

@app.get("/admin/stats")
def admin_stats(_teacher: Identity = Depends(require_teacher), db: DBSession = Depends(get_db)):
    """Returns a full snapshot for the admin dashboard.

    For every student who has an active session, returns their online status,
    current task, latest submission text, and AI feedback.
    Students with ended sessions are included so the teacher sees the full class picture.
    """
    # [LOGIC-ANCHOR] Single query fan-out: students → sessions → latest submission per session.
    # Sorting by session start_time desc ensures we get the most recent session per student.
    online_cutoff = datetime.utcnow() - timedelta(seconds=_ONLINE_THRESHOLD_SECONDS)

    students = db.query(Student).all()
    result = []

    for student in students:
        # Latest session for this student.
        session = (
            db.query(SessionModel)
            .filter(SessionModel.student_id == student.id)
            .order_by(SessionModel.start_time.desc())
            .first()
        )
        if session is None:
            continue  # Student exists but has never started a session — skip.

        # Latest submission in that session.
        latest_sub = (
            db.query(Submission)
            .filter(Submission.session_id == session.id)
            .order_by(Submission.submitted_at.desc())
            .first()
        )

        task_title = None
        task_type = None
        if latest_sub and latest_sub.task_id:
            task = db.query(Task).filter(Task.id == latest_sub.task_id).first()
            if task:
                task_title = task.title
                task_type = task.task_type

        is_online = (
            student.last_seen is not None and student.last_seen >= online_cutoff
        )

        display = (
            class_display_code(student.class_name, session.session_code)
            if session.session_code is not None
            else None
        )
        result.append({
            "student_id": student.id,
            "student_name": student.name,
            "class_name": student.class_name or "",
            "last_seen": student.last_seen.isoformat() if student.last_seen else None,
            "online": is_online,
            "session_id": session.id,
            "session_code": session.session_code,
            "session_display_code": display,
            "session_status": session.status,
            "session_start": session.start_time.isoformat(),
            "duration_seconds": session.duration_seconds or SESSION_DURATION_SECONDS,
            "submission_id": latest_sub.id if latest_sub else None,
            "task_title": task_title,
            "task_type": task_type,
            "solution_text": latest_sub.solution_text if latest_sub else None,
            "ai_feedback": latest_sub.ai_feedback if latest_sub else None,
            "submitted_at": latest_sub.submitted_at.isoformat() if latest_sub else None,
        })

    # Sort: class name first (so the teacher sees all 8А together), then online status, then name.
    result.sort(key=lambda r: (r["class_name"], not r["online"], r["student_name"].lower()))
    return result


@app.post("/admin/sessions/{session_id}/terminate", status_code=200)
def terminate_session(
    session_id: int,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    """Forcibly terminates a student's active session from the teacher dashboard.

    Sets status to 'terminated' — a distinct state from 'ended' (natural timer expiry)
    so analytics can distinguish forced vs normal completion. The student client detects
    this via its 60-second poll of GET /sessions/{id}/status and locks the UI immediately.
    """
    session = db.query(SessionModel).filter(SessionModel.id == session_id).first()
    if not session:
        raise HTTPException(status_code=404, detail="Session not found")
    if session.status != "active":
        raise HTTPException(status_code=409, detail=f"Session is already '{session.status}'")

    # [LOGIC-ANCHOR] 'terminated' is the teacher-forced close; 'ended' is the natural timer expiry.
    session.status = "terminated"
    session.end_time = datetime.utcnow()
    db.commit()

    return {"session_id": session_id, "status": "terminated"}


@app.get("/admin/export/csv")
def export_csv(_teacher: Identity = Depends(require_teacher), db: DBSession = Depends(get_db)):
    """Exports all submissions from today as a UTF-8 CSV file.

    Columns: student_name, session_id, task_title, task_type,
             solution_text, ai_feedback, submitted_at.
    The browser/client receives a file download response.
    """
    today_start = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)

    submissions = (
        db.query(Submission)
        .filter(Submission.submitted_at >= today_start)
        .order_by(Submission.submitted_at)
        .all()
    )

    output = io.StringIO()
    writer = csv.writer(output, quoting=csv.QUOTE_ALL)
    writer.writerow([
        "student_name", "session_id", "task_title", "task_type",
        "solution_text", "ai_feedback", "submitted_at",
    ])

    for sub in submissions:
        session = db.query(SessionModel).filter(SessionModel.id == sub.session_id).first()
        student_name = session.student.name if session and session.student else ""
        task = db.query(Task).filter(Task.id == sub.task_id).first() if sub.task_id else None
        writer.writerow([
            student_name,
            sub.session_id,
            task.title if task else "",
            task.task_type if task else "",
            sub.solution_text or "",
            sub.ai_feedback or "",
            sub.submitted_at.isoformat() if sub.submitted_at else "",
        ])

    csv_bytes = output.getvalue().encode("utf-8-sig")  # utf-8-sig for Excel compatibility
    filename = f"teachereye_{datetime.utcnow().strftime('%Y%m%d')}.csv"
    return Response(
        content=csv_bytes,
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


# ---------------------------------------------------------------------------
# UI labels — DB-backed bundle for the web client (see shared/ui_labels.py).
# ---------------------------------------------------------------------------

@app.get("/teacher/phrase-bank")
def get_teacher_phrase_bank(_teacher: Identity = Depends(require_teacher)):
    from shared import phrase_bank

    return phrase_bank.load()


@app.put("/teacher/phrase-bank")
def save_teacher_phrase_bank(
    payload: PhraseBankSaveRequest,
    _teacher: Identity = Depends(require_teacher),
):
    from shared import phrase_bank

    try:
        phrase_bank.save(payload.bank)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail={"errors": str(exc).split("; ")})
    return {"ok": True, "errors": []}


@app.get("/labels")
def get_labels_bundle(db: DBSession = Depends(get_db)):
    """Returns the active UI labels bundle as { label_key: [variant0, variant1, ...] }.

    The web client fetches this once at boot (web/src/i18n/labels.ts). Variants are
    ordered by variant_idx so a stable seed always picks the same one. Empty bundle
    is a valid response (web falls back to the raw key — visible-in-UI).
    """
    rows = (
        db.query(UiLabel)
        .filter(UiLabel.status == "active")
        .order_by(UiLabel.label_key, UiLabel.variant_idx)
        .all()
    )
    bundle: dict[str, list[str]] = {}
    for row in rows:
        bundle.setdefault(row.label_key, []).append(row.text)
    return bundle
