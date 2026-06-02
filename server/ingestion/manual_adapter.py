# [VIBE-CONTEXT]
# Role: Manual ingestion adapter — the teacher types a task into a form; we wrap it as a draft.
# State: Session 19 — Phase 1. The simplest adapter; also the reference for the others.
# Why: Manual entry is the no-dependency path to fill the bank and to exercise the whole
#      draft → review → commit pipeline before scraping/OCR adapters exist.

from __future__ import annotations

from typing import Any

from .base import CanonicalTaskDraft, IngestionAdapter

_ALLOWED_VERIFY = {"exact", "set", "numeric", "regex", "none", "simulate", "predicate", "code_tests"}


class ManualAdapter(IngestionAdapter):
    """Maps a plain form dict to a single CanonicalTaskDraft."""

    source_kind = "manual"

    def parse(self, raw: Any) -> list[CanonicalTaskDraft]:
        data = raw if isinstance(raw, dict) else {}
        warnings: list[str] = []

        verify_kind = str(data.get("verify_kind") or "none").lower()
        if verify_kind not in _ALLOWED_VERIFY:
            warnings.append(f"unknown_verify_kind:{verify_kind}")
            verify_kind = "none"

        oge_number = data.get("oge_task_number")
        try:
            oge_number = int(oge_number) if oge_number is not None and oge_number != "" else None
        except (TypeError, ValueError):
            warnings.append("oge_task_number_not_int")
            oge_number = None

        topic_slugs = data.get("topic_slugs") or []
        if isinstance(topic_slugs, str):
            topic_slugs = [s.strip() for s in topic_slugs.split(",") if s.strip()]

        stem = str(data.get("stem") or "").strip()
        if not stem and not str(data.get("title") or "").strip():
            warnings.append("empty_stem_and_title")

        draft = CanonicalTaskDraft(
            title=(data.get("title") or None),
            oge_task_number=oge_number,
            exam_track=str(data.get("exam_track") or "OGE"),
            task_family=data.get("task_family"),
            difficulty=(data.get("difficulty") or None),
            topic_slugs=list(topic_slugs),
            stem=stem,
            question=str(data.get("question") or "").strip(),
            answer_format=(data.get("answer_format") or None),
            canonical_answer=(None if data.get("canonical_answer") is None
                              else str(data.get("canonical_answer"))),
            verify_kind=verify_kind,
            verify_meta=data.get("verify_meta") or {},
            payload=data.get("payload") or {},
            source_ref=data.get("source_ref"),
            warnings=warnings,
        )
        return [draft]
