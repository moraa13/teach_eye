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


def test_count_divisible_predicates():
    from server.ege_files.conditions import get_condition
    assert get_condition("count_divisible_by_k").solve([7, 14, 15, 21, 22], k=7) == 3
    assert get_condition("count_not_divisible_by_k").solve([7, 14, 15, 21, 22], k=7) == 2


def test_count_ending_with_digit():
    from server.ege_files.conditions import get_condition
    fn = get_condition("count_ending_with").solve
    assert fn([7, 17, 27, 100, -17], suffix=7) == 4
    assert fn([10, 100, 1000, 13], suffix=0) == 3


def test_count_remainder():
    from server.ege_files.conditions import get_condition
    # x % 13 == 7 → 7, 20, 33
    assert get_condition("count_remainder").solve([7, 20, 33, 14, 13], n=13, r=7) == 3


def test_count_above_below_mean():
    from server.ege_files.conditions import get_condition
    nums = [1, 2, 3, 4, 100]  # mean = 22
    assert get_condition("count_above_mean").solve(nums) == 1
    assert get_condition("count_below_mean").solve(nums) == 4


def test_tuples_sum_divisible_with_size():
    from server.ege_files.conditions import get_condition
    # [1,2,4,1] triples: (1,2,4)=7, (2,4,1)=7 → both divisible by 7 → 2
    assert get_condition("tuples_sum_divisible").solve([1, 2, 4, 1], tuple_size=3, k=7) == 2
    # size=4 in [1,2,4,1,6]: (1,2,4,1)=8, (2,4,1,6)=13 → divisible by 4: 1
    assert get_condition("tuples_sum_divisible").solve([1, 2, 4, 1, 6], tuple_size=4, k=4) == 1


def test_tuples_sum_less_than_max():
    from server.ege_files.conditions import get_condition
    # max=10. Pair sums in [1,2,3,10]: 3,5,13 → <10: 2.
    assert get_condition("tuples_sum_less_than_max").solve([1, 2, 3, 10], tuple_size=2) == 2


def test_generate_returns_text_and_answer():
    spec = TaskSpec(
        file=FileSpec(n=200, value_min=-100, value_max=100, seed=42),
        condition_id="pairs_sum_divisible",
        params={"k": 7},
    )
    text, answer = generate(spec)
    assert text.count("\n") == 200
    assert isinstance(answer, int) and answer >= 0
