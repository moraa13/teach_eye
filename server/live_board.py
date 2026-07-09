from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session as DBSession

from server.auth import Identity, require_teacher
from server.lesson_mode import dump_json, load_json, serialize_run
from server.models import (
    LessonRun,
    LessonRunBoardEvent,
    SessionLocal,
)
from server.main import get_db

router = APIRouter()

BOARD_EVENT_TYPES = {"stroke", "erase", "clear", "note_add", "note_update", "note_delete"}
MAX_POINTS_PER_SEGMENT = 2000
BOARD_PAGE_LIMIT = 500


def _get_run_or_404(run_id: int, db: DBSession) -> LessonRun:
    run = db.query(LessonRun).filter(LessonRun.id == run_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Lesson run not found")
    return run


def _require_run_owner(run: LessonRun, teacher: Identity) -> None:
    # Mirrors the ownership guard on the other /lesson-runs mutations (main.py):
    # only the teacher who owns the lesson may write to its live board.
    if run.lesson is None or run.lesson.teacher_id != teacher.teacher_id:
        raise HTTPException(status_code=403, detail="Это не ваш урок")


class BoardEventIn(BaseModel):
    event_type: str
    page_index: int = 0
    payload: dict[str, Any]


class BoardEventsRequest(BaseModel):
    events: list[BoardEventIn]


class BoardStateRequest(BaseModel):
    active: bool | None = None
    page: int | None = None
    add_page: bool | None = None


@router.get("/lesson-runs/{run_id}/board")
def get_board(
    run_id: int,
    since: int = 0,
    db: DBSession = Depends(get_db),
):
    run = _get_run_or_404(run_id, db)
    teacher_state = load_json(run.teacher_state_json, {})

    rows = (
        db.query(LessonRunBoardEvent)
        .filter(
            LessonRunBoardEvent.lesson_run_id == run_id,
            LessonRunBoardEvent.id > since,
        )
        .order_by(LessonRunBoardEvent.id)
        .limit(BOARD_PAGE_LIMIT)
        .all()
    )

    events = []
    last_seq = since
    for row in rows:
        events.append({
            "seq": row.id,
            "page": row.page_index,
            "type": row.event_type,
            "payload": load_json(row.payload_json, {}),
        })
        last_seq = row.id

    return {
        "events": events,
        "last_seq": last_seq,
        "active": teacher_state.get("board_active", False),
        "page": teacher_state.get("board_page", 0),
        "pages": teacher_state.get("board_pages", 1),
    }


@router.post("/lesson-runs/{run_id}/board/events")
def post_board_events(
    run_id: int,
    body: BoardEventsRequest,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    run = _get_run_or_404(run_id, db)
    _require_run_owner(run, _teacher)
    if run.status != "active":
        raise HTTPException(status_code=409, detail="Lesson run is not active")

    last_seq = 0
    for ev in body.events:
        if ev.event_type not in BOARD_EVENT_TYPES:
            raise HTTPException(status_code=400, detail=f"Unknown event_type: {ev.event_type}")
        if ev.event_type == "stroke":
            pts = ev.payload.get("points", [])
            if len(pts) > MAX_POINTS_PER_SEGMENT:
                raise HTTPException(
                    status_code=400,
                    detail=f"Too many points ({len(pts)} > {MAX_POINTS_PER_SEGMENT})",
                )
        row = LessonRunBoardEvent(
            lesson_run_id=run_id,
            page_index=ev.page_index,
            event_type=ev.event_type,
            payload_json=dump_json(ev.payload),
        )
        db.add(row)
        db.flush()
        last_seq = row.id

    db.commit()
    return {"last_seq": last_seq}


@router.post("/lesson-runs/{run_id}/board/state")
def set_board_state(
    run_id: int,
    body: BoardStateRequest,
    _teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    run = _get_run_or_404(run_id, db)
    _require_run_owner(run, _teacher)
    if run.status != "active":
        raise HTTPException(status_code=409, detail="Lesson run is not active")

    teacher_state = load_json(run.teacher_state_json, {})

    if body.active is not None:
        teacher_state["board_active"] = body.active
    if body.page is not None:
        teacher_state["board_page"] = body.page
    if body.add_page:
        current = teacher_state.get("board_pages", 1)
        teacher_state["board_pages"] = current + 1

    run.teacher_state_json = dump_json(teacher_state)
    db.commit()

    run = _get_run_or_404(run_id, db)
    return serialize_run(run, db=db)