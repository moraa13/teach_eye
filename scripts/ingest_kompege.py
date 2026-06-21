"""CLI entry: `python -m scripts.ingest_kompege [--task N] [--auto-commit] [--dry-run]`.

Walks `data/raw/kompege/task_*/` directories produced by `scripts.scrape_kompege`
and runs each *.json file through `server.ingestion.pipeline.ingest` with the
KompegeAdapter. Optional `--auto-commit` immediately promotes each new draft to
a real Task (skipping the human-review gate — kompege.ru is the canonical KEGE
source). Idempotent via content_hash dedupe in pipeline.ingest.

Examples:
  python -m scripts.ingest_kompege --auto-commit
  python -m scripts.ingest_kompege --task 13 --dry-run
"""
from __future__ import annotations

import argparse
import sys
from pathlib import Path

from server.ingestion.kompege_adapter import KompegeAdapter
from server.ingestion.pipeline import commit_draft, ingest
from server.models import SessionLocal

DEFAULT_RAW_DIR = Path("data/raw/kompege")


def _discover_task_dirs(root: Path, task: int | None) -> list[Path]:
    if not root.exists():
        return []
    if task is not None:
        d = root / f"task_{task}"
        return [d] if d.is_dir() else []
    return sorted(p for p in root.iterdir() if p.is_dir() and p.name.startswith("task_"))


def _process_dir(task_dir: Path, *, auto_commit: bool, dry_run: bool) -> dict[str, int]:
    files = sorted(task_dir.glob("*.json"))
    if not files:
        return {"task_dir": task_dir.name, "files": 0, "drafts": 0, "duplicates": 0, "committed": 0}

    if dry_run:
        # Parse-only: no DB writes.
        drafts = KompegeAdapter().parse(files)
        warned = sum(1 for d in drafts if d.warnings)
        return {
            "task_dir": task_dir.name, "files": len(files),
            "drafts": len(drafts), "duplicates": 0, "committed": 0, "warned": warned,
        }

    db = SessionLocal()
    committed = 0
    try:
        rows = ingest(KompegeAdapter(), files, db)
        duplicates = sum(1 for r in rows if r.status == "duplicate")
        new_rows = [r for r in rows if r.status == "needs_review"]
        if auto_commit:
            for r in new_rows:
                commit_draft(r, db)
                committed += 1
        return {
            "task_dir": task_dir.name, "files": len(files),
            "drafts": len(rows), "duplicates": duplicates, "committed": committed,
        }
    finally:
        db.close()


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Ingest kompege.ru JSON dumps into the task bank.")
    p.add_argument("--task", type=int, default=None,
                   help="Only process task_{N}/ directory; default = all task_*/ dirs.")
    p.add_argument("--root", type=Path, default=DEFAULT_RAW_DIR,
                   help=f"Raw-dumps root (default: {DEFAULT_RAW_DIR}).")
    p.add_argument("--auto-commit", action="store_true",
                   help="Promote new drafts to published Tasks immediately (skip review queue).")
    p.add_argument("--dry-run", action="store_true",
                   help="Parse files only; no DB writes.")
    args = p.parse_args(argv)

    dirs = _discover_task_dirs(args.root, args.task)
    if not dirs:
        print(f"[ingest_kompege] no task_*/ directories under {args.root}")
        return 1

    total = {"files": 0, "drafts": 0, "duplicates": 0, "committed": 0}
    for d in dirs:
        stats = _process_dir(d, auto_commit=args.auto_commit, dry_run=args.dry_run)
        print(
            f"[ingest_kompege] {stats['task_dir']}: "
            f"files={stats['files']} drafts={stats['drafts']} "
            f"duplicates={stats['duplicates']} committed={stats['committed']}"
        )
        for k in ("files", "drafts", "duplicates", "committed"):
            total[k] += stats.get(k, 0)

    print(
        f"[ingest_kompege] TOTAL files={total['files']} drafts={total['drafts']} "
        f"duplicates={total['duplicates']} committed={total['committed']}"
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
