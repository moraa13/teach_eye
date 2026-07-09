"""kompege API JSON → canonical TaskDump.

Kompege.ru is a Vue SPA — /task/N returns an empty shell, real data loads
async via JSON. One endpoint per task number returns the full corpus of
that type in a single response, with this shape per item:

  {
    "id":         "<uuid>",
    "number":     13,                  # EGE task number (1..27)
    "taskId":     29966,               # site-local id, used for dedupe
    "comment":    "Апробация 14.05.26", # human caption
    "text":       "<p>...HTML...</p>",  # task body
    "key":        "146191255254",       # canonical answer
    "solve_text": "<pre>...</pre>",     # solver explanation (often empty)
    "files":      [],
    "subTask":    [],
    "table":      {},
    "difficulty": 0,                    # 0=base / 1=advanced / 2=high
    "createdAt":  "2026-05-14T...",
    "updatedAt":  "2026-05-21T..."
  }

This file is intentionally tolerant: malformed items are skipped with a
warning rather than crashing — one bad record shouldn't sink a corpus run.
"""
from __future__ import annotations

import html
import json
import logging
import re
from dataclasses import asdict, dataclass, field
from pathlib import Path

log = logging.getLogger(__name__)

TASK_DUMP_SCHEMA = """
{
  "task_number": int,        # 1..27 (EGE) — the type axis kompege groups by
  "external_id": str,        # site-local taskId as string, e.g. "29966"
  "label": str,              # human caption ("Апробация 14.05.26") or ""
  "difficulty": str,         # "Базовый" / "Повышенный" / "Высокий"
  "stem_html": str,          # raw HTML of the task body
  "stem_text": str,          # normalized plain-text version of the stem
  "answer": str,             # the canonical answer (`key` from API)
  "solution_html": str,      # solver explanation HTML, if reachable
  "source_url": str,         # the API URL that returned this dump
  "fetched_at": str,         # ISO timestamp
  "assets": list[str]        # absolute URLs of images / xlsx / txt referenced from stem
}
"""

KOMPEGE_BASE = "https://kompege.ru"

# Difficulty mapping by what kompege seems to use. Anything we don't recognise
# falls through as the original integer-as-string.
_DIFFICULTY_LABEL = {0: "Базовый", 1: "Повышенный", 2: "Высокий"}


@dataclass
class TaskDump:
    task_number: int
    external_id: str
    label: str
    difficulty: str
    stem_html: str
    stem_text: str
    answer: str
    solution_html: str
    source_url: str
    fetched_at: str
    assets: list[str] = field(default_factory=list)

    def to_json(self) -> str:
        return json.dumps(asdict(self), ensure_ascii=False, indent=2)


# ── HTML helpers ────────────────────────────────────────────────────────────

_TAG_RE = re.compile(r"<[^>]+>")
_BR_RE = re.compile(r"<br\s*/?>|</p>|</div>|</li>", re.IGNORECASE)
_WS_RE = re.compile(r"\s+")


def _strip_html(s: str) -> str:
    """Returns plain text from an HTML fragment.

    We don't pull in bs4 just for this — the kompege payloads are well-formed
    enough that a regex strip + entity decode produces clean output.
    """
    if not s:
        return ""
    # Convert block-ending tags to newlines so paragraphs don't smash together.
    out = _BR_RE.sub("\n", s)
    out = _TAG_RE.sub("", out)
    out = html.unescape(out)
    # Collapse runs of whitespace inside each line, then drop empty lines.
    lines = [_WS_RE.sub(" ", line).strip() for line in out.splitlines()]
    return "\n".join(line for line in lines if line)


_SRC_RE = re.compile(r"""src=['"]([^'"]+)['"]""", re.IGNORECASE)
_HREF_RE = re.compile(r"""href=['"]([^'"]+\.(?:xlsx|xls|csv|txt|zip|docx|pdf))['"]""", re.IGNORECASE)


def _absolute(url: str, *, base: str = KOMPEGE_BASE) -> str:
    if not url:
        return ""
    if url.startswith(("http://", "https://")):
        return url
    if url.startswith("//"):
        return "https:" + url
    if url.startswith("/"):
        return base + url
    return base + "/" + url


def _collect_assets(stem_html: str, files: list) -> list[str]:
    """Images embedded in the stem + any explicit file attachments from `files`."""
    assets = [_absolute(m) for m in _SRC_RE.findall(stem_html or "")]
    assets += [_absolute(m) for m in _HREF_RE.findall(stem_html or "")]
    for entry in files or []:
        if isinstance(entry, str) and entry:
            assets.append(_absolute(entry))
        elif isinstance(entry, dict):
            for key in ("url", "src", "path", "href"):
                if entry.get(key):
                    assets.append(_absolute(str(entry[key])))
                    break
    return assets


# ── Public parsing API ──────────────────────────────────────────────────────

def parse_api_response(
    body: str,
    *,
    task_number: int,
    source_url: str,
    fetched_at: str,
) -> list[TaskDump]:
    """Returns one TaskDump per item in the kompege API JSON response.

    The response is a flat list of task records — see TASK_DUMP_SCHEMA above
    for the field map. `task_number` is passed in by the caller (rather than
    trusting item["number"]) so a mismatched endpoint doesn't silently mislabel
    the dump.
    """
    try:
        data = json.loads(body)
    except json.JSONDecodeError as e:
        log.error("kompege API for task %d returned non-JSON: %s", task_number, e)
        return []

    if not isinstance(data, list):
        # Some endpoints might wrap in {"data": [...]}; try once before giving up.
        if isinstance(data, dict) and isinstance(data.get("data"), list):
            data = data["data"]
        else:
            log.error("kompege API for task %d: expected list, got %s", task_number, type(data).__name__)
            return []

    dumps: list[TaskDump] = []
    for item in data:
        if not isinstance(item, dict):
            continue
        text_html = item.get("text") or ""
        if not text_html.strip():
            continue
        task_id = item.get("taskId")
        external_id = str(task_id) if task_id is not None else (item.get("id") or "")
        if not external_id:
            continue
        diff_raw = item.get("difficulty")
        if isinstance(diff_raw, int):
            difficulty = _DIFFICULTY_LABEL.get(diff_raw, str(diff_raw))
        else:
            difficulty = str(diff_raw or "")
        dumps.append(TaskDump(
            task_number=task_number,
            external_id=external_id,
            label=(item.get("comment") or "").strip(),
            difficulty=difficulty,
            stem_html=text_html,
            stem_text=_strip_html(text_html),
            answer=str(item.get("key") or ""),
            solution_html=item.get("solve_text") or "",
            source_url=source_url,
            fetched_at=fetched_at,
            assets=_collect_assets(text_html, item.get("files") or []),
        ))
    return dumps


def write_dump(dump: TaskDump, *, root: Path) -> Path:
    """Writes a single TaskDump to data/raw/kompege/task_{N}/{external_id}.json.

    Idempotent: external_id is the filename, so re-running overwrites cleanly.
    """
    out_dir = root / f"task_{dump.task_number}"
    out_dir.mkdir(parents=True, exist_ok=True)
    path = out_dir / f"{dump.external_id}.json"
    path.write_text(dump.to_json(), "utf-8")
    return path
