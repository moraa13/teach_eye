"""CLI entry: `python -m scripts.scrape_kompege --task 13`.

Behaviour:
  * Hits the kompege JSON endpoint for the target task number (see API_URL_TEMPLATE).
    The endpoint returns *all* variants for that task in a single response —
    usually 100+ records, no pagination.
  * Each record is written as a standalone JSON file under
    `data/raw/kompege/task_{N}/{taskId}.json`.
  * The HTTP layer caches responses by URL hash — re-running the CLI is fast
    and produces no network traffic when the corpus is already on disk.
  * `--first-wave` runs the seed batch (1,4,7,8,9,11,13,14,17) in one shot.

This script is dev-only — see scripts/requirements-scrape.txt for deps and
docs/EGE_CONSTRUCTOR_PLAN.md for context.
"""
from __future__ import annotations

import argparse
import datetime as dt
import logging
import sys
from pathlib import Path

from .client import PoliteClient
from .parser import KOMPEGE_BASE, parse_api_response, write_dump

log = logging.getLogger("scrape_kompege")

DEFAULT_OUT_DIR = Path("data/raw/kompege")
DEFAULT_FIRST_WAVE = [1, 4, 7, 8, 9, 11, 13, 14, 17]

# The JSON endpoint that powers kompege's /task/{N} page. If kompege rotates the
# path, this is the only line to change. Override at runtime with --api-url.
API_URL_TEMPLATE = "https://kompege.ru/api/v1/task/number/{n}"


def harvest_task(
    client: PoliteClient,
    *,
    task_number: int,
    out_dir: Path,
    api_url_template: str,
    limit: int | None = None,
) -> int:
    """Fetches the JSON corpus for one task number and dumps every variant.

    Returns the count of dumps written. If `limit` is set, stops early after
    that many (useful for smoke tests).
    """
    url = api_url_template.format(n=task_number)
    try:
        fetched = client.fetch(url)
    except RuntimeError as e:
        log.error("[task %d] %s — aborting", task_number, e)
        return 0
    fetched_at = dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds")
    dumps = parse_api_response(
        fetched.text, task_number=task_number, source_url=url, fetched_at=fetched_at,
    )
    if not dumps:
        log.warning("[task %d] no variants parsed from %s", task_number, url)
        return 0
    written = 0
    for dump in dumps:
        write_dump(dump, root=out_dir)
        written += 1
        if limit is not None and written >= limit:
            break
    log.info(
        "[task %d] wrote %d dumps (from_cache=%s)", task_number, written, fetched.from_cache,
    )
    return written


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="kompege.ru → canonical task dumps")
    parser.add_argument("--task", type=int, help="Single task number (1..27)")
    parser.add_argument("--tasks", type=str, help="Comma-separated task numbers, e.g. 1,4,13,14")
    parser.add_argument("--first-wave", action="store_true",
                        help=f"Shortcut for --tasks {','.join(str(n) for n in DEFAULT_FIRST_WAVE)}")
    parser.add_argument("--limit", type=int, default=None,
                        help="Cap variants per task (default: write everything the API returned)")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT_DIR,
                        help=f"Output dir (default {DEFAULT_OUT_DIR})")
    parser.add_argument("--api-url", type=str, default=API_URL_TEMPLATE,
                        help=("Override the JSON endpoint URL template. Use '{n}' as the "
                              "task-number placeholder, e.g. "
                              "'https://kompege.ru/api/getTasks?number={n}'."))
    parser.add_argument("--rate", type=float, default=1.0, help="Seconds between requests (default 1.0)")
    parser.add_argument("-v", "--verbose", action="store_true")
    args = parser.parse_args(argv)

    logging.basicConfig(
        level=logging.DEBUG if args.verbose else logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
    )

    if args.first_wave:
        task_numbers = list(DEFAULT_FIRST_WAVE)
    elif args.tasks:
        task_numbers = [int(n) for n in args.tasks.split(",") if n.strip()]
    elif args.task is not None:
        task_numbers = [args.task]
    else:
        parser.error("Provide --task N, --tasks N1,N2,..., or --first-wave")

    args.out.mkdir(parents=True, exist_ok=True)
    client = PoliteClient(rate_limit_seconds=args.rate)
    try:
        for n in task_numbers:
            log.info("===== task %d =====", n)
            harvest_task(
                client,
                task_number=n,
                out_dir=args.out,
                api_url_template=args.api_url,
                limit=args.limit,
            )
    finally:
        client.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
