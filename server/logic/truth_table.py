"""Truth-table puzzle engine for EGE task №2.

Parses Boolean expressions over variables w, x, y, z (or any subset), evaluates
the full truth table, and generates "permutation puzzles": teacher gives an
expression, the engine picks a handful of rows with some cells hidden so that
exactly one mapping of column→variable is consistent with the visible data.

Operator precedence (highest binding first):
  ¬ > ∧ > ∨ > → > ≡
ASCII aliases: ! ~ for ¬, & for ∧, | v for ∨, -> for →, <-> == for ≡.
The optional leading "F=" / "F =" is stripped.
"""

from __future__ import annotations

import itertools
import random
from typing import Callable, Iterable

CANONICAL_VARS = ("w", "x", "y", "z")


# ── Tokenizer ────────────────────────────────────────────────────────────────

_TOKEN_ALIASES = {
    "&": "∧", "*": "∧",
    "|": "∨",
    "!": "¬", "~": "¬",
}


def _tokenize(expr: str) -> list[str]:
    s = expr.strip()
    # Strip leading "F =" / "F=" assignment.
    if s.lower().startswith("f"):
        rest = s[1:].lstrip()
        if rest.startswith("="):
            s = rest[1:].lstrip()

    tokens: list[str] = []
    i = 0
    while i < len(s):
        c = s[i]
        if c.isspace():
            i += 1
            continue
        # Multi-char operators
        if s[i:i + 3] == "<->":
            tokens.append("≡"); i += 3; continue
        if s[i:i + 2] == "==":
            tokens.append("≡"); i += 2; continue
        if s[i:i + 2] == "->":
            tokens.append("→"); i += 2; continue
        if c in "()":
            tokens.append(c); i += 1; continue
        if c in "∧∨¬≡→":
            tokens.append(c); i += 1; continue
        if c in _TOKEN_ALIASES:
            tokens.append(_TOKEN_ALIASES[c]); i += 1; continue
        # Lowercase letter — variable (single char). 'v' alone treated as ∨
        # only if surrounded by spaces (rare in KEGE). We keep 'v' as a var by default.
        if c.isalpha():
            tokens.append(c.lower()); i += 1; continue
        raise ValueError(f"Unexpected character {c!r} in expression at position {i}")
    return tokens


# ── Parser → evaluator closure ───────────────────────────────────────────────

def parse(expr: str) -> Callable[[dict[str, bool]], bool]:
    """Compile a Boolean expression to a function (env: var→bool) → bool."""
    tokens = _tokenize(expr)
    if not tokens:
        raise ValueError("Empty expression")
    pos = [0]

    def peek() -> str | None:
        return tokens[pos[0]] if pos[0] < len(tokens) else None

    def eat(tok: str | None = None) -> str:
        t = peek()
        if t is None:
            raise ValueError("Unexpected end of expression")
        if tok is not None and t != tok:
            raise ValueError(f"Expected {tok!r}, got {t!r}")
        pos[0] += 1
        return t

    # Equiv (lowest, left-assoc)
    def equiv() -> Callable:
        left = impl()
        while peek() == "≡":
            eat("≡")
            right = impl()
            l, r = left, right
            left = lambda env, l=l, r=r: l(env) == r(env)
        return left

    # Implication (right-assoc)
    def impl() -> Callable:
        left = or_()
        if peek() == "→":
            eat("→")
            right = impl()
            return lambda env, l=left, r=right: (not l(env)) or r(env)
        return left

    def or_() -> Callable:
        left = and_()
        while peek() == "∨":
            eat("∨")
            right = and_()
            l, r = left, right
            left = lambda env, l=l, r=r: l(env) or r(env)
        return left

    def and_() -> Callable:
        left = not_()
        while peek() == "∧":
            eat("∧")
            right = not_()
            l, r = left, right
            left = lambda env, l=l, r=r: l(env) and r(env)
        return left

    def not_() -> Callable:
        if peek() == "¬":
            eat("¬")
            inner = not_()
            return lambda env, i=inner: not i(env)
        return atom()

    def atom() -> Callable:
        t = peek()
        if t == "(":
            eat("(")
            e = equiv()
            eat(")")
            return e
        if t is None:
            raise ValueError("Unexpected end of expression in atom")
        if len(t) == 1 and t.isalpha():
            eat()
            return lambda env, name=t: bool(env[name])
        raise ValueError(f"Unexpected token {t!r}")

    fn = equiv()
    if pos[0] != len(tokens):
        raise ValueError(f"Trailing tokens: {tokens[pos[0]:]}")
    return fn


# ── Variable extraction ──────────────────────────────────────────────────────

def extract_vars(expr: str) -> list[str]:
    """Return variables from {w,x,y,z} that appear in expr, in canonical order."""
    try:
        tokens = _tokenize(expr)
    except ValueError:
        return []
    seen = {t for t in tokens if len(t) == 1 and t.isalpha()}
    return [v for v in CANONICAL_VARS if v in seen]


# ── Full truth table ─────────────────────────────────────────────────────────

def full_table(expr: str) -> tuple[list[str], list[dict]]:
    """Return (vars, rows). Each row: {var: 0|1, ..., "F": 0|1}."""
    vars_ = extract_vars(expr)
    if not vars_:
        return [], []
    fn = parse(expr)
    rows: list[dict] = []
    for bits in itertools.product((0, 1), repeat=len(vars_)):
        env = {v: bool(b) for v, b in zip(vars_, bits)}
        row = {v: int(env[v]) for v in vars_}
        row["F"] = int(bool(fn(env)))
        rows.append(row)
    return vars_, rows


# ── Permutation finder ───────────────────────────────────────────────────────

def _row_key(row: dict, vars_: list[str]) -> tuple:
    return tuple(row[v] for v in vars_)


def find_permutation(
    visible_rows: list[dict],
    full_rows: list[dict],
    vars_: list[str],
) -> str | None:
    """Return the unique permutation string (e.g. 'zyxw') of vars assigning columns
    to variable names that makes every visible_row consistent with full_rows.

    visible_rows entries: {"cells": [c0,c1,…,cn-1] (each 0/1/None), "F": 0|1}.
    Additionally requires that all visible rows can be mapped to *distinct* rows
    of the full table (the classical "three different rows" constraint).
    Returns None if 0 or >=2 permutations work.
    """
    if not vars_ or not visible_rows:
        return None
    n = len(vars_)
    if any(len(vr["cells"]) != n for vr in visible_rows):
        return None
    found: list[tuple[str, ...]] = []
    for perm in itertools.permutations(vars_):
        candidates: list[list[tuple]] = []
        ok = True
        for vr in visible_rows:
            wanted = {perm[i]: c for i, c in enumerate(vr["cells"]) if c is not None}
            f_target = int(vr["F"])
            cands = [
                _row_key(fr, vars_)
                for fr in full_rows
                if fr["F"] == f_target
                and all(fr[var] == val for var, val in wanted.items())
            ]
            if not cands:
                ok = False
                break
            candidates.append(cands)
        if not ok:
            continue
        # System of distinct representatives — small sets, brute force is fine.
        if not _has_distinct_assignment(candidates):
            continue
        found.append(perm)
        if len(found) > 1:
            return None
    if len(found) != 1:
        return None
    return "".join(found[0])


def _has_distinct_assignment(candidates: list[list[tuple]]) -> bool:
    """Backtrack: can we pick one element from each list so all picks are distinct?"""
    def go(i: int, used: set) -> bool:
        if i == len(candidates):
            return True
        for c in candidates[i]:
            if c in used:
                continue
            used.add(c)
            if go(i + 1, used):
                return True
            used.remove(c)
        return False
    return go(0, set())


# ── Puzzle generator ─────────────────────────────────────────────────────────

def _make_visible(full_row: dict, vars_: list[str], hide: Iterable[int]) -> dict:
    hide_set = set(hide)
    cells = [None if i in hide_set else int(full_row[v]) for i, v in enumerate(vars_)]
    return {"cells": cells, "F": int(full_row["F"])}


def generate_puzzle(
    expr: str,
    *,
    n_rows: int = 3,
    rng: random.Random | None = None,
    max_attempts: int = 400,
) -> dict:
    """Generate a puzzle: pick n_rows from the full table + hide some cells so that
    exactly one permutation of vars over columns is consistent. Returns
    `{rows: [...], answer: 'zyxw', vars: ['w','x','y','z']}`. Raises if no puzzle
    can be found in `max_attempts` (extremely unlikely for non-trivial expressions)."""
    rng = rng or random.Random()
    vars_, full = full_table(expr)
    n = len(vars_)
    if n < 2 or not full:
        raise ValueError("Expression needs at least 2 variables")

    f1 = [r for r in full if r["F"] == 1]
    f0 = [r for r in full if r["F"] == 0]

    for _ in range(max_attempts):
        # Bias: matching real KEGE style, prefer rows where F shares a value.
        if f1 and f0:
            pool = rng.choice([f1, f0, full])
        else:
            pool = full
        if len(pool) < n_rows:
            pool = full
        if len(pool) < n_rows:
            continue
        chosen = rng.sample(pool, n_rows)

        # Pick hide mask: between 30% and 55% of cells hidden.
        total_cells = n_rows * n
        hide_count = rng.randint(max(1, total_cells * 3 // 10), max(2, total_cells * 11 // 20))
        all_positions = [(r, c) for r in range(n_rows) for c in range(n)]
        rng.shuffle(all_positions)
        hidden = all_positions[:hide_count]
        hide_per_row: dict[int, list[int]] = {r: [] for r in range(n_rows)}
        for r, c in hidden:
            hide_per_row[r].append(c)
        # Avoid rows where ALL cells hidden — they give no info.
        if any(len(hide_per_row[r]) >= n for r in range(n_rows)):
            continue

        visible_rows = [
            _make_visible(chosen[r], vars_, hide_per_row[r]) for r in range(n_rows)
        ]
        answer = find_permutation(visible_rows, full, vars_)
        if answer is not None:
            return {"rows": visible_rows, "answer": answer, "vars": list(vars_)}

    raise RuntimeError(f"Could not generate unambiguous puzzle for {expr!r} in {max_attempts} attempts")


# ── HTML rendering (for stem) ────────────────────────────────────────────────

def render_puzzle_html(puzzle: dict) -> str:
    """Render the puzzle as a simple HTML table without column labels."""
    rows = puzzle.get("rows") or []
    if not rows:
        return ""
    n = len(rows[0]["cells"])
    header = "<tr>" + ("<td>&nbsp;</td>" * n) + "<td><strong>F</strong></td></tr>"
    body = []
    for r in rows:
        cells_html = "".join(
            f"<td>{'' if c is None else int(c)}</td>" for c in r["cells"]
        )
        body.append(f"<tr>{cells_html}<td>{int(r['F'])}</td></tr>")
    return (
        '<table border="1" style="border-collapse:collapse;text-align:center;">'
        f"<tbody>{header}{''.join(body)}</tbody></table>"
    )
