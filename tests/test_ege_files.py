"""Tests for server.ege_files — generator determinism + condition solvers."""

from server.ege_files import FileSpec, TaskSpec, generate, render_file


def test_file_is_deterministic_for_same_seed():
    spec = FileSpec(n=100, value_min=-1000, value_max=1000, seed=42)
    assert spec.numbers() == FileSpec(n=100, value_min=-1000, value_max=1000, seed=42).numbers()


def test_different_seed_produces_different_file():
    a = FileSpec(n=50, value_min=0, value_max=99, seed=1).numbers()
    b = FileSpec(n=50, value_min=0, value_max=99, seed=2).numbers()
    assert a != b


def test_render_file_one_per_line():
    text = render_file([1, -2, 3])
    assert text == "1\n-2\n3\n"


def test_pairs_sum_divisible_handpicked():
    # Consecutive pairs of [1,6,7,8,13,1]: sums 7,13,15,21,14 → divisible by 7: 7,21,14 → 3.
    from server.ege_files.conditions import get_condition
    cond = get_condition("pairs_sum_divisible")
    assert cond.solve([1, 6, 7, 8, 13, 1], k=7) == 3
    assert cond.solve([1, 2, 3], k=7) == 0


def test_generate_returns_text_and_answer():
    spec = TaskSpec(
        file=FileSpec(n=200, value_min=-100, value_max=100, seed=42),
        condition_id="pairs_sum_divisible",
        params={"k": 7},
    )
    text, answer = generate(spec)
    assert text.count("\n") == 200
    assert isinstance(answer, int) and answer >= 0
