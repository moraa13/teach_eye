"""Corpus analyser: kompege dumps → draft template skeleton.

Given a directory of TaskDumps for one EGE task number, this script:
  * splits each task stem into sentences,
  * finds "invariant" sentences (literal across ≥ THRESHOLD of the corpus) → the
    theory blocks that go into stem_template as literals,
  * scans the rest for variable parameters (IPs, masks, ints, formulas, …) →
    candidates for free-text slots learners change between variants,
  * clusters the "what to find" + "how to answer" endings via difflib so common
    phrasings surface as enum options.

Output: `data/templates/task_{N}.draft.json` — a black-box draft that the
maintainer hand-edits into a real template_engine.py family entry.

Usage:
    python scripts/analyse_task_corpus.py --task 13
    python scripts/analyse_task_corpus.py --task 13 --threshold 0.7  # looser invariant match
"""
from __future__ import annotations

import argparse
import collections
import difflib
import json
import logging
import re
import sys
from dataclasses import asdict, dataclass, field
from pathlib import Path

log = logging.getLogger("analyse_corpus")

DEFAULT_DUMP_ROOT = Path("data/raw/kompege")
DEFAULT_OUT_DIR = Path("data/templates")
DEFAULT_INVARIANT_THRESHOLD = 0.4        # paragraph present in ≥40% of corpus → invariant.
# Why 0.4: kompege variants are authored by different contributors who paraphrase the same
# theory paragraph 2–3 ways ("к заданному адресу узла и маске сети" vs "к ip-адресу узла и
# маске"). Each redaction caps around 45% of the corpus; 0.4 surfaces the dominant phrasing
# of each. The maintainer collapses the variants by hand when copy-pasting into stem_template.
DEFAULT_CLUSTER_RATIO = 0.7              # difflib.SequenceMatcher threshold for ending clusters
DEFAULT_MIN_CLUSTER_SIZE = 3             # a phrasing appears ≥3 times → real enum option


# Regex bank for slot candidate extraction. Order matters — the first match for
# a given span wins, so put specific patterns above generic ones (mask > IP > int).
_SLOT_PATTERNS = [
    ("ipv4_mask", re.compile(r"\b(255\.(?:\d{1,3}\.){2}\d{1,3})\b")),
    ("ipv4",      re.compile(r"\b((?:\d{1,3}\.){3}\d{1,3})\b")),
    ("binary",    re.compile(r"\b([01]{6,})\b")),
    ("hex",       re.compile(r"\b(0x[0-9A-Fa-f]{2,})\b")),
    ("base_n",    re.compile(r"\b(\d+)([₀-₉]+|_{?\d+}?)\b")),  # 1100₂ / 1100_2
    ("power",     re.compile(r"\b(\d+)\^(\d+)\b")),
    ("big_int",   re.compile(r"\b(\d{3,})\b")),
    ("small_int", re.compile(r"\b(\d{1,2})\b")),
]


@dataclass
class DraftTemplate:
    task_number: int
    corpus_size: int
    invariant_paragraphs: list[str] = field(default_factory=list)
    slot_candidates: list[dict] = field(default_factory=list)
    question_clusters: list[dict] = field(default_factory=list)
    answer_format_clusters: list[dict] = field(default_factory=list)
    stem_template_skeleton: str = ""

    def to_json(self) -> str:
        return json.dumps(asdict(self), ensure_ascii=False, indent=2)


# ── Text utilities ──────────────────────────────────────────────────────────

def _normalize_ws(s: str) -> str:
    return re.sub(r"\s+", " ", s or "").strip()


_SENTENCE_SPLIT = re.compile(r"(?<=[.!?])\s+(?=[А-ЯA-Z])")


def _split_sentences(text: str) -> list[str]:
    """Split on .!? followed by an uppercase letter (RU or LAT)."""
    text = _normalize_ws(text)
    if not text:
        return []
    parts = _SENTENCE_SPLIT.split(text)
    return [p.strip() for p in parts if p.strip()]


_AUTHOR_PREFIX_RE = re.compile(
    # Leading "(Л. Шастин)", "(<a ...>М. Попков</a>)", "(PRO100 ЕГЭ)" etc — kompege variants
    # tag each task with the contributor, but the body that follows is the canonical text.
    r"^\s*\(\s*[^)]{1,80}\)\s*",
)


def _normalize_for_match(s: str) -> str:
    """Lowercase + strip numerals so 'найди ... 146.180.173.153' matches across variants.

    Used ONLY for the invariant comparison — slot extraction sees the original text.
    Strips a leading "(Author name)" prefix because kompege variants disagree only on
    the author tag; the theory paragraph that follows is identical.
    """
    s = _AUTHOR_PREFIX_RE.sub("", s)
    s = s.lower()
    s = re.sub(r"\d+(?:[.,]\d+)?", "N", s)        # numbers → N
    s = re.sub(r"[«»\"'`]", "", s)                # smart quotes
    s = re.sub(r"\s+", " ", s).strip()
    return s


# ── Loading ─────────────────────────────────────────────────────────────────

def _load_corpus(dump_dir: Path) -> list[dict]:
    """Read all *.json files under dump_dir into a list of dump dicts.

    Skips unreadable files with a warning rather than crashing — the corpus
    is wide and one malformed dump shouldn't sink the whole analysis.
    """
    dumps: list[dict] = []
    for path in sorted(dump_dir.glob("*.json")):
        try:
            dumps.append(json.loads(path.read_text("utf-8")))
        except (OSError, ValueError) as e:
            log.warning("skip %s: %s", path.name, e)
    return dumps


# ── Invariant paragraphs ────────────────────────────────────────────────────

def _find_invariant_sentences(dumps: list[dict], threshold: float) -> list[str]:
    """Sentences present (in normalized form) in ≥ threshold fraction of dumps.

    Returns the *first observed* original-cased text for each invariant sentence —
    so downstream sees real punctuation and the right specific number-placeholder
    spelling, not the normalized form.
    """
    if not dumps:
        return []
    counts: collections.Counter[str] = collections.Counter()
    first_seen: dict[str, str] = {}
    for d in dumps:
        sents = _split_sentences(d.get("stem_text", ""))
        for sent in set(_normalize_for_match(s) for s in sents):
            counts[sent] += 1
        for sent in sents:
            key = _normalize_for_match(sent)
            first_seen.setdefault(key, sent)
    cutoff = max(1, int(round(threshold * len(dumps))))
    invariants = [first_seen[key] for key, n in counts.most_common() if n >= cutoff]
    return invariants


# ── Slot candidate extraction ───────────────────────────────────────────────

def _extract_slot_candidates(dumps: list[dict], invariant_set: set[str]) -> list[dict]:
    """For each regex bucket, collect distinct values across the whole corpus.

    A value that appears in *every* dump is a literal (e.g. the example IP
    "111.22.3.44" hardcoded into every variant's example) — we mark those
    `looks_literal: True` so the maintainer can ignore them. Variable values
    appear in only a subset of dumps and form the actual slots.

    Note we deliberately scan invariant sentences too — by construction the
    *template* of those sentences is invariant ("Сеть задана IP-адресом X и
    маской Y") while X, Y are the slots.
    """
    # bucket: kind → value → set of dump indices it appeared in
    buckets: dict[str, dict[str, set[int]]] = collections.defaultdict(lambda: collections.defaultdict(set))
    for idx, d in enumerate(dumps):
        text = d.get("stem_text", "")
        for kind, pat in _SLOT_PATTERNS:
            for m in pat.finditer(text):
                buckets[kind][m.group(0)].add(idx)

    n_dumps = len(dumps)
    candidates = []
    for kind, by_value in buckets.items():
        distinct = len(by_value)
        if distinct < 3:
            continue
        sorted_values = sorted(by_value.items(), key=lambda kv: -len(kv[1]))
        examples = []
        for value, dump_indices in sorted_values[:8]:
            examples.append({
                "value": value,
                "dump_count": len(dump_indices),
                "looks_literal": len(dump_indices) == n_dumps,  # appeared in every dump → not a slot
            })
        candidates.append({
            "kind": kind,
            "distinct_count": distinct,
            "examples": examples,
        })
    # Surface the busiest buckets first.
    candidates.sort(key=lambda c: c["distinct_count"], reverse=True)
    return candidates


# ── Ending clustering ───────────────────────────────────────────────────────

def _last_sentences(text: str, n: int = 2) -> str:
    sents = _split_sentences(text)
    return _normalize_ws(" ".join(sents[-n:]))


def _cluster_phrasings(
    phrases: list[str], *, ratio: float, min_size: int,
) -> list[dict]:
    """Greedy clustering: each phrase joins the first existing cluster whose
    representative matches at >= `ratio`, else starts a new one.

    Not the prettiest algorithm, but for a corpus of 20-100 it's plenty and the
    output is interpretable — each cluster reports its size and example text,
    which is what the maintainer reads to write the enum.
    """
    clusters: list[list[str]] = []
    for phrase in phrases:
        norm = _normalize_for_match(phrase)
        if not norm:
            continue
        placed = False
        for cluster in clusters:
            rep = _normalize_for_match(cluster[0])
            if difflib.SequenceMatcher(None, rep, norm).ratio() >= ratio:
                cluster.append(phrase)
                placed = True
                break
        if not placed:
            clusters.append([phrase])
    out = []
    for cluster in clusters:
        if len(cluster) < min_size:
            continue
        out.append({"size": len(cluster), "example": cluster[0], "members": cluster[:5]})
    out.sort(key=lambda c: c["size"], reverse=True)
    return out


def _question_phrasings(dumps: list[dict]) -> list[str]:
    """Sentences containing 'найдите|определите|укажите|вычислите' — the 'что найти' line."""
    pat = re.compile(r"\b(найдите|определите|укажите|вычислите|сколько|посчитайте)\b", re.IGNORECASE)
    phrases: list[str] = []
    for d in dumps:
        for sent in _split_sentences(d.get("stem_text", "")):
            if pat.search(sent):
                phrases.append(sent)
    return phrases


def _answer_format_phrasings(dumps: list[dict]) -> list[str]:
    """Sentences containing 'в ответе ...' — the 'как записать' line."""
    pat = re.compile(r"в\s+ответе\b", re.IGNORECASE)
    phrases: list[str] = []
    for d in dumps:
        for sent in _split_sentences(d.get("stem_text", "")):
            if pat.search(sent):
                phrases.append(sent)
    return phrases


# ── Skeleton synthesis ──────────────────────────────────────────────────────

def _build_skeleton(invariants: list[str], slot_candidates: list[dict]) -> str:
    """Glue invariant sentences with `{slot_K}` placeholders between them.

    This is purely a hint for the maintainer — the real stem_template will be
    hand-crafted, but starting from a skeleton beats starting from a blank page.
    """
    if not invariants:
        return ""
    pieces = []
    for i, sent in enumerate(invariants):
        pieces.append(sent)
        if i < len(invariants) - 1 and i < len(slot_candidates):
            pieces.append(f"{{slot_{slot_candidates[i]['kind']}}}")
    return "\n\n".join(pieces)


# ── Orchestrator ────────────────────────────────────────────────────────────

def analyse_task(
    task_number: int,
    *,
    dump_root: Path,
    out_dir: Path,
    threshold: float,
    cluster_ratio: float,
    min_cluster_size: int,
) -> Path:
    dump_dir = dump_root / f"task_{task_number}"
    if not dump_dir.is_dir():
        raise FileNotFoundError(f"No dumps for task {task_number} at {dump_dir}")
    dumps = _load_corpus(dump_dir)
    if not dumps:
        raise RuntimeError(f"Corpus at {dump_dir} is empty")
    log.info("[task %d] loaded %d dumps", task_number, len(dumps))

    invariants = _find_invariant_sentences(dumps, threshold)
    invariant_set = {_normalize_for_match(s) for s in invariants}
    log.info("[task %d] %d invariant sentence(s) at threshold %.2f", task_number, len(invariants), threshold)

    slot_candidates = _extract_slot_candidates(dumps, invariant_set)
    log.info("[task %d] %d slot candidate kind(s)", task_number, len(slot_candidates))

    questions = _cluster_phrasings(
        _question_phrasings(dumps), ratio=cluster_ratio, min_size=min_cluster_size,
    )
    answer_formats = _cluster_phrasings(
        _answer_format_phrasings(dumps), ratio=cluster_ratio, min_size=min_cluster_size,
    )
    log.info(
        "[task %d] %d question cluster(s), %d answer-format cluster(s)",
        task_number, len(questions), len(answer_formats),
    )

    draft = DraftTemplate(
        task_number=task_number,
        corpus_size=len(dumps),
        invariant_paragraphs=invariants,
        slot_candidates=slot_candidates,
        question_clusters=questions,
        answer_format_clusters=answer_formats,
        stem_template_skeleton=_build_skeleton(invariants, slot_candidates),
    )
    out_dir.mkdir(parents=True, exist_ok=True)
    out_path = out_dir / f"task_{task_number}.draft.json"
    out_path.write_text(draft.to_json(), "utf-8")
    log.info("[task %d] wrote draft to %s", task_number, out_path)
    return out_path


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="kompege corpus → draft template")
    p.add_argument("--task", type=int, required=True, help="EGE task number 1..27")
    p.add_argument("--dump-root", type=Path, default=DEFAULT_DUMP_ROOT,
                   help=f"Where dumps live (default {DEFAULT_DUMP_ROOT})")
    p.add_argument("--out", type=Path, default=DEFAULT_OUT_DIR,
                   help=f"Where to write draft (default {DEFAULT_OUT_DIR})")
    p.add_argument("--threshold", type=float, default=DEFAULT_INVARIANT_THRESHOLD,
                   help=f"Fraction of corpus a sentence must hit to count as invariant (default {DEFAULT_INVARIANT_THRESHOLD})")
    p.add_argument("--cluster-ratio", type=float, default=DEFAULT_CLUSTER_RATIO,
                   help=f"SequenceMatcher ratio for ending clusters (default {DEFAULT_CLUSTER_RATIO})")
    p.add_argument("--min-cluster-size", type=int, default=DEFAULT_MIN_CLUSTER_SIZE,
                   help=f"Skip clusters with fewer members than this (default {DEFAULT_MIN_CLUSTER_SIZE})")
    p.add_argument("-v", "--verbose", action="store_true")
    args = p.parse_args(argv)

    logging.basicConfig(
        level=logging.DEBUG if args.verbose else logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
    )

    analyse_task(
        args.task,
        dump_root=args.dump_root,
        out_dir=args.out,
        threshold=args.threshold,
        cluster_ratio=args.cluster_ratio,
        min_cluster_size=args.min_cluster_size,
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())
