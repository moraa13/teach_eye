# [VIBE-CONTEXT]
# Role: The source-agnostic ingestion pipeline — stage drafts, dedupe, and commit reviewed drafts
#        into real bank Tasks with topic links.
# State: Session 19 — Phase 1. Adapters never touch the DB; everything that writes lives here.
# Why: A single review-before-commit gate keeps scraped/LLM noise out of the live bank, and one
#      content hash dedupes across every source.

from __future__ import annotations

import hashlib
import re
from typing import Any

from server.lesson_mode import dump_json, load_json
from server.models import ExamTrack, Task, TaskDraft, TaskTopic, TaskTopicLink

from .base import CanonicalTaskDraft, IngestionAdapter

# Spec version for task structure. Kept as a constant for compatibility.
SPEC_VERSION = "oge_agent_spec_v1"


def _normalize(text: Any) -> str:
    return re.sub(r"\s+", " ", str(text or "")).strip().casefold()


def compute_content_hash(stem: str, canonical_answer: Any) -> str:
    """Stable hash of (normalized stem + normalized answer) for cross-source dedupe."""
    base = _normalize(stem) + "␟" + _normalize(canonical_answer)
    return hashlib.sha256(base.encode("utf-8")).hexdigest()


def _draft_hash(draft: CanonicalTaskDraft) -> str:
    return compute_content_hash(draft.stem, draft.canonical_answer)


def ingest(adapter: IngestionAdapter, raw: Any, db) -> list[TaskDraft]:
    """Parses raw input via the adapter and writes TaskDraft rows (never Task directly).

    Each draft is hashed and checked against existing Task.content_hash; a collision is staged as
    status="duplicate" with dup_of_task_id set, otherwise "needs_review".
    """
    rows: list[TaskDraft] = []
    for draft in adapter.parse(raw):
        content_hash = _draft_hash(draft)
        dup = db.query(Task).filter(Task.content_hash == content_hash).first()
        row = TaskDraft(
            source_kind=adapter.source_kind,
            source_ref=draft.source_ref,
            raw_blob=draft.image_bytes,
            raw_text=draft.stem or None,
            draft_json=dump_json(draft.to_review_dict()),
            proposed_topic_slugs=dump_json(list(draft.topic_slugs)),
            content_hash=content_hash,
            status="duplicate" if dup else "needs_review",
            dup_of_task_id=dup.id if dup else None,
            ingest_error=dump_json(draft.warnings) if draft.warnings else None,
        )
        db.add(row)
        rows.append(row)
    db.commit()
    return rows


def _build_spec(data: dict[str, Any]) -> dict[str, Any]:
    """Returns the oge_agent_spec_v1 blob for a committed task, reusing the source spec if present."""
    if isinstance(data.get("spec_json"), dict) and data["spec_json"].get("schema_version"):
        return data["spec_json"]
    return {
        "schema_version": SPEC_VERSION,
        "exam_track": data.get("exam_track", "OGE"),
        "task_family": data.get("task_family"),
        "stem": data.get("stem", ""),
        "question": data.get("question", ""),
        "answer_format": data.get("answer_format"),
        "requires_attachments": False,
        "payload": data.get("payload", {}),
        "teacher_summary": "",
    }


def commit_draft(draft_row: TaskDraft, db, overrides: dict[str, Any] | None = None) -> Task:
    """Promotes a reviewed draft into a real published Task with topic links.

    `overrides` carries the reviewer's edits (difficulty, topic_slugs, canonical_answer, …) and is
    merged over the staged draft_json. Idempotent: a draft already committed returns its Task.
    """
    if draft_row.status == "committed" and draft_row.committed_task_id:
        existing = db.query(Task).filter(Task.id == draft_row.committed_task_id).first()
        if existing:
            return existing

    data = load_json(draft_row.draft_json, {}) or {}
    if overrides:
        data.update({k: v for k, v in overrides.items() if v is not None})

    exam_num = data.get("exam_task_number") or data.get("oge_task_number")
    track_slug = str(data.get("exam_track") or "OGE").strip().lower()
    track_row = db.query(ExamTrack).filter(ExamTrack.slug == track_slug).first()
    track_id = track_row.id if track_row else None
    task = Task(
        title=(data.get("title") or f"task-{draft_row.id}"),
        task_type=data.get("task_family"),
        task_source=draft_row.source_kind,
        source_external_id=data.get("source_external_id"),
        track_id=track_id,
        oge_task_number=exam_num,
        exam_task_number=exam_num,
        difficulty=data.get("difficulty"),
        answer_format=data.get("answer_format"),
        canonical_answer=data.get("canonical_answer"),
        verify_kind=data.get("verify_kind", "none"),
        verify_meta_json=dump_json(data.get("verify_meta", {})),
        bank_status="published",
        content_hash=draft_row.content_hash,
        task_spec_json=dump_json(_build_spec(data)),
        task_spec_version=SPEC_VERSION,
        task_spec_status="ok",
        image_data=draft_row.raw_blob,
    )
    db.add(task)
    db.flush()  # need task.id for the topic links

    slugs = data.get("topic_slugs") or []
    for index, slug in enumerate(slugs):
        topic = db.query(TaskTopic).filter(TaskTopic.slug == slug).first()
        if topic is None:
            continue  # unknown slug — silently skipped; reviewer can re-tag later
        db.add(TaskTopicLink(task_id=task.id, topic_id=topic.id, is_primary=(index == 0)))

    draft_row.status = "committed"
    draft_row.committed_task_id = task.id
    db.commit()
    return task


def reject_draft(draft_row: TaskDraft, db) -> TaskDraft:
    """Marks a draft as rejected so it leaves the review queue without becoming a task."""
    draft_row.status = "rejected"
    db.commit()
    return draft_row
