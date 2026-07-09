"""Discover kompege's real API endpoints by greping their JS bundles.

Kompege.ru is a Vue SPA — /task/N returns an empty shell, real data loads
async via fetch/XHR. Their app.js bundle contains the URL templates literally
(string concatenation), so a regex sweep across all <script> bundles linked
from the index page surfaces every endpoint the frontend talks to.

Usage:
    python -m scripts.scrape_kompege.probe

Outputs a deduplicated list of candidate API paths sorted by occurrence count.
The maintainer eyeballs the list, picks the task-fetching endpoint, and we
update parser.py / __main__.py to hit it directly with JSON parsing.
"""
from __future__ import annotations

import logging
import re
import sys
from collections import Counter

from .client import PoliteClient

log = logging.getLogger("probe")

INDEX_URL = "https://kompege.ru/"
SCRIPT_SRC = re.compile(r'src="(/js/[^"]+\.js)"')
# Anything looking like a server path. We deliberately keep this loose — the
# point is to list candidates for the maintainer to skim, not to be precise.
URL_LIKE = re.compile(r'"(/[a-zA-Z][a-zA-Z0-9_\-/.]{2,80})"')
TASK_HINTS = re.compile(r"task|zadan|variant|problem|api", re.IGNORECASE)


def main() -> int:
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    client = PoliteClient()
    try:
        index = client.fetch(INDEX_URL).text
        scripts = SCRIPT_SRC.findall(index)
        log.info("found %d script bundles linked from index", len(scripts))

        url_counts: Counter[str] = Counter()
        for src in scripts:
            url = "https://kompege.ru" + src
            log.info("fetching %s", url)
            try:
                body = client.fetch(url).text
            except RuntimeError as e:
                log.warning("  skip: %s", e)
                continue
            for m in URL_LIKE.findall(body):
                if m.count("/") > 6:        # css path, asset URL, etc — skip
                    continue
                if m.endswith((".js", ".css", ".png", ".svg", ".jpg", ".ico", ".woff", ".woff2")):
                    continue
                url_counts[m] += 1

        log.info("=" * 60)
        log.info("API candidates (filtered to task/api hints):")
        for path, count in url_counts.most_common():
            if TASK_HINTS.search(path):
                print(f"  {count:4d}  {path}")
        log.info("=" * 60)
        log.info("All shortish paths (top 40):")
        for path, count in url_counts.most_common(40):
            print(f"  {count:4d}  {path}")
    finally:
        client.close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
