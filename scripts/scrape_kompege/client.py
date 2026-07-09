"""Polite HTTP client for kompege.ru.

Rate-limit (1 req/sec by default), on-disk cache keyed by URL, exponential
backoff on 5xx, sane User-Agent. The cache lives in `data/cache/kompege/` and
is keyed by a SHA-256 of the URL — re-running the scraper is a no-op once
the corpus is local.

This file *only* knows about HTTP. Parsing kompege HTML into canonical task
dumps lives in parser.py, so the network layer can be swapped (e.g. for a
recorded fixture in tests) without touching the parsing.
"""
from __future__ import annotations

import hashlib
import logging
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

import httpx

log = logging.getLogger(__name__)

DEFAULT_USER_AGENT = (
    "TeachEye-EduScraper/1.0 (+https://github.com/moraa13/teacheye; "
    "research/educational use only; contact: moraavugiy123@gmail.com)"
)
DEFAULT_RATE_LIMIT_SECONDS = 1.0
DEFAULT_TIMEOUT_SECONDS = 30.0
DEFAULT_CACHE_DIR = Path("data/cache/kompege")


@dataclass
class FetchResult:
    """A single HTTP fetch result (HTML body + provenance)."""
    url: str
    status_code: int
    text: str
    from_cache: bool


class PoliteClient:
    """httpx-backed fetcher that respects rate limits and caches on disk.

    Idempotency: `fetch(url)` returns the cached body if present; otherwise it
    waits at least `rate_limit_seconds` since the previous network call, makes
    the request, writes the body to cache, and returns it. 5xx responses are
    retried with exponential backoff up to `max_retries` (default 3).
    """

    def __init__(
        self,
        *,
        cache_dir: Path = DEFAULT_CACHE_DIR,
        user_agent: str = DEFAULT_USER_AGENT,
        rate_limit_seconds: float = DEFAULT_RATE_LIMIT_SECONDS,
        timeout_seconds: float = DEFAULT_TIMEOUT_SECONDS,
        max_retries: int = 3,
    ) -> None:
        self.cache_dir = cache_dir
        self.cache_dir.mkdir(parents=True, exist_ok=True)
        self.rate_limit_seconds = rate_limit_seconds
        self.max_retries = max_retries
        self._last_request_at: float = 0.0
        # Accept + Referer mimic the in-app XHR so kompege/Cloudflare don't 403 us.
        # User-Agent stays identifiable (research contact) — we're not pretending to be a browser.
        self._client = httpx.Client(
            headers={
                "User-Agent": user_agent,
                "Accept": "application/json, text/plain, */*",
                "Accept-Language": "ru,en;q=0.8",
                "Referer": "https://kompege.ru/task",
            },
            timeout=timeout_seconds,
            follow_redirects=True,
        )

    # ── Public API ────────────────────────────────────────────────────────
    def fetch(self, url: str, *, force_refresh: bool = False) -> FetchResult:
        cache_path = self._cache_path_for(url)
        if cache_path.exists() and not force_refresh:
            return FetchResult(url=url, status_code=200, text=cache_path.read_text("utf-8"), from_cache=True)
        body = self._fetch_with_retries(url)
        cache_path.write_text(body, "utf-8")
        return FetchResult(url=url, status_code=200, text=body, from_cache=False)

    def close(self) -> None:
        self._client.close()

    # ── Internals ─────────────────────────────────────────────────────────
    def _cache_path_for(self, url: str) -> Path:
        # SHA-256 of the URL — short, collision-free in practice, no escaping headaches.
        key = hashlib.sha256(url.encode("utf-8")).hexdigest()[:32]
        return self.cache_dir / f"{key}.html"

    def _respect_rate_limit(self) -> None:
        elapsed = time.monotonic() - self._last_request_at
        wait = self.rate_limit_seconds - elapsed
        if wait > 0:
            time.sleep(wait)

    def _fetch_with_retries(self, url: str) -> str:
        last_err: Optional[Exception] = None
        for attempt in range(1, self.max_retries + 1):
            self._respect_rate_limit()
            self._last_request_at = time.monotonic()
            try:
                resp = self._client.get(url)
            except httpx.HTTPError as e:
                last_err = e
                log.warning("[scrape] %s — network error %s (attempt %d/%d)", url, e, attempt, self.max_retries)
            else:
                if resp.status_code < 500:
                    if resp.status_code >= 400:
                        # 4xx is a real problem (404 = wrong URL pattern, 403 = banned, …) — surface it.
                        raise RuntimeError(f"HTTP {resp.status_code} for {url}")
                    return resp.text
                last_err = RuntimeError(f"HTTP {resp.status_code} for {url}")
                log.warning("[scrape] %s — HTTP %d (attempt %d/%d)", url, resp.status_code, attempt, self.max_retries)
            time.sleep(2 ** attempt)
        assert last_err is not None
        raise last_err
