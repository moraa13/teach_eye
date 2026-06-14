"""File spec + top-level generate() entry point.

FileSpec is intentionally minimal: same seed + same bounds → identical file,
across processes and OSes (we use random.Random, not numpy).
"""

from __future__ import annotations

from dataclasses import dataclass, field
import random
from typing import Any

from .conditions import get_condition


@dataclass(frozen=True)
class FileSpec:
    n: int                  # how many numbers in the file
    value_min: int
    value_max: int
    seed: int = 42

    def numbers(self) -> list[int]:
        rng = random.Random(self.seed)
        return [rng.randint(self.value_min, self.value_max) for _ in range(self.n)]


@dataclass(frozen=True)
class TaskSpec:
    file: FileSpec
    condition_id: str
    params: dict[str, Any] = field(default_factory=dict)


def render_file(numbers: list[int]) -> str:
    """One number per line, trailing newline. Matches kompege/EGE convention."""
    return "\n".join(str(x) for x in numbers) + "\n"


def generate(spec: TaskSpec) -> tuple[str, Any]:
    """Build the file text and compute the canonical answer."""
    numbers = spec.file.numbers()
    cond = get_condition(spec.condition_id)
    answer = cond.solve(numbers, **spec.params)
    return render_file(numbers), answer
