# [VIBE-CONTEXT]
# Role: Seed the КЕГЭ side of the task bank from inf-ege.sdamgia.ru ("Решу ЕГЭ", informatics).
# State: One-shot ingest. Run `python -m server.scrape_kege` to populate Tasks where
#        task_source='kege' and exam_task_number ∈ 1..27. Idempotent via content_hash.
# Why: The bank sidebar's КЕГЭ tab was empty — no tasks had task_source='kege'.
#      Scrapes ~10 problems per exam position (config via --per-num) with text + inline
#      base64 images, so the sidebar renders without any extra storage layer.

from __future__ import annotations

import argparse
import base64
import html as html_mod
import logging
import re
import sys
import time
from typing import Optional
from urllib.parse import urljoin

import requests

from server.ingestion.pipeline import compute_content_hash
from server.lesson_mode import dump_json
from server.models import SessionLocal, Task

BASE_URL = "https://inf-ege.sdamgia.ru"
CATALOG_PATH = "/prob_catalog"
CATEGORY_PATH = "/test?filter=all&category_id={cid}&page={page}"
MAX_PAGES = 20
UA = "Mozilla/5.0 (TeachEye seeder)"

log = logging.getLogger("scrape_kege")


# ── HTTP ─────────────────────────────────────────────────────────────────────
class Fetcher:
    def __init__(self, sleep: float = 0.4):
        self.s = requests.Session()
        self.s.headers["User-Agent"] = UA
        self.sleep = sleep

    def get_text(self, url: str) -> str:
        r = self.s.get(url, timeout=30)
        r.raise_for_status()
        r.encoding = "utf-8"
        time.sleep(self.sleep)
        return r.text

    def get_bytes(self, url: str) -> Optional[bytes]:
        try:
            r = self.s.get(url, timeout=30)
            r.raise_for_status()
            time.sleep(self.sleep)
            return r.content
        except Exception as e:
            log.warning("image fetch failed %s: %s", url, e)
            return None


# ── Catalog: pcat_num → [category_id] ────────────────────────────────────────
# Each ЕГЭ position (pcat_num) groups one or more topic categories. We take all of them so a
# busy position can fall through to the next category when the first runs out of problems.
PCAT_RE = re.compile(
    r'<b class="cat_name"><span class="pcat_num">(\d+)</span>.*?</b>'
    r'(.*?)(?=<b class="cat_name">|<div class="cat_count cat_sum">)',
    re.S,
)
CAT_ID_RE = re.compile(r'data-id="(\d+)"')


def parse_catalog(html: str) -> dict[int, list[int]]:
    out: dict[int, list[int]] = {}
    for m in PCAT_RE.finditer(html):
        num = int(m.group(1))
        ids = [int(x) for x in CAT_ID_RE.findall(m.group(2))]
        if 1 <= num <= 27 and ids:
            out.setdefault(num, []).extend(ids)
    return out


# ── Problem extraction ───────────────────────────────────────────────────────
# Each problem lives in <div class="problem_container" id="problem_NNN">…</div>. Inside:
#   - prob_nums anchor holds the public id and an "Источник" sidebar (display:none, fine to keep)
#   - .pbody holds the stem
#   - "Ответ:</span> XX." gives the canonical short answer
PROBLEM_BLOCK_RE = re.compile(
    r'<div class="problem_container" id="problem_(\d+)">(.*?)(?=<div class="problem_container"|<div class="pager_navi"|</body>)',
    re.S,
)
BODY_RE = re.compile(r'<div[^>]*class="pbody"[^>]*>(.*?)</div>\s*(?=<div[^>]*class="prob_opt"|<div[^>]*class="solution"|Ответ:|<p>Ответ)', re.S)
# Fallback if the lookahead misses
BODY_RE_LOOSE = re.compile(r'<div[^>]*class="pbody"[^>]*>(.*?)Ответ:', re.S)
ANSWER_RE = re.compile(r'Ответ:</span>\s*([^<\n.]+?)\.?\s*<', re.S)
IMG_SRC_RE = re.compile(r'<img[^>]+src="([^"]+)"', re.I)
ATTACH_RE = re.compile(r'<a([^>]*?)href="(/get_file\?id=\d+)"([^>]*)>(.*?)</a>', re.I | re.S)


def _detect_ext(blob: bytes) -> str:
    # sdamgia attachments are zip-based (xlsx/docx/ods/odt) or plain text; pick by magic bytes.
    if blob.startswith(b"PK\x03\x04"):
        return "xlsx"
    if blob.startswith(b"%PDF"):
        return "pdf"
    if blob.startswith(b"{\\rtf"):
        return "rtf"
    if blob[:4] in (b"\xd0\xcf\x11\xe0",):  # legacy MS Office
        return "doc"
    try:
        blob[:512].decode("utf-8")
        return "txt"
    except UnicodeDecodeError:
        return "bin"


_EXT_MIME = {
    "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "pdf": "application/pdf",
    "rtf": "application/rtf",
    "doc": "application/msword",
    "txt": "text/plain",
    "bin": "application/octet-stream",
}


def extract_problems(html: str) -> list[dict]:
    out = []
    for m in PROBLEM_BLOCK_RE.finditer(html):
        prob_id = m.group(1)
        block = m.group(2)
        body_m = BODY_RE.search(block) or BODY_RE_LOOSE.search(block)
        ans_m = ANSWER_RE.search(block)
        if not body_m or not ans_m:
            continue
        out.append(
            {
                "id": prob_id,
                "stem_html": body_m.group(1).strip(),
                "answer": ans_m.group(1).strip(),
            }
        )
    return out


# ── Image inlining ───────────────────────────────────────────────────────────
def inline_images(stem_html: str, fetcher: Fetcher) -> str:
    """Replaces remote img src with base64 data: URLs. Skips already-inline and decorative imgs."""

    def repl(match: re.Match) -> str:
        full = match.group(0)
        src = match.group(1)
        if src.startswith("data:"):
            return full
        if src.startswith("/img/") or "briefcase" in src or "exclamation" in src:
            # Decorative chrome — drop entirely.
            return ""
        url = urljoin(BASE_URL, src)
        blob = fetcher.get_bytes(url)
        if not blob:
            return ""
        b64 = base64.b64encode(blob).decode("ascii")
        # Most sdamgia images are PNG; the browser is forgiving on mime mismatches.
        return full.replace(f'src="{src}"', f'src="data:image/png;base64,{b64}"')

    return IMG_SRC_RE.sub(repl, stem_html)


def inline_attachments(stem_html: str, fetcher: Fetcher, prob_id: str) -> str:
    """Rewrites <a href=/get_file?id=N> attachments as data: URLs the browser can download."""

    def repl(match: re.Match) -> str:
        pre, href, post, text = match.group(1), match.group(2), match.group(3), match.group(4)
        # Skip if this anchor wraps an <img> — that's an image preview, not a downloadable file.
        if "<img" in text.lower():
            return match.group(0)
        url = urljoin(BASE_URL, href)
        blob = fetcher.get_bytes(url)
        if not blob:
            return match.group(0)
        ext = _detect_ext(blob)
        mime = _EXT_MIME[ext]
        b64 = base64.b64encode(blob).decode("ascii")
        fname = f"kege-{prob_id}.{ext}"
        return f'<a{pre}href="data:{mime};base64,{b64}" download="{fname}"{post}>{text} ⬇</a>'

    return ATTACH_RE.sub(repl, stem_html)


# ── Title ────────────────────────────────────────────────────────────────────
TAG_RE = re.compile(r"<[^>]+>")


def make_title(stem_html: str, exam_num: int, prob_id: str) -> str:
    text = TAG_RE.sub(" ", stem_html)
    text = html_mod.unescape(text).replace("\xad", "")
    text = re.sub(r"\s+", " ", text).strip()
    snippet = text[:80].rstrip()
    if not snippet:
        snippet = f"Задание {exam_num}"
    return f"КЕГЭ №{exam_num} · #{prob_id} — {snippet}"


# ── Ingest ───────────────────────────────────────────────────────────────────
def upsert_task(db, *, exam_num: int, prob_id: str, stem_html: str, answer: str) -> bool:
    content_hash = compute_content_hash(stem_html, answer)
    if db.query(Task).filter(Task.content_hash == content_hash).first():
        return False
    spec = {
        "stem_html": stem_html,
        "answer_type": "short",
        "canonical_answer": answer,
        "widget_config": {},
    }
    task = Task(
        title=make_title(stem_html, exam_num, prob_id),
        task_type="freeform_short",
        task_spec_json=dump_json(spec),
        answer_format="short",
        canonical_answer=answer,
        verify_kind="exact",
        bank_status="published",
        task_source="kege",
        source_external_id=prob_id,
        exam_task_number=exam_num,
        oge_task_number=exam_num,  # kept in sync so legacy readers still find it
        difficulty="medium",
        content_hash=content_hash,
    )
    db.add(task)
    return True


def run(per_num: int, nums: list[int], skip_images: bool, reset: bool) -> None:
    logging.basicConfig(level=logging.INFO, format="%(message)s")
    fetcher = Fetcher()
    log.info("fetching catalog…")
    catalog = parse_catalog(fetcher.get_text(BASE_URL + CATALOG_PATH))
    log.info("catalog: %d exam positions mapped", len(catalog))

    db = SessionLocal()
    try:
        if reset:
            deleted = db.query(Task).filter(Task.task_source == "kege").delete()
            db.commit()
            log.info("reset: removed %d existing kege tasks", deleted)
        for n in nums:
            cat_ids = catalog.get(n, [])
            if not cat_ids:
                log.warning("№%d: no categories in catalog, skipping", n)
                continue
            collected = 0
            for cid in cat_ids:
                if collected >= per_num:
                    break
                for page_no in range(1, MAX_PAGES + 1):
                    if collected >= per_num:
                        break
                    url = BASE_URL + CATEGORY_PATH.format(cid=cid, page=page_no)
                    try:
                        page_html = fetcher.get_text(url)
                    except Exception as e:
                        log.warning("№%d cat=%d page=%d fetch failed: %s", n, cid, page_no, e)
                        break
                    problems = extract_problems(page_html)
                    if not problems:
                        break
                    for p in problems:
                        if collected >= per_num:
                            break
                        stem = p["stem_html"]
                        if not skip_images:
                            stem = inline_images(stem, fetcher)
                            stem = inline_attachments(stem, fetcher, p["id"])
                        if upsert_task(db, exam_num=n, prob_id=p["id"], stem_html=stem, answer=p["answer"]):
                            collected += 1
                    db.commit()
            log.info("№%d: ingested %d", n, collected)
    finally:
        db.close()


def main() -> None:
    ap = argparse.ArgumentParser(description="Seed KEGE tasks from inf-ege.sdamgia.ru")
    ap.add_argument("--per-num", type=int, default=10)
    ap.add_argument("--nums", default="1-27", help='e.g. "1-27" or "1,2,5"')
    ap.add_argument("--skip-images", action="store_true", help="text-only, faster")
    ap.add_argument("--reset", action="store_true", help="delete existing task_source='kege' rows first")
    args = ap.parse_args()

    if "-" in args.nums:
        a, b = args.nums.split("-")
        nums = list(range(int(a), int(b) + 1))
    else:
        nums = [int(x) for x in args.nums.split(",") if x.strip()]

    run(per_num=args.per_num, nums=nums, skip_images=args.skip_images, reset=args.reset)


if __name__ == "__main__":
    sys.exit(main())
