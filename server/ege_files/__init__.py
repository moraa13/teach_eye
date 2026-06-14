"""Reusable numeric-file generator for EGE tasks 17, 25, 26, 27.

Two orthogonal concerns:
  * FileSpec — how to produce a deterministic list of numbers (size, range, seed).
  * Condition — given that list and params, compute the canonical answer.

A TaskSpec bundles them. `generate(spec)` returns (file_text, answer).
"""

from .generator import FileSpec, TaskSpec, generate, render_file
from .conditions import CONDITIONS, get_condition, Condition

__all__ = [
    "FileSpec", "TaskSpec", "generate", "render_file",
    "CONDITIONS", "get_condition", "Condition",
]
