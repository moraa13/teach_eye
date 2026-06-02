# [VIBE-CONTEXT]
# Role: Tests the Phase 1 task-bank vertical slice — manual ingest → review draft → commit → Task,
#        then the bank→widget bridge and server-side grading.
# State: Session 19 — Phase 1. Runs under pytest OR as a plain script (no pytest config in repo).
# Why: Locks the hard rule (widget config never leaks the answer) and the dedupe/commit pipeline
#      before endpoints and UI are built on top.

import os
import tempfile

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from server import task_bank
from server.ingestion import commit_draft, get_adapter, ingest
from server.models import Base, TaskTopic, TaskTopicLink

# A №1 (text-volume) task. Note the stem deliberately does NOT contain the answer word, so the
# "no answer in client config" check is unambiguous.
RAW = {
    "title": "A10238",
    "oge_task_number": 1,
    "difficulty": "easy",
    "topic_slugs": ["text-volume"],
    "stem": "В кодировке Unicode каждый символ кодируется 16 битами. Размер упал на 16 байт.",
    "question": "Сколько букв было в вычеркнутом слове?",
    "answer_format": "целое_число",
    "canonical_answer": "6",
    "verify_kind": "numeric",
    "verify_meta": {},
}


def _fresh_session():
    db_path = os.path.join(tempfile.mkdtemp(), "bank.db")
    engine = create_engine(f"sqlite:///{db_path}")
    Base.metadata.create_all(engine)
    db = sessionmaker(bind=engine)()
    db.add(TaskTopic(slug="text-volume", title="Объём текстовой информации", oge_task_number=1))
    db.commit()
    return db


def test_manual_ingest_creates_review_draft():
    db = _fresh_session()
    drafts = ingest(get_adapter("manual"), RAW, db)
    assert len(drafts) == 1
    assert drafts[0].status == "needs_review"
    assert drafts[0].content_hash
    assert drafts[0].committed_task_id is None


def test_commit_creates_published_task_with_topic():
    db = _fresh_session()
    draft = ingest(get_adapter("manual"), RAW, db)[0]
    task = commit_draft(draft, db)
    assert task.bank_status == "published"
    assert task.oge_task_number == 1
    assert task.canonical_answer == "6"
    assert task.task_spec_status == "ok"
    link = db.query(TaskTopicLink).filter_by(task_id=task.id).first()
    assert link is not None and link.is_primary is True
    db.refresh(draft)
    assert draft.status == "committed" and draft.committed_task_id == task.id


def test_widget_config_never_leaks_answer():
    db = _fresh_session()
    task = commit_draft(ingest(get_adapter("manual"), RAW, db)[0], db)
    widget = task_bank.task_to_widget(task)
    assert widget["widget_type"] == "short_answer"
    cfg = widget["config"]
    # Hard rule: the student-facing config carries no answer and no verification rules.
    assert "canonical_answer" not in cfg
    assert "verify_kind" not in cfg
    assert "verify_meta" not in cfg
    assert cfg["server_graded"] is True
    assert cfg["prompt"]  # the student still sees the question
    assert cfg["task_id"] == task.id


def test_server_side_grading():
    db = _fresh_session()
    task = commit_draft(ingest(get_adapter("manual"), RAW, db)[0], db)
    assert task_bank.grade_task_answer(task, "6") is True
    assert task_bank.grade_task_answer(task, " 6 ") is True       # numeric tolerant of spaces
    assert task_bank.grade_task_answer(task, "7") is False
    assert task_bank.grade_task_answer(task, "тюлень") is False


def test_dedupe_on_reingest():
    db = _fresh_session()
    task = commit_draft(ingest(get_adapter("manual"), RAW, db)[0], db)
    second = ingest(get_adapter("manual"), RAW, db)[0]
    assert second.status == "duplicate"
    assert second.dup_of_task_id == task.id


def _run_all() -> int:
    failures = 0
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            try:
                fn()
                print(f"PASS {name}")
            except AssertionError as exc:
                failures += 1
                print(f"FAIL {name}: {exc}")
            except Exception as exc:  # noqa: BLE001 - surface setup errors too
                failures += 1
                print(f"ERROR {name}: {type(exc).__name__}: {exc}")
    print(f"\n{'ALL PASSED' if not failures else f'{failures} FAILED'}")
    return failures


if __name__ == "__main__":
    import sys

    sys.exit(1 if _run_all() else 0)
