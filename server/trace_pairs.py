"""
Таблица пар (s, t) для задания №6 ОГЭ — Анализ программы.

Каждый набор содержит:
- label: название для UI
- pairs: список кортежей (s, t)
- conditions: список условий с предикатами и ответами

Используется template_engine.py для генерации вариантов.
"""

from __future__ import annotations

from typing import Any


# ---------------------------------------------------------------------------
# Базовые наборы пар
# ---------------------------------------------------------------------------

PAIR_SETS: list[dict[str, Any]] = [
    {
        "id": "small_positive",
        "label": "Малые положительные (1-10)",
        "pairs": [
            (1, 5), (2, 8), (3, 3), (4, 7), (5, 2),
            (6, 9), (7, 4), (8, 6), (9, 1), (10, 10),
        ],
        "range": (1, 10),
    },
    {
        "id": "medium_mixed",
        "label": "Средние смешанные (0-20)",
        "pairs": [
            (0, 15), (3, 7), (5, 5), (8, 12), (10, 0),
            (12, 8), (15, 3), (7, 18), (20, 20), (1, 19),
            (11, 11), (6, 14), (9, 9), (4, 16), (17, 2),
        ],
        "range": (0, 20),
    },
    {
        "id": "negative_range",
        "label": "С отрицательными (-10..10)",
        "pairs": [
            (-5, 3), (0, 0), (7, -2), (-8, 8), (10, 10),
            (-10, -10), (5, -5), (-3, 7), (9, -1), (-7, 4),
            (2, 2), (-9, 9), (6, -6), (-4, -4), (8, 8),
        ],
        "range": (-10, 10),
    },
    {
        "id": "large_range",
        "label": "Большие числа (0-100)",
        "pairs": [
            (10, 90), (25, 75), (50, 50), (75, 25), (90, 10),
            (0, 100), (100, 0), (33, 67), (67, 33), (45, 55),
            (15, 85), (85, 15), (40, 60), (60, 40), (50, 50),
        ],
        "range": (0, 100),
    },
    {
        "id": "classic_oge",
        "label": "Классический ОГЭ (5-20)",
        "pairs": [
            (5, 15), (12, 3), (7, 7), (11, 11), (0, 20),
            (10, 10), (15, 0), (8, 9), (20, 20), (6, 14),
        ],
        "range": (0, 20),
    },
    {
        "id": "edge_cases",
        "label": "Граничные случаи",
        "pairs": [
            (0, 0), (1, 1), (10, 10), (5, 5), (15, 15),
            (0, 10), (10, 0), (5, 15), (15, 5), (7, 13),
        ],
        "range": (0, 15),
    },
]


# ---------------------------------------------------------------------------
# Условия (предикаты) для проверки пар
# ---------------------------------------------------------------------------

CONDITIONS: list[dict[str, Any]] = [
    {
        "id": "s_greater",
        "label": "s > A",
        "terms": [{"var": "s", "op": ">", "value": 10}],
        "joins": [],
        "predicate": lambda s, t: s > 10,
        "difficulty": "easy",
    },
    {
        "id": "t_greater",
        "label": "t > A",
        "terms": [{"var": "t", "op": ">", "value": 10}],
        "joins": [],
        "predicate": lambda s, t: t > 10,
        "difficulty": "easy",
    },
    {
        "id": "s_or_t_greater",
        "label": "s > A ИЛИ t > A",
        "terms": [{"var": "s", "op": ">", "value": 10}, {"var": "t", "op": ">", "value": 10}],
        "joins": ["ИЛИ"],
        "predicate": lambda s, t: s > 10 or t > 10,
        "difficulty": "medium",
    },
    {
        "id": "s_and_t_greater",
        "label": "s > A И t > A",
        "terms": [{"var": "s", "op": ">", "value": 10}, {"var": "t", "op": ">", "value": 10}],
        "joins": ["И"],
        "predicate": lambda s, t: s > 10 and t > 10,
        "difficulty": "medium",
    },
    {
        "id": "sum_greater",
        "label": "s + t > A",
        "terms": [{"var": "s+t", "op": ">", "value": 20}],
        "joins": [],
        "predicate": lambda s, t: s + t > 20,
        "difficulty": "hard",
    },
    {
        "id": "s_greater_t",
        "label": "s > t",
        "terms": [{"var": "s", "op": ">", "value": "t"}],
        "joins": [],
        "predicate": lambda s, t: s > t,
        "difficulty": "medium",
    },
    {
        "id": "s_equals_t",
        "label": "s = t",
        "terms": [{"var": "s", "op": "==", "value": "t"}],
        "joins": [],
        "predicate": lambda s, t: s == t,
        "difficulty": "easy",
    },
    {
        "id": "even_s",
        "label": "s чётное",
        "terms": [{"var": "s", "op": "%", "value": 2, "eq": 0}],
        "joins": [],
        "predicate": lambda s, t: s % 2 == 0,
        "difficulty": "easy",
    },
    {
        "id": "both_even",
        "label": "s и t оба чётные",
        "terms": [{"var": "s", "op": "%", "value": 2, "eq": 0}, {"var": "t", "op": "%", "value": 2, "eq": 0}],
        "joins": ["И"],
        "predicate": lambda s, t: s % 2 == 0 and t % 2 == 0,
        "difficulty": "medium",
    },
    {
        "id": "range_check",
        "label": "A ≤ s ≤ B",
        "terms": [{"var": "s", "op": ">=", "value": 5}, {"var": "s", "op": "<=", "value": 15}],
        "joins": ["И"],
        "predicate": lambda s, t: 5 <= s <= 15,
        "difficulty": "medium",
    },
]


# ---------------------------------------------------------------------------
# Генераторы пар
# ---------------------------------------------------------------------------

def generate_pairs(
    count: int = 9,
    value_range: tuple[int, int] = (0, 20),
    seed: int | None = None,
    ensure_yes_count: int | None = None,
    condition_predicate: callable | None = None,
) -> list[tuple[int, int]]:
    """
    Генерирует пары (s, t) для задания 6.

    Args:
        count: количество пар
        value_range: диапазон значений (min, max)
        seed: seed для воспроизводимости (None = случайный)
        ensure_yes_count: если указано, гарантирует ровно N пар, удовлетворяющих условию
        condition_predicate: предикат для проверки (s, t) -> bool

    Returns:
        Список кортежей (s, t)
    """
    import random

    if seed is not None:
        random.seed(seed)

    min_val, max_val = value_range
    pairs = []

    if ensure_yes_count is not None and condition_predicate is not None:
        yes_pairs = []
        no_pairs = []

        attempts = 0
        while len(yes_pairs) < ensure_yes_count and attempts < 1000:
            s = random.randint(min_val, max_val)
            t = random.randint(min_val, max_val)
            if condition_predicate(s, t) and (s, t) not in yes_pairs:
                yes_pairs.append((s, t))
            attempts += 1

        attempts = 0
        needed_no = count - ensure_yes_count
        while len(no_pairs) < needed_no and attempts < 1000:
            s = random.randint(min_val, max_val)
            t = random.randint(min_val, max_val)
            if not condition_predicate(s, t) and (s, t) not in no_pairs:
                no_pairs.append((s, t))
            attempts += 1

        pairs = yes_pairs + no_pairs
    else:
        attempts = 0
        while len(pairs) < count and attempts < 1000:
            s = random.randint(min_val, max_val)
            t = random.randint(min_val, max_val)
            if (s, t) not in pairs:
                pairs.append((s, t))
            attempts += 1

    random.shuffle(pairs)
    return pairs


def generate_pairs_for_condition(
    condition_id: str,
    pair_set_id: str | None = None,
    count: int = 9,
    target_yes: int | None = None,
    seed: int | None = None,
) -> dict[str, Any]:
    """
    Генерирует пары для конкретного условия.

    Returns:
        Словарь с pairs, answer, condition info
    """
    condition = next((c for c in CONDITIONS if c["id"] == condition_id), None)
    if not condition:
        raise ValueError(f"Unknown condition: {condition_id}")

    if pair_set_id:
        pair_set = next((p for p in PAIR_SETS if p["id"] == pair_set_id), None)
        if pair_set:
            value_range = pair_set["range"]
        else:
            value_range = (0, 20)
    else:
        value_range = (0, 20)

    predicate = condition.get("predicate")

    pairs = generate_pairs(
        count=count,
        value_range=value_range,
        seed=seed,
        ensure_yes_count=target_yes,
        condition_predicate=predicate,
    )

    if predicate:
        answer = sum(1 for s, t in pairs if predicate(s, t))
    else:
        answer = 0

    return {
        "pairs": pairs,
        "pairs_str": "; ".join(f"{s},{t}" for s, t in pairs),
        "answer": str(answer),
        "condition": condition,
        "count": len(pairs),
    }


def get_all_combinations() -> list[dict[str, Any]]:
    """
    Возвращает все комбинации наборов пар и условий с ответами.
    Удобно для UI — показывает таблицу всех вариантов.
    """
    results = []

    for pair_set in PAIR_SETS:
        pairs = pair_set["pairs"]
        for condition in CONDITIONS:
            predicate = condition.get("predicate")
            if predicate:
                answer = sum(1 for s, t in pairs if predicate(s, t))
                results.append({
                    "pair_set_id": pair_set["id"],
                    "pair_set_label": pair_set["label"],
                    "condition_id": condition["id"],
                    "condition_label": condition["label"],
                    "difficulty": condition["difficulty"],
                    "pairs": pairs,
                    "pairs_str": "; ".join(f"{s},{t}" for s, t in pairs),
                    "answer": str(answer),
                    "count": len(pairs),
                })

    return results


def pairs_to_trace_json(
    pairs: list[tuple[int, int]],
    condition_id: str,
    mode: str = "count",
) -> dict[str, Any]:
    """
    Конвертирует пары и условие в формат trace_json для шаблона.
    """
    condition = next((c for c in CONDITIONS if c["id"] == condition_id), None)
    if not condition:
        raise ValueError(f"Unknown condition: {condition_id}")

    return {
        "mode": mode,
        "terms": condition["terms"],
        "joins": condition["joins"],
        "pairs": "; ".join(f"{s},{t}" for s, t in pairs),
    }


# ---------------------------------------------------------------------------
# Утилиты для UI
# ---------------------------------------------------------------------------

def format_pairs_table(pairs: list[tuple[int, int]], per_row: int = 5) -> str:
    """Форматирует пары в виде таблицы для отображения."""
    lines = []
    for i in range(0, len(pairs), per_row):
        row = pairs[i:i + per_row]
        line = "  ".join(f"({s:3}, {t:3})" for s, t in row)
        lines.append(line)
    return "\n".join(lines)


def get_pair_sets_summary() -> list[dict[str, Any]]:
    """Краткая информация о наборах пар для UI."""
    return [
        {
            "id": ps["id"],
            "label": ps["label"],
            "count": len(ps["pairs"]),
            "range": ps["range"],
            "sample": ps["pairs"][:3],
        }
        for ps in PAIR_SETS
    ]


def get_conditions_summary() -> list[dict[str, Any]]:
    """Краткая информация об условиях для UI."""
    return [
        {
            "id": c["id"],
            "label": c["label"],
            "difficulty": c["difficulty"],
        }
        for c in CONDITIONS
    ]
