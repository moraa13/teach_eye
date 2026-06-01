# [VIBE-CONTEXT]
# Role: Unit tests for shared/task_verify.py — the deterministic answer grader for the task bank.
# State: Session 19 — Phase 0. Runs under pytest OR as a plain script (no pytest config in repo).
# Why: Grading feeds the live quiz engine; a regression here mis-scores students, so the predicate
#      is pinned by fast, dependency-free tests.

from shared.task_verify import check_answer


def test_exact_basic_and_casefold():
    assert check_answer("Москва", "москва", "exact")
    assert check_answer("  ПрИвЕт ", "привет", "exact")
    assert not check_answer("мск", "москва", "exact")


def test_exact_strip_spaces_meta():
    assert check_answer("1 0 1", "101", "exact", {"strip_spaces": True})
    assert not check_answer("1 0 1", "101", "exact")  # default keeps a collapsed space


def test_set_unordered_letters():
    # "последовательность_букв" where order does not matter: БВА == АБВ
    assert check_answer("БВА", "АБВ", "set")
    assert check_answer("абв", "АБВ", "set")
    assert not check_answer("АБ", "АБВ", "set")        # missing token
    assert not check_answer("ААБВ", "АБВ", "set")       # multiset: extra duplicate


def test_set_custom_separator():
    assert check_answer("3, 1, 2", "1,2,3", "set", {"separator": ","})
    assert not check_answer("3, 1", "1,2,3", "set", {"separator": ","})


def test_numeric_tolerance_and_comma():
    assert check_answer("3,14", "3.14", "numeric")
    assert check_answer("10", "10.0", "numeric")
    assert check_answer("9.99", "10", "numeric", {"tolerance": 0.02})
    assert not check_answer("9.5", "10", "numeric", {"tolerance": 0.02})
    assert not check_answer("abc", "10", "numeric")


def test_regex_fullmatch():
    assert check_answer("A12", None, "regex", {"pattern": r"[A-Z]\d+"})
    assert not check_answer("A12x", None, "regex", {"pattern": r"[A-Z]\d+"})
    assert not check_answer("anything", None, "regex", {})  # no pattern → False


def test_none_and_unknown_fail_closed():
    assert not check_answer("whatever", "whatever", "none")
    assert not check_answer("x", "x", "totally_unknown_kind")


def _run_all() -> int:
    failures = 0
    for name, fn in sorted(globals().items()):
        if name.startswith("test_") and callable(fn):
            try:
                fn()
                print(f"PASS {name}")
            except AssertionError as exc:
                failures += 1
                print(f"FAIL {name}: {exc}")
    print(f"\n{'ALL PASSED' if not failures else f'{failures} FAILED'}")
    return failures


if __name__ == "__main__":
    import sys

    sys.exit(1 if _run_all() else 0)
