"""Polish pass: characterise slot value distributions per EGE task type.

Given a corpus of dumps for one task number, this script answers:

  * For each detected slot kind (ipv4, ipv4_mask, big_int, small_int, …), what
    are the *typical* values teachers will pick, what are the *boundaries* of
    the value space, what's *common-but-not-everywhere*, and what's a *rare
    outlier* (often a hint of a sub-genre or a typo in the source).

  * For numeric slots, the actual min/max/median/p10/p90 — feeds the `range`
    of int slots in template_engine.py without us guessing.

  * For categorical slots (IPs, masks, binary strings), top-N frequent and
    bottom-N rare values — feeds `options` enums and singleton warnings.

Output:
  data/templates/task_{N}.polished.json   — structured stats
  data/templates/SLOT_REFERENCE.md         — readable per-task summary (all tasks merged)

Usage:
    python scripts/polish_corpus.py --task 13
    python scripts/polish_corpus.py --all       # every task # found under data/raw/kompege/
"""
from __future__ import annotations

import argparse
import collections
import json
import logging
import re
import statistics
import sys
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any

log = logging.getLogger("polish_corpus")

DEFAULT_DUMP_ROOT = Path("data/raw/kompege")
DEFAULT_OUT_DIR = Path("data/templates")

# Categorisation thresholds, applied to the per-value coverage `dump_count / corpus_size`.
# Tuned on task 13 (169 dumps): 0.30 picks up the "everyone uses this mask" canon, 0.05 picks
# up the "frequently seen" tier, 2 occurrences = "long tail", 1 = "singleton outlier".
FREQUENT_FRACTION = 0.30        # ≥ 30% of corpus → "frequent / safe default"
COMMON_FRACTION   = 0.05        # ≥ 5%  of corpus → "common, ok for an option"
LONG_TAIL_MIN_OCCURRENCES = 2   # appears 2+ times but below common → long tail

# Regex bank — MUST stay in lockstep with scripts/analyse_task_corpus.py so the slot kinds
# we report on are the same ones the draft template already references.
_SLOT_PATTERNS = [
    ("ipv4_mask", re.compile(r"\b(255\.(?:\d{1,3}\.){2}\d{1,3})\b")),
    ("ipv4",      re.compile(r"\b((?:\d{1,3}\.){3}\d{1,3})\b")),
    ("binary",    re.compile(r"\b([01]{6,})\b")),
    ("hex",       re.compile(r"\b(0x[0-9A-Fa-f]{2,})\b")),
    ("power",     re.compile(r"\b(\d+)\^(\d+)\b")),
    ("big_int",   re.compile(r"\b(\d{3,})\b")),
    ("small_int", re.compile(r"\b(\d{1,2})\b")),
]

# Kinds whose values are inherently numeric — for those we also compute min/max/median/p10/p90.
_NUMERIC_KINDS = {"big_int", "small_int"}


@dataclass
class ValueBucket:
    value: str
    dump_count: int
    fraction: float

    @classmethod
    def from_count(cls, value: str, count: int, total: int) -> "ValueBucket":
        return cls(value=value, dump_count=count, fraction=round(count / max(total, 1), 4))


@dataclass
class NumericStats:
    """Only populated for numeric slot kinds — int.value of each occurrence."""
    min: int
    max: int
    median: int
    p10: int                 # 10th percentile — soft lower bound for "typical"
    p90: int                 # 90th percentile — soft upper bound for "typical"
    sample_count: int        # raw count of numeric values (parsed successfully)


@dataclass
class SlotStat:
    kind: str
    distinct_values: int
    total_occurrences: int   # sum of dump counts across all values

    # 🟢 frequent — appears in ≥ FREQUENT_FRACTION of corpus; canonical / default candidates.
    frequent: list[ValueBucket] = field(default_factory=list)
    # 🟡 common — between COMMON_FRACTION and FREQUENT_FRACTION; safe enum extras.
    common: list[ValueBucket] = field(default_factory=list)
    # 🔵 long-tail count (2..COMMON_FRACTION-1 occurrences) — they exist but only authoring
    # references should mention them; teacher rarely needs these as defaults.
    long_tail_count: int = 0
    long_tail_examples: list[ValueBucket] = field(default_factory=list)
    # ⚠ singletons — 1 occurrence; often a typo, a unique exotic, or a hint of a sub-genre.
    singleton_count: int = 0
    singleton_examples: list[ValueBucket] = field(default_factory=list)

    # boundaries — extremes from the entire corpus (frequent + common + tail + singletons).
    boundary_min: ValueBucket | None = None
    boundary_max: ValueBucket | None = None

    # Numeric-only: distribution stats over the underlying int values.
    numeric: NumericStats | None = None


@dataclass
class TaskPolish:
    task_number: int
    corpus_size: int
    slots: list[SlotStat]

    def to_json(self) -> str:
        return json.dumps(asdict(self), ensure_ascii=False, indent=2)


# ── Helpers ─────────────────────────────────────────────────────────────────

def _load_dumps(dump_dir: Path) -> list[dict]:
    dumps: list[dict] = []
    for path in sorted(dump_dir.glob("*.json")):
        try:
            dumps.append(json.loads(path.read_text("utf-8")))
        except (OSError, ValueError) as e:
            log.warning("skip %s: %s", path.name, e)
    return dumps


def _collect_values(
    dumps: list[dict],
) -> dict[str, dict[str, set[int]]]:
    """For each slot kind, bucket: kind → value → set of dump indices it appeared in."""
    buckets: dict[str, dict[str, set[int]]] = collections.defaultdict(lambda: collections.defaultdict(set))
    for idx, dump in enumerate(dumps):
        text = dump.get("stem_text", "")
        for kind, pat in _SLOT_PATTERNS:
            for m in pat.finditer(text):
                buckets[kind][m.group(0)].add(idx)
    return buckets


def _percentile(values: list[int], q: float) -> int:
    """qth percentile (0..100) by linear interpolation."""
    if not values:
        return 0
    values = sorted(values)
    if len(values) == 1:
        return values[0]
    rank = (q / 100) * (len(values) - 1)
    lo = int(rank)
    hi = min(lo + 1, len(values) - 1)
    frac = rank - lo
    return int(round(values[lo] + (values[hi] - values[lo]) * frac))


def _numeric_stats(by_value: dict[str, set[int]]) -> NumericStats | None:
    """Distribution over the raw int values, weighted by how many dumps each occurred in."""
    samples: list[int] = []
    for value, dump_indices in by_value.items():
        try:
            n = int(value)
        except ValueError:
            continue
        # Weight by number of dumps using this value — so the median reflects what the
        # corpus actually shows, not what's lexically distinct.
        samples.extend([n] * len(dump_indices))
    if not samples:
        return None
    return NumericStats(
        min=min(samples),
        max=max(samples),
        median=int(statistics.median(samples)),
        p10=_percentile(samples, 10),
        p90=_percentile(samples, 90),
        sample_count=len(samples),
    )


def _build_slot_stat(kind: str, by_value: dict[str, set[int]], corpus_size: int) -> SlotStat:
    items = [(v, len(idx_set)) for v, idx_set in by_value.items()]
    items.sort(key=lambda kv: -kv[1])
    total = sum(c for _, c in items)
    stat = SlotStat(kind=kind, distinct_values=len(items), total_occurrences=total)

    for value, count in items:
        bucket = ValueBucket.from_count(value, count, corpus_size)
        frac = bucket.fraction
        if frac >= FREQUENT_FRACTION:
            stat.frequent.append(bucket)
        elif frac >= COMMON_FRACTION:
            stat.common.append(bucket)
        elif count >= LONG_TAIL_MIN_OCCURRENCES:
            stat.long_tail_count += 1
            if len(stat.long_tail_examples) < 6:
                stat.long_tail_examples.append(bucket)
        else:  # count == 1
            stat.singleton_count += 1
            if len(stat.singleton_examples) < 6:
                stat.singleton_examples.append(bucket)

    if kind in _NUMERIC_KINDS:
        stat.numeric = _numeric_stats(by_value)
        # For numeric, boundary = min/max integer; coverage tells the rarity.
        numeric_items = []
        for v, c in items:
            try:
                numeric_items.append((int(v), v, c))
            except ValueError:
                continue
        if numeric_items:
            mn = min(numeric_items, key=lambda t: t[0])
            mx = max(numeric_items, key=lambda t: t[0])
            stat.boundary_min = ValueBucket.from_count(mn[1], mn[2], corpus_size)
            stat.boundary_max = ValueBucket.from_count(mx[1], mx[2], corpus_size)
    else:
        # Categorical: there's no natural "min/max", so just expose the rarest and most
        # common as soft markers of where the value space stretches.
        if items:
            stat.boundary_min = ValueBucket.from_count(items[-1][0], items[-1][1], corpus_size)
            stat.boundary_max = ValueBucket.from_count(items[0][0], items[0][1], corpus_size)

    return stat


# ── Markdown report ─────────────────────────────────────────────────────────

def _format_value_row(bucket: ValueBucket, total: int) -> str:
    pct = bucket.fraction * 100
    return f"`{bucket.value}` — {bucket.dump_count}/{total} ({pct:.1f}%)"


_KIND_LABEL = {
    "ipv4":       "IP-адреса",
    "ipv4_mask":  "Маски сети",
    "binary":     "Двоичные строки",
    "hex":        "16-ричные",
    "power":      "Степени",
    "big_int":    "Целые ≥ 100",
    "small_int":  "Целые 0..99",
}


def _render_markdown(polishes: list[TaskPolish]) -> str:
    lines = [
        "# Slot reference — EGE corpus value distributions",
        "",
        "Generated by `scripts/polish_corpus.py`. For each task # and each slot kind, the table",
        "below shows the value buckets used to size the constructor: 🟢 frequent (safe defaults),",
        "🟡 common (good enum options), 🔵 long-tail (mention but rarely pick), ⚠ singleton outlier.",
        "",
        f"_Thresholds: frequent ≥ {int(FREQUENT_FRACTION*100)}% of corpus,"
        f" common ≥ {int(COMMON_FRACTION*100)}%, long tail ≥ {LONG_TAIL_MIN_OCCURRENCES} occurrences._",
        "",
    ]
    for polish in polishes:
        lines.append(f"## Задание №{polish.task_number} (корпус: {polish.corpus_size})")
        lines.append("")
        if not polish.slots:
            lines.append("_Слотов не найдено в корпусе._")
            lines.append("")
            continue
        for slot in polish.slots:
            label = _KIND_LABEL.get(slot.kind, slot.kind)
            lines.append(f"### `{slot.kind}` — {label} ({slot.distinct_values} различных значений)")
            lines.append("")
            if slot.numeric:
                n = slot.numeric
                lines.append(
                    f"**Числовое распределение:** min={n.min}, p10={n.p10}, median={n.median}, "
                    f"p90={n.p90}, max={n.max} (на {n.sample_count} вхождений)."
                )
                lines.append("")
            if slot.boundary_min and slot.boundary_max:
                lines.append(
                    f"**Границы корпуса:** мин={_format_value_row(slot.boundary_min, polish.corpus_size)},"
                    f" макс={_format_value_row(slot.boundary_max, polish.corpus_size)}"
                )
                lines.append("")
            if slot.frequent:
                lines.append(f"🟢 **Частые** (≥ {int(FREQUENT_FRACTION*100)}% корпуса) — кандидаты в `default`:")
                for b in slot.frequent:
                    lines.append(f"- {_format_value_row(b, polish.corpus_size)}")
                lines.append("")
            if slot.common:
                lines.append(f"🟡 **Обычные** (≥ {int(COMMON_FRACTION*100)}% корпуса) — кандидаты в `options`:")
                for b in slot.common[:10]:
                    lines.append(f"- {_format_value_row(b, polish.corpus_size)}")
                if len(slot.common) > 10:
                    lines.append(f"- _…ещё {len(slot.common) - 10} значений в этом ведре_")
                lines.append("")
            if slot.long_tail_count:
                lines.append(f"🔵 **Длинный хвост** ({slot.long_tail_count} значений, 2+ раз):")
                for b in slot.long_tail_examples:
                    lines.append(f"- {_format_value_row(b, polish.corpus_size)}")
                lines.append("")
            if slot.singleton_count:
                lines.append(f"⚠ **Одиночки** ({slot.singleton_count} значений, по 1 разу — выбросы):")
                for b in slot.singleton_examples:
                    lines.append(f"- {_format_value_row(b, polish.corpus_size)}")
                lines.append("")
    return "\n".join(lines)


# ── Orchestrator ────────────────────────────────────────────────────────────

def polish_task(task_number: int, *, dump_root: Path, out_dir: Path) -> TaskPolish:
    dump_dir = dump_root / f"task_{task_number}"
    if not dump_dir.is_dir():
        raise FileNotFoundError(f"No dumps for task {task_number} at {dump_dir}")
    dumps = _load_dumps(dump_dir)
    if not dumps:
        raise RuntimeError(f"Empty corpus at {dump_dir}")

    by_kind = _collect_values(dumps)
    # Sort slot kinds by total occurrences — busiest first reads more usefully in the .md.
    kinds_sorted = sorted(by_kind.keys(),
                         key=lambda k: -sum(len(v) for v in by_kind[k].values()))

    slots = []
    for kind in kinds_sorted:
        slots.append(_build_slot_stat(kind, by_kind[kind], len(dumps)))

    polish = TaskPolish(task_number=task_number, corpus_size=len(dumps), slots=slots)
    out_dir.mkdir(parents=True, exist_ok=True)
    (out_dir / f"task_{task_number}.polished.json").write_text(polish.to_json(), "utf-8")
    log.info("[task %d] %d slot kinds → task_%d.polished.json",
             task_number, len(slots), task_number)
    return polish


def discover_tasks(dump_root: Path) -> list[int]:
    nums: list[int] = []
    for path in sorted(dump_root.glob("task_*")):
        if not path.is_dir():
            continue
        try:
            nums.append(int(path.name.removeprefix("task_")))
        except ValueError:
            continue
    return nums


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="EGE corpus → slot value distribution stats")
    p.add_argument("--task", type=int, help="Single task number")
    p.add_argument("--tasks", type=str, help="Comma-separated task numbers")
    p.add_argument("--all", action="store_true",
                   help="Process every task # found under --dump-root")
    p.add_argument("--dump-root", type=Path, default=DEFAULT_DUMP_ROOT)
    p.add_argument("--out", type=Path, default=DEFAULT_OUT_DIR)
    p.add_argument("--no-markdown", action="store_true",
                   help="Skip generating SLOT_REFERENCE.md")
    args = p.parse_args(argv)

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

    if args.all:
        task_numbers = discover_tasks(args.dump_root)
    elif args.tasks:
        task_numbers = [int(n) for n in args.tasks.split(",") if n.strip()]
    elif args.task is not None:
        task_numbers = [args.task]
    else:
        p.error("Provide --task N, --tasks N1,N2,..., or --all")

    polishes = []
    for n in sorted(task_numbers):
        try:
            polishes.append(polish_task(n, dump_root=args.dump_root, out_dir=args.out))
        except (FileNotFoundError, RuntimeError) as e:
            log.error("[task %d] %s", n, e)

    if polishes and not args.no_markdown:
        md = _render_markdown(polishes)
        path = args.out / "SLOT_REFERENCE.md"
        path.write_text(md, "utf-8")
        log.info("wrote %s (%d tasks)", path, len(polishes))
    return 0


if __name__ == "__main__":
    sys.exit(main())
