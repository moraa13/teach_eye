# [VIBE-CONTEXT]
# Role: Public surface of the task-bank ingestion package.
# State: Session 19 — Phase 1 (manual). Endpoints and other adapters import from here.

from .base import CanonicalTaskDraft, IngestionAdapter
from .pipeline import commit_draft, compute_content_hash, ingest, reject_draft
from .registry import SOURCE_ADAPTERS, get_adapter

__all__ = [
    "CanonicalTaskDraft",
    "IngestionAdapter",
    "ingest",
    "commit_draft",
    "reject_draft",
    "compute_content_hash",
    "SOURCE_ADAPTERS",
    "get_adapter",
]
