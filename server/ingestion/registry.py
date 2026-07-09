# [VIBE-CONTEXT]
# Role: Maps a source_kind string to its ingestion adapter instance.
# State: Session 19 — Phase 1 ships `manual`; screenshot/scrape/pdf register here in later phases.
# Why: One lookup table so endpoints can dispatch /ingest/{source_kind} without importing adapters.

from __future__ import annotations

from .base import IngestionAdapter
from .manual_adapter import ManualAdapter

SOURCE_ADAPTERS: dict[str, IngestionAdapter] = {
    "manual": ManualAdapter(),
}


def get_adapter(source_kind: str) -> IngestionAdapter:
    """Returns the adapter for a source_kind, or raises ValueError for an unknown one."""
    adapter = SOURCE_ADAPTERS.get(source_kind)
    if adapter is None:
        known = ", ".join(sorted(SOURCE_ADAPTERS)) or "(none)"
        raise ValueError(f"Unknown ingestion source {source_kind!r}; known: {known}")
    return adapter
