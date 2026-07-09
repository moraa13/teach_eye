"""Tests for server.logic.truth_table — parser, full_table, find_permutation,
puzzle generator."""

from __future__ import annotations

import json
import random
from pathlib import Path

import pytest

from server.logic.truth_table import (
    extract_vars,
    find_permutation,
    full_table,
    generate_puzzle,
    parse,
)


KEGE_TASK2_DIR = Path(__file__).resolve().parent.parent / "data" / "raw" / "kompege" / "task_2"


# ── Parser & precedence ──────────────────────────────────────────────────────

def test_parse_strips_f_prefix():
    fn = parse("F=x")
    assert fn({"x": True}) is True
    assert fn({"x": False}) is False


def test_not_binds_tightest():
    fn = parse("¬x∧y")
    assert fn({"x": False, "y": True}) is True   # (¬x) ∧ y
    assert fn({"x": True, "y": True}) is False


def test_and_binds_tighter_than_or():
    fn = parse("x∨y∧z")
    # parsed as x ∨ (y ∧ z)
    assert fn({"x": False, "y": True, "z": False}) is False
    assert fn({"x": True, "y": False, "z": False}) is True


def test_implication_right_assoc():
    fn = parse("x→y→z")
    # x → (y → z); when x=T, y=T, z=F → F
    assert fn({"x": True, "y": True, "z": False}) is False
    assert fn({"x": False, "y": True, "z": False}) is True


def test_equivalence_lowest():
    fn = parse("x∨y≡z")
    # parsed as (x ∨ y) ≡ z
    assert fn({"x": True, "y": False, "z": True}) is True
    assert fn({"x": True, "y": False, "z": False}) is False


def test_parentheses_and_ascii():
    fn = parse("(x|y)&!z")  # (x ∨ y) ∧ ¬z
    assert fn({"x": True, "y": False, "z": False}) is True
    assert fn({"x": True, "y": False, "z": True}) is False


def test_extract_vars_subset():
    assert extract_vars("F=x∧y") == ["x", "y"]
    assert extract_vars("F=(w∨z)") == ["w", "z"]
    assert extract_vars("F=(x∨y)∧¬(y≡z)∧¬w") == ["w", "x", "y", "z"]


# ── full_table ───────────────────────────────────────────────────────────────

def test_full_table_kege_demo():
    vars_, rows = full_table("F=(x∨y)∧¬(y≡z)∧¬w")
    assert vars_ == ["w", "x", "y", "z"]
    assert len(rows) == 16
    # Spot-check: w=0,x=1,y=0,z=1 → (1∨0)∧¬(0≡1)∧¬0 = 1∧1∧1 = 1
    target = next(r for r in rows if (r["w"], r["x"], r["y"], r["z"]) == (0, 1, 0, 1))
    assert target["F"] == 1
    # w=0,x=0,y=0,z=0 → (0∨0)... = 0
    target = next(r for r in rows if (r["w"], r["x"], r["y"], r["z"]) == (0, 0, 0, 0))
    assert target["F"] == 0


# ── find_permutation against KEGE answer ─────────────────────────────────────

def _kege_visible_rows_from_demo() -> list[dict]:
    """The KEGE demo task 1.json table — three visible rows.

    Source HTML rows:
      row1: 1 _ 1 _ F=1
      row2: 0 1 _ 0 F=1
      row3: _ 1 1 0 F=1
    """
    return [
        {"cells": [1, None, 1, None], "F": 1},
        {"cells": [0, 1, None, 0], "F": 1},
        {"cells": [None, 1, 1, 0], "F": 1},
    ]


def test_kege_demo_answer_is_zyxw():
    vars_, full = full_table("F=(x∨y)∧¬(y≡z)∧¬w")
    answer = find_permutation(_kege_visible_rows_from_demo(), full, vars_)
    assert answer == "zyxw"


def test_find_permutation_ambiguous_returns_none():
    vars_, full = full_table("F=x∧y")
    # Single visible row with all cells hidden → many permutations work.
    visible = [{"cells": [None, None], "F": 0}]
    assert find_permutation(visible, full, vars_) is None


# ── generate_puzzle stability ────────────────────────────────────────────────

@pytest.mark.parametrize("seed", list(range(10)))
def test_generate_puzzle_is_unique(seed):
    rng = random.Random(seed)
    puzzle = generate_puzzle("F=(x∨y)∧¬(y≡z)∧¬w", rng=rng)
    assert puzzle["answer"]
    assert len(puzzle["rows"]) == 3
    vars_, full = full_table("F=(x∨y)∧¬(y≡z)∧¬w")
    recomputed = find_permutation(puzzle["rows"], full, vars_)
    assert recomputed == puzzle["answer"]


def test_generate_puzzle_three_vars():
    rng = random.Random(42)
    puzzle = generate_puzzle("F=x∨(y∧¬z)", rng=rng)
    assert puzzle["vars"] == ["x", "y", "z"]
    assert len(puzzle["answer"]) == 3


# ── Cross-check vs full KEGE corpus ──────────────────────────────────────────

def _kege_sample_files(limit: int = 12):
    if not KEGE_TASK2_DIR.exists():
        pytest.skip("KEGE corpus missing")
    files = sorted(KEGE_TASK2_DIR.glob("*.json"))[:limit]
    return files


def test_kege_corpus_demo_file_matches():
    """The canonical demo (1.json) must produce 'zyxw' from the visible rows."""
    f = KEGE_TASK2_DIR / "1.json"
    if not f.exists():
        pytest.skip("KEGE demo 1.json missing")
    data = json.loads(f.read_text(encoding="utf-8"))
    assert data["answer"] == "zyxw"
    vars_, full = full_table("F=(x∨y)∧¬(y≡z)∧¬w")
    assert find_permutation(_kege_visible_rows_from_demo(), full, vars_) == data["answer"]
