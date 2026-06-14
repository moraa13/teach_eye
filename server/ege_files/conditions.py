"""Condition registry.

A Condition pairs human-facing metadata with a pure `solve(numbers, **params)` fn.
Adding a new EGE-17 wording = one entry here. The generator code never changes.

Initial set covers the dominant kompege.ru clusters from docs/ege/17_file_tuples.md.
Expand by appending; do not renumber existing ids (they're used as enum values).
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Callable


Solver = Callable[..., Any]


@dataclass(frozen=True)
class ParamSpec:
    id: str
    label: str
    type: str           # "int" | "text"
    default: Any


@dataclass(frozen=True)
class Condition:
    id: str
    label: str          # short Russian display
    description: str    # full wording template, {k}-style placeholders
    params: tuple[ParamSpec, ...]
    solve: Solver


# ── Solvers ───────────────────────────────────────────────────────────────────

def _pairs_sum_divisible(numbers: list[int], *, k: int) -> int:
    return sum(1 for i in range(len(numbers) - 1)
               if (numbers[i] + numbers[i + 1]) % k == 0)


# ── Registry ──────────────────────────────────────────────────────────────────

CONDITIONS: dict[str, Condition] = {
    "pairs_sum_divisible": Condition(
        id="pairs_sum_divisible",
        label="Пары: сумма кратна K",
        description=(
            "Определите количество пар элементов последовательности, "
            "сумма которых кратна {k}."
        ),
        params=(ParamSpec("k", "Делитель K", "int", 7),),
        solve=_pairs_sum_divisible,
    ),
}


def get_condition(condition_id: str) -> Condition:
    if condition_id not in CONDITIONS:
        raise KeyError(f"Unknown EGE-17 condition: {condition_id!r}")
    return CONDITIONS[condition_id]
