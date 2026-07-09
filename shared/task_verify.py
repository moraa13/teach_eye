# [VIBE-CONTEXT]
# Role: Pure answer-verification for the OGE task bank — decides whether a student's raw answer
#        matches a task's canonical answer, with no DB, no network, and no LLM dependencies.
# State: Session 19 — Phase 0 of the task-bank subsystem. Importable by both the server and the
#        standalone bank tool, exactly like shared/config.py, so it is trivially unit-testable.
# Why: Grading must be deterministic and side-effect free so the quiz engine and the variant
#      generator can both rely on the same predicate, and so it can be covered by fast unit tests.

from __future__ import annotations

import re
import unicodedata
from typing import Any

# Verification strategies stored per task in Task.verify_kind.
VERIFY_KINDS = ("exact", "set", "numeric", "regex", "none")


def _normalize_text(value: Any, *, casefold: bool = True, strip_spaces: bool = False) -> str:
    """Canonicalizes a free-text answer for stable comparison.

    Unicode-normalizes (NFKC) so visually identical strings compare equal, trims and collapses
    internal whitespace, optionally removes all spaces, and optionally casefolds. Cyrillic stays
    intact — we only fold case and whitespace, never transliterate.
    """
    text = unicodedata.normalize("NFKC", str(value if value is not None else ""))
    text = text.strip()
    if strip_spaces:
        text = re.sub(r"\s+", "", text)
    else:
        text = re.sub(r"\s+", " ", text)
    if casefold:
        text = text.casefold()
    return text


def _tokenize(value: Any, meta: dict) -> list[str]:
    """Splits an answer into tokens for unordered (set) comparison.

    meta["separator"] controls splitting:
      - "chars" (default): every non-space character is a token, so "БВА" == "АБВ".
      - any other string: literal separator, e.g. "," for "3, 1, 2".
      - "ws": split on whitespace.
    """
    separator = (meta or {}).get("separator", "chars")
    casefold = (meta or {}).get("casefold", True)
    if separator == "chars":
        base = _normalize_text(value, casefold=casefold, strip_spaces=True)
        return [ch for ch in base]
    base = _normalize_text(value, casefold=casefold, strip_spaces=False)
    if separator == "ws":
        return [t for t in base.split() if t]
    return [t.strip() for t in base.split(separator) if t.strip()]


def _to_number(value: Any) -> float | None:
    """Parses a number tolerant of a comma decimal separator and surrounding spaces."""
    text = _normalize_text(value, casefold=False, strip_spaces=True)
    if not text:
        return None
    text = text.replace(",", ".")
    try:
        return float(text)
    except ValueError:
        return None


def check_answer(
    student_raw: Any,
    canonical: Any,
    verify_kind: str,
    meta: dict | None = None,
) -> bool:
    """Returns True if the student's answer satisfies the canonical answer under verify_kind.

    verify_kind:
      - "exact":   normalized string equality. meta: {casefold, strip_spaces}.
      - "set":     unordered token equality (multiset). meta: {separator, casefold}.
      - "numeric": numeric equality within tolerance. meta: {tolerance} (default 0).
      - "regex":   canonical is ignored; meta["pattern"] is fullmatch-ed against the answer.
                   meta: {pattern, flags_ignorecase}.
      - "none":    always False — answer requires manual teacher grading.

    Never raises: a malformed spec or un-parseable input simply yields False, so a single bad
    task can never crash a live quiz grade.
    """
    meta = meta or {}
    kind = (verify_kind or "none").lower()

    if kind == "none":
        return False

    if kind == "exact":
        casefold = meta.get("casefold", True)
        strip_spaces = meta.get("strip_spaces", False)
        return _normalize_text(student_raw, casefold=casefold, strip_spaces=strip_spaces) == \
            _normalize_text(canonical, casefold=casefold, strip_spaces=strip_spaces)

    if kind == "set":
        student_tokens = sorted(_tokenize(student_raw, meta))
        canonical_tokens = sorted(_tokenize(canonical, meta))
        return bool(canonical_tokens) and student_tokens == canonical_tokens

    if kind == "numeric":
        student_num = _to_number(student_raw)
        canonical_num = _to_number(canonical)
        if student_num is None or canonical_num is None:
            return False
        tolerance = meta.get("tolerance", 0)
        try:
            tolerance = abs(float(tolerance))
        except (TypeError, ValueError):
            tolerance = 0.0
        return abs(student_num - canonical_num) <= tolerance

    if kind == "regex":
        pattern = meta.get("pattern")
        if not pattern:
            return False
        flags = re.IGNORECASE if meta.get("flags_ignorecase", True) else 0
        candidate = _normalize_text(student_raw, casefold=False, strip_spaces=False)
        try:
            return re.fullmatch(pattern, candidate, flags) is not None
        except re.error:
            return False

    # Unknown kind — fail closed.
    return False
