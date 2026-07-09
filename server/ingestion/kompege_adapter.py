# [VIBE-CONTEXT]
# Role: Ingestion adapter for kompege.ru JSON dumps — turns one task_*/N.json file into a
#        CanonicalTaskDraft for the EGE track.
# State: Session 21 — placeholder-templates rollout. 9 task numbers scraped to date.
# Why: kompege.ru is the canonical KEGE reference bank; we ingest its scraped JSON to populate
#      `task_source="kompege"` reference Tasks the constructor and library can show.

from __future__ import annotations

import json
import re
from pathlib import Path
from typing import Any, Iterable

from .base import CanonicalTaskDraft, IngestionAdapter

# Map EGE task number → task_family slug. Source: docs/EGE_CONSTRUCTOR_PLAN.md table line 92.
EGE_FAMILY_BY_NUMBER: dict[int, str] = {
    1: "ege-graph-shortest",
    2: "ege-truth-table",
    3: "ege-db-multi",
    4: "ege-fano-unknown-code",
    5: "ege-cond-executor",
    6: "ege-turtle",
    7: "ege-encoding-volume",
    8: "ege-word-list",
    9: "ege-xlsx-rows",
    10: "ege-text-search",
    11: "ege-bit-encoding",
    12: "ege-editor-executor",
    13: "ege-network-mask",
    14: "ege-bases-poly",
    15: "ege-logic-segments",
    16: "ege-recursion",
    17: "ege-file-tuples",
    18: "ege-grid-dp",
    19: "ege-game-theory",
    20: "ege-game-theory",
    21: "ege-game-theory",
    22: "ege-multivar-trace",
    23: "ege-count-programs",
    24: "ege-string-search",
    25: "ege-divisors-search",
    26: "ege-file-sort",
    27: "ege-two-file-param",
}

_DIFFICULTY_MAP = {
    "базовый": "easy",
    "повышенный": "medium",
    "высокий": "hard",
}

_TASK_DIR_RE = re.compile(r"task_(\d+)$")


def _detect_task_number(path: Path) -> int | None:
    """Find the integer N from a `.../task_N/file.json` path; None if not detectable."""
    for part in reversed(path.parts):
        m = _TASK_DIR_RE.match(part)
        if m:
            return int(m.group(1))
    return None


def _html_to_text(html: str) -> str:
    """Minimal HTML→text fallback when stem_text is missing — drop tags, decode &nbsp;."""
    no_tags = re.sub(r"<[^>]+>", " ", html or "")
    decoded = no_tags.replace("&nbsp;", " ").replace("&ndash;", "–").replace("&mdash;", "—")
    return re.sub(r"\s+", " ", decoded).strip()


def _looks_numeric(answer: str) -> bool:
    s = (answer or "").strip().replace(",", ".")
    if not s:
        return False
    try:
        float(s)
        return True
    except ValueError:
        return False


class KompegeAdapter(IngestionAdapter):
    """Parses kompege.ru JSON dumps into CanonicalTaskDraft list.

    Input `raw` shapes:
      - Path or str pointing to a directory (`data/raw/kompege/task_13/`) — all *.json inside used.
      - Iterable of Path / str (each a single JSON file).
      - A single Path / str pointing to one JSON file.

    Files outside a `task_N` parent directory must carry `task_number` inside the JSON itself.
    """

    source_kind = "kompege"

    def parse(self, raw: Any) -> list[CanonicalTaskDraft]:
        paths = list(self._iter_paths(raw))
        drafts: list[CanonicalTaskDraft] = []
        for path in paths:
            try:
                payload = json.loads(path.read_text(encoding="utf-8"))
            except Exception as exc:
                drafts.append(CanonicalTaskDraft(
                    exam_track="EGE",
                    stem="",
                    source_ref=str(path),
                    warnings=[f"json_parse_error:{exc!r}"],
                ))
                continue
            drafts.append(self._parse_one(payload, path))
        return drafts

    @staticmethod
    def _iter_paths(raw: Any) -> Iterable[Path]:
        if raw is None:
            return iter(())
        if isinstance(raw, (str, Path)):
            p = Path(raw)
            if p.is_dir():
                return sorted(p.glob("*.json"))
            return iter([p])
        # Iterable of paths.
        return (Path(p) for p in raw)

    def _parse_one(self, payload: dict[str, Any], path: Path) -> CanonicalTaskDraft:
        warnings: list[str] = []

        # task number: prefer JSON field, fall back to directory name.
        task_number = payload.get("task_number")
        if not isinstance(task_number, int):
            task_number = _detect_task_number(path)
        if task_number is None:
            warnings.append("missing_task_number")
            task_number = 0

        family = EGE_FAMILY_BY_NUMBER.get(int(task_number))
        if family is None and task_number:
            warnings.append(f"unknown_family_for_task:{task_number}")

        stem = (payload.get("stem_text") or "").strip()
        if not stem:
            html = payload.get("stem_html") or ""
            stem = _html_to_text(html)
            if not stem:
                warnings.append("empty_stem")

        answer = payload.get("answer")
        canonical_answer = None if answer is None else str(answer).strip()
        if not canonical_answer:
            warnings.append("empty_answer")

        verify_kind = "numeric" if canonical_answer and _looks_numeric(canonical_answer) else "exact"
        verify_meta = {"tolerance": 0} if verify_kind == "numeric" else {"casefold": True}

        difficulty_raw = (payload.get("difficulty") or "").strip().lower()
        difficulty = _DIFFICULTY_MAP.get(difficulty_raw)
        if difficulty_raw and difficulty is None:
            warnings.append(f"unknown_difficulty:{difficulty_raw}")

        external_id = str(payload.get("external_id") or path.stem)
        label = payload.get("label")
        title_suffix = label or external_id
        title = f"ЕГЭ №{task_number} — {title_suffix}" if task_number else f"ЕГЭ — {title_suffix}"

        topic_slugs = [f"ege-task-{task_number}"] if task_number else []

        payload_blob = {
            "stem_html": payload.get("stem_html"),
            "solution_html": payload.get("solution_html"),
            "assets": payload.get("assets") or [],
            "source_url": payload.get("source_url"),
            "fetched_at": payload.get("fetched_at"),
            "label": label,
        }

        return CanonicalTaskDraft(
            title=title,
            oge_task_number=int(task_number) if task_number else None,
            exam_task_number=int(task_number) if task_number else None,
            exam_track="EGE",
            task_family=family,
            difficulty=difficulty,
            topic_slugs=topic_slugs,
            stem=stem,
            question="",
            answer_format=("целое_число" if verify_kind == "numeric" else "строка"),
            canonical_answer=canonical_answer,
            verify_kind=verify_kind,
            verify_meta=verify_meta,
            payload=payload_blob,
            source_external_id=external_id,
            source_ref=payload.get("source_url") or str(path),
            warnings=warnings,
        )
