"""Condition registry.

A Condition pairs human-facing metadata with a pure `solve(numbers, **params)` fn.
Adding a new EGE-17 wording = one entry here. The generator code never changes.

Two flavours:
  * element-count: counts individual numbers matching a predicate.
  * tuple-aggregate: counts consecutive tuples (size T) whose aggregate satisfies a constraint.

Expand by appending; do not renumber existing ids (they're enum values on the client).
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
    description: str
    params: tuple[ParamSpec, ...]
    solve: Solver


# ── Solvers: element-count predicates ─────────────────────────────────────────

def _count_divisible_by_k(numbers: list[int], *, k: int) -> int:
    if k == 0:
        raise ValueError("k must be non-zero")
    return sum(1 for x in numbers if x % k == 0)


def _count_not_divisible_by_k(numbers: list[int], *, k: int) -> int:
    if k == 0:
        raise ValueError("k must be non-zero")
    return sum(1 for x in numbers if x % k != 0)


def _count_ending_with(numbers: list[int], *, suffix: int) -> int:
    """Count numbers whose decimal representation ends with `suffix`.
    Matches by string suffix on abs(x) so negatives behave intuitively."""
    s = str(suffix)
    return sum(1 for x in numbers if str(abs(x)).endswith(s))


def _count_remainder(numbers: list[int], *, n: int, r: int) -> int:
    if n <= 0:
        raise ValueError("n must be positive")
    return sum(1 for x in numbers if x % n == r % n)


def _count_above_mean(numbers: list[int]) -> int:
    if not numbers:
        return 0
    mean = sum(numbers) / len(numbers)
    return sum(1 for x in numbers if x > mean)


def _count_below_mean(numbers: list[int]) -> int:
    if not numbers:
        return 0
    mean = sum(numbers) / len(numbers)
    return sum(1 for x in numbers if x < mean)


# ── Solvers: tuple aggregates (consecutive tuples of size T) ──────────────────

def _tuple_sums(numbers: list[int], size: int) -> list[int]:
    if size < 2:
        raise ValueError("tuple size must be ≥ 2")
    return [sum(numbers[i:i + size]) for i in range(len(numbers) - size + 1)]


def _tuples_sum_divisible(numbers: list[int], *, tuple_size: int, k: int) -> int:
    if k == 0:
        raise ValueError("k must be non-zero")
    return sum(1 for s in _tuple_sums(numbers, tuple_size) if s % k == 0)


def _tuples_sum_less_than_max(numbers: list[int], *, tuple_size: int) -> int:
    if not numbers:
        return 0
    mx = max(numbers)
    return sum(1 for s in _tuple_sums(numbers, tuple_size) if s < mx)


def _tuples_mean_less_than_max(numbers: list[int], *, tuple_size: int) -> int:
    if not numbers:
        return 0
    mx = max(numbers)
    return sum(1 for s in _tuple_sums(numbers, tuple_size) if s / tuple_size < mx)


# ── Registry ──────────────────────────────────────────────────────────────────

_TUPLE_SIZE = ParamSpec("tuple_size", "Размер кортежа (2/3/4)", "int", 2)

CONDITIONS: dict[str, Condition] = {
    # ── Element-count ────────────────────────────────────────────────────────
    "count_divisible_by_k": Condition(
        id="count_divisible_by_k",
        label="Сколько делится на K",
        description="Определите количество чисел, кратных {k}.",
        params=(ParamSpec("k", "Делитель K", "int", 7),),
        solve=_count_divisible_by_k,
    ),
    "count_not_divisible_by_k": Condition(
        id="count_not_divisible_by_k",
        label="Сколько НЕ делится на K",
        description="Определите количество чисел, НЕ кратных {k}.",
        params=(ParamSpec("k", "Делитель K", "int", 7),),
        solve=_count_not_divisible_by_k,
    ),
    "count_ending_with": Condition(
        id="count_ending_with",
        label="Сколько оканчивается на K",
        description="Определите количество чисел, оканчивающихся на {suffix}.",
        params=(ParamSpec("suffix", "Окончание (цифры)", "int", 7),),
        solve=_count_ending_with,
    ),
    "count_remainder": Condition(
        id="count_remainder",
        label="Сколько даёт остаток R при делении на N",
        description="Определите количество чисел, которые при делении на {n} дают остаток {r}.",
        params=(
            ParamSpec("n", "Делитель N", "int", 13),
            ParamSpec("r", "Остаток R",  "int", 7),
        ),
        solve=_count_remainder,
    ),
    "count_above_mean": Condition(
        id="count_above_mean",
        label="Сколько больше среднего арифметического",
        description=(
            "Определите количество чисел, превышающих среднее арифметическое "
            "всех чисел последовательности."
        ),
        params=(),
        solve=_count_above_mean,
    ),
    "count_below_mean": Condition(
        id="count_below_mean",
        label="Сколько меньше среднего арифметического",
        description=(
            "Определите количество чисел, меньших среднего арифметического "
            "всех чисел последовательности."
        ),
        params=(),
        solve=_count_below_mean,
    ),

    # ── Tuple aggregates ─────────────────────────────────────────────────────
    "tuples_sum_divisible": Condition(
        id="tuples_sum_divisible",
        label="Кортежи: сумма кратна K",
        description=(
            "Определите количество кортежей из {tuple_size} подряд идущих "
            "элементов, сумма которых кратна {k}."
        ),
        params=(_TUPLE_SIZE, ParamSpec("k", "Делитель K", "int", 7)),
        solve=_tuples_sum_divisible,
    ),
    "tuples_sum_less_than_max": Condition(
        id="tuples_sum_less_than_max",
        label="Кортежи: сумма < максимума файла",
        description=(
            "Определите количество кортежей из {tuple_size} подряд идущих "
            "элементов, сумма которых меньше максимального элемента всей "
            "последовательности."
        ),
        params=(_TUPLE_SIZE,),
        solve=_tuples_sum_less_than_max,
    ),
    "tuples_mean_less_than_max": Condition(
        id="tuples_mean_less_than_max",
        label="Кортежи: среднее < максимума файла",
        description=(
            "Определите количество кортежей из {tuple_size} подряд идущих "
            "элементов, у которых среднее арифметическое меньше максимального "
            "элемента всей последовательности."
        ),
        params=(_TUPLE_SIZE,),
        solve=_tuples_mean_less_than_max,
    ),

    # ── Legacy alias ─────────────────────────────────────────────────────────
    # Kept so the seeded shape still works; new UI should use tuples_sum_divisible.
    "pairs_sum_divisible": Condition(
        id="pairs_sum_divisible",
        label="Пары: сумма кратна K (legacy)",
        description=(
            "Определите количество пар элементов последовательности, "
            "сумма которых кратна {k}."
        ),
        params=(ParamSpec("k", "Делитель K", "int", 7),),
        solve=lambda numbers, *, k: _tuples_sum_divisible(numbers, tuple_size=2, k=k),
    ),
}


def get_condition(condition_id: str) -> Condition:
    if condition_id not in CONDITIONS:
        raise KeyError(f"Unknown EGE-17 condition: {condition_id!r}")
    return CONDITIONS[condition_id]
