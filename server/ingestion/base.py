# [VIBE-CONTEXT]
# Role: Ingestion contract for the task bank — the canonical draft shape every source produces and
#        the adapter interface each source (scrape / pdf-docx / screenshot / manual) implements.
# State: Session 19 — Phase 1. Manual + screenshot adapters first; scrape/pdf land in Phase 2.
# Why: One canonical draft type lets the review queue, dedupe, and commit pipeline stay
#      source-agnostic — adapters differ only in how they turn raw input into CanonicalTaskDraft.

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any


@dataclass
class CanonicalTaskDraft:
    """Source-agnostic parsed task, staged in TaskDraft before a human commits it to the bank.

    Mirrors the queryable Task columns plus the rich spec. Adapters fill what they can and append
    `warnings` for anything uncertain; the reviewer fixes the rest before commit.
    """

    title: str | None = None
    oge_task_number: int | None = None
    exam_task_number: int | None = None
    exam_track: str = "OGE"
    task_family: str | None = None
    difficulty: str | None = None
    topic_slugs: list[str] = field(default_factory=list)
    stem: str = ""
    question: str = ""
    answer_format: str | None = None
    canonical_answer: str | None = None
    verify_kind: str = "none"
    verify_meta: dict[str, Any] = field(default_factory=dict)
    payload: dict[str, Any] = field(default_factory=dict)
    spec_json: dict[str, Any] | None = None  # full oge_agent_spec_v1 if the source produced one
    source_external_id: str | None = None
    source_ref: str | None = None            # url / filename / catalog id
    image_bytes: bytes | None = None         # original screenshot, if any (stored in TaskDraft.raw_blob)
    warnings: list[str] = field(default_factory=list)

    def to_review_dict(self) -> dict[str, Any]:
        """JSON-safe view for TaskDraft.draft_json (image bytes live in raw_blob, not here)."""
        return {
            "title": self.title,
            "oge_task_number": self.oge_task_number,
            "exam_task_number": self.exam_task_number,
            "exam_track": self.exam_track,
            "task_family": self.task_family,
            "difficulty": self.difficulty,
            "topic_slugs": list(self.topic_slugs),
            "stem": self.stem,
            "question": self.question,
            "answer_format": self.answer_format,
            "canonical_answer": self.canonical_answer,
            "verify_kind": self.verify_kind,
            "verify_meta": self.verify_meta,
            "payload": self.payload,
            "spec_json": self.spec_json,
            "source_external_id": self.source_external_id,
            "source_ref": self.source_ref,
            "warnings": list(self.warnings),
        }


class IngestionAdapter(ABC):
    """Turns one source's raw input into a list of CanonicalTaskDraft.

    Subclasses set `source_kind` (scrape | pdf | docx | screenshot | manual) and implement parse().
    Adapters MUST NOT write to the database — they only produce drafts; the pipeline persists them.
    """

    source_kind: str = "unknown"

    @abstractmethod
    def parse(self, raw: Any) -> list[CanonicalTaskDraft]:
        """Parses raw source input into zero or more canonical drafts (never raises on bad data —
        return a draft with `warnings` instead so the reviewer can decide)."""
        raise NotImplementedError
