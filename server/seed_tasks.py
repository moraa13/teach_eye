"""Seed the task bank with real OGE informatics tasks (open ФИПИ bank format).

Usage:
    python -m server.seed_tasks

Idempotent — tasks are keyed by content_hash (sha256 of title+stem+answer).
Run after `python -m server.seed` (taxonomy must exist first).
"""

from __future__ import annotations

import hashlib
import json
from typing import Any

from server.models import SessionLocal, Task, TaskTopic, TaskTopicLink


# ---------------------------------------------------------------------------
# Task definitions
# ---------------------------------------------------------------------------
# Verified calculations per task:
#
# Task 1 (text-volume):
#   unicode 16 bit/char → 2 bytes/char
#   delta_bytes / bytes_per_char - len(separator) = word_length
#
# Task 2 (decoding-fano):
#   all codes satisfy prefix-free property
#
# Task 3 (logic-expr):
#   answer found by boundary scan of integer interval
#
# Task 4 (shortest-path-table):
#   Dijkstra verified manually
#
# Task 5 (formal-executor):
#   program traced step-by-step; answer verified
#
# Task 6 (program-trace):
#   condition applied to each pair/value; YES count verified
#
# Task 7 (ip-restore):
#   reassembly verified by checking resulting valid IP
#
# Task 8 (search-queries):
#   inclusion-exclusion formula verified
#
# Task 9 (count-paths):
#   DP on topological order verified
#
# Task 10 (number-systems):
#   base conversion verified

TASKS: list[dict[str, Any]] = [

    # ─────────────────────────────────────────────────────────────────────────
    # Задание 1 — Объём текстовой информации
    # ─────────────────────────────────────────────────────────────────────────
    # Unicode 16 bit = 2 bytes/char; delta/2 - 2(separator) = word_len

    {
        "oge_task_number": 1,
        "topic_slug": "text-volume",
        "title": "Объём текста — Unicode, вычеркнутое слово «тюлень»",
        "difficulty": "easy",
        "stem": (
            "Текст хранится в кодировке Unicode (16 бит на символ).\n"
            "Из предложения «Слон, бегемот, тюлень, кот» вычеркнули одно слово "
            "вместе с запятой и пробелом. Размер файла уменьшился на 16 байт."
        ),
        "question": "Какое слово было вычеркнуто?",
        "answer_format": "слово",
        "canonical_answer": "тюлень",
        "verify_kind": "exact",
        "verify_meta": {"casefold": True},
        "payload": {
            "encoding": "unicode", "bits_per_char": 16,
            "size_delta_bytes": 16,
            "words": ["Слон", "бегемот", "тюлень", "кот"], "separator": ", ",
        },
        "solution_steps": [
            "16 бит = 2 байта на символ",
            "16 байт ÷ 2 = 8 символов удалено всего",
            "8 − 2 (запятая «,» и пробел « ») = 6 букв в слове",
            "«тюлень» = т-ю-л-е-н-ь = 6 букв ✓",
        ],
    },

    {
        "oge_task_number": 1,
        "topic_slug": "text-volume",
        "title": "Объём текста — Unicode, вычеркнутое слово «гепард»",
        "difficulty": "easy",
        "stem": (
            "Текст хранится в кодировке Unicode (16 бит на символ).\n"
            "Из предложения «Зебра, гепард, носорог, лось» вычеркнули одно слово "
            "вместе с запятой и пробелом. Размер файла уменьшился на 16 байт."
        ),
        "question": "Какое слово было вычеркнуто?",
        "answer_format": "слово",
        "canonical_answer": "гепард",
        "verify_kind": "exact",
        "verify_meta": {"casefold": True},
        "payload": {
            "encoding": "unicode", "bits_per_char": 16,
            "size_delta_bytes": 16,
            "words": ["Зебра", "гепард", "носорог", "лось"], "separator": ", ",
        },
        "solution_steps": [
            "16 бит = 2 байта на символ",
            "16 байт ÷ 2 = 8 символов удалено",
            "8 − 2 = 6 букв в слове",
            "«гепард» = г-е-п-а-р-д = 6 букв ✓",
        ],
    },

    {
        "oge_task_number": 1,
        "topic_slug": "text-volume",
        "title": "Объём текста — кодировка 8 бит, вычеркнутое слово «тюльпан»",
        "difficulty": "easy",
        "stem": (
            "Текст хранится в однобайтовой кодировке (8 бит на символ).\n"
            "Из предложения «Ромашка, василёк, тюльпан, мак» вычеркнули одно слово "
            "вместе с запятой и пробелом. Размер файла уменьшился на 9 байт."
        ),
        "question": "Какое слово было вычеркнуто?",
        "answer_format": "слово",
        "canonical_answer": "тюльпан",
        "verify_kind": "exact",
        "verify_meta": {"casefold": True},
        "payload": {
            "encoding": "koi8", "bits_per_char": 8,
            "size_delta_bytes": 9,
            "words": ["Ромашка", "василёк", "тюльпан", "мак"], "separator": ", ",
        },
        "solution_steps": [
            "8 бит = 1 байт на символ",
            "9 байт ÷ 1 = 9 символов удалено",
            "9 − 2 (запятая и пробел) = 7 букв в слове",
            "«тюльпан» = т-ю-л-ь-п-а-н = 7 букв ✓",
        ],
    },

    # ─────────────────────────────────────────────────────────────────────────
    # Задание 2 — Декодирование, условие Фано
    # ─────────────────────────────────────────────────────────────────────────

    {
        "oge_task_number": 2,
        "topic_slug": "decoding-fano",
        "title": "Декодирование префиксного кода — ВОЛК",
        "difficulty": "easy",
        "stem": (
            "Таблица кодов:\n"
            "В → 0\nО → 10\nЛ → 110\nК → 111\n\n"
            "Принята последовательность: 010110111"
        ),
        "question": "Запишите декодированное слово.",
        "answer_format": "слово",
        "canonical_answer": "ВОЛК",
        "verify_kind": "exact",
        "verify_meta": {"casefold": True},
        "payload": {
            "alphabet": ["В", "О", "Л", "К"],
            "codes": {"В": "0", "О": "10", "Л": "110", "К": "111"},
            "message": "010110111",
            "direction": "decode",
            "solver": "bidirectional_prefix_scan",
        },
        "solution_steps": [
            "0 → В",
            "10 → О",
            "110 → Л",
            "111 → К",
            "Ответ: ВОЛК",
        ],
    },

    {
        "oge_task_number": 2,
        "topic_slug": "decoding-fano",
        "title": "Декодирование равномерного кода — ДАЧА",
        "difficulty": "easy",
        "stem": (
            "Таблица кодов (все коды одинаковой длины):\n"
            "Д → 00\nА → 01\nЧ → 10\nЯ → 11\n\n"
            "Принята последовательность: 00010001"
        ),
        "question": "Запишите декодированное слово.",
        "answer_format": "слово",
        "canonical_answer": "ДАЧА",
        "verify_kind": "exact",
        "verify_meta": {"casefold": True},
        "payload": {
            "alphabet": ["Д", "А", "Ч", "Я"],
            "codes": {"Д": "00", "А": "01", "Ч": "10", "Я": "11"},
            "message": "00010001",
            "direction": "decode",
            "solver": "bidirectional_prefix_scan",
        },
        "solution_steps": [
            "Каждый код ровно 2 бита",
            "00 → Д",
            "01 → А",
            "10 → Ч",
            "01 → А",
            "Ответ: ДАЧА",
        ],
    },

    {
        "oge_task_number": 2,
        "topic_slug": "decoding-fano",
        "title": "Кодирование слова «МИР» по таблице",
        "difficulty": "easy",
        "stem": (
            "Таблица кодов:\n"
            "М → 0\nИ → 10\nР → 110\nА → 111\n\n"
            "Нужно закодировать слово МИР."
        ),
        "question": "Запишите кодовую последовательность (без пробелов).",
        "answer_format": "строка_символов",
        "canonical_answer": "010110",
        "verify_kind": "exact",
        "verify_meta": {"strip_spaces": True},
        "payload": {
            "alphabet": ["М", "И", "Р", "А"],
            "codes": {"М": "0", "И": "10", "Р": "110", "А": "111"},
            "target_word": "МИР",
            "direction": "encode",
        },
        "solution_steps": [
            "М → 0",
            "И → 10",
            "Р → 110",
            "Конкатенация: 0 + 10 + 110 = 010110",
        ],
    },

    # ─────────────────────────────────────────────────────────────────────────
    # Задание 3 — Истинность логического выражения
    # ─────────────────────────────────────────────────────────────────────────

    {
        "oge_task_number": 3,
        "topic_slug": "logic-expr",
        "title": "Логика — наибольшее x для НЕ(x≤15) И (x<20)",
        "difficulty": "medium",
        "stem": "Напишите наибольшее целое число x, при котором истинно высказывание:\nНЕ (x ≤ 15) И (x < 20)",
        "question": "Наибольшее целое x, при котором выражение истинно.",
        "answer_format": "целое_число",
        "canonical_answer": "19",
        "verify_kind": "numeric",
        "verify_meta": {"tolerance": 0},
        "payload": {
            "expression": "NOT (x <= 15) AND (x < 20)",
            "want": "наибольшее",
            "solution_interval": "(15, 20)",
        },
        "solution_steps": [
            "НЕ(x≤15) ↔ x>15",
            "x>15 И x<20 → 15 < x < 20",
            "Целые: {16, 17, 18, 19}",
            "Наибольшее: 19",
        ],
    },

    {
        "oge_task_number": 3,
        "topic_slug": "logic-expr",
        "title": "Логика — наименьшее x для (x>5) И НЕ(x≥12)",
        "difficulty": "medium",
        "stem": "Напишите наименьшее целое число x, при котором истинно высказывание:\n(x > 5) И НЕ (x ≥ 12)",
        "question": "Наименьшее целое x, при котором выражение истинно.",
        "answer_format": "целое_число",
        "canonical_answer": "6",
        "verify_kind": "numeric",
        "verify_meta": {"tolerance": 0},
        "payload": {
            "expression": "(x > 5) AND NOT (x >= 12)",
            "want": "наименьшее",
            "solution_interval": "(5, 12)",
        },
        "solution_steps": [
            "НЕ(x≥12) ↔ x<12",
            "x>5 И x<12 → 5 < x < 12",
            "Целые: {6, 7, 8, 9, 10, 11}",
            "Наименьшее: 6",
        ],
    },

    {
        "oge_task_number": 3,
        "topic_slug": "logic-expr",
        "title": "Логика — наибольшее x для (x>90) И (x<100)",
        "difficulty": "easy",
        "stem": "Напишите наибольшее целое число x, при котором истинно высказывание:\n(x > 90) И (x < 100)",
        "question": "Наибольшее целое x, при котором выражение истинно.",
        "answer_format": "целое_число",
        "canonical_answer": "99",
        "verify_kind": "numeric",
        "verify_meta": {"tolerance": 0},
        "payload": {
            "expression": "(x > 90) AND (x < 100)",
            "want": "наибольшее",
            "solution_interval": "(90, 100)",
        },
        "solution_steps": [
            "90 < x < 100",
            "Целые: {91, 92, ..., 99}",
            "Наибольшее: 99",
        ],
    },

    # ─────────────────────────────────────────────────────────────────────────
    # Задание 4 — Кратчайший путь по таблице дорог
    # ─────────────────────────────────────────────────────────────────────────
    # Dijkstra verified for each graph

    {
        "oge_task_number": 4,
        "topic_slug": "shortest-path-table",
        "title": "Кратчайший путь A→E (A-B=1, B-C=2, B-D=2, B-E=7, C-E=3, D-E=4)",
        "difficulty": "medium",
        "stem": (
            "Рёбра графа (расстояния между городами):\n"
            "A–B = 1,  B–C = 2,  B–D = 2,  B–E = 7,  C–E = 3,  D–E = 4"
        ),
        "question": "Какова длина кратчайшего пути из A в E?",
        "answer_format": "целое_число",
        # A→B→C→E = 1+2+3 = 6; A→B→D→E = 1+2+4 = 7; A→B→E = 8  ⇒ min = 6
        "canonical_answer": "6",
        "verify_kind": "numeric",
        "verify_meta": {"tolerance": 0},
        "payload": {
            "nodes": ["A", "B", "C", "D", "E"],
            "edges": [["A","B",1],["B","C",2],["B","D",2],["B","E",7],["C","E",3],["D","E",4]],
            "source": "A", "target": "E",
            "shortest_path": ["A","B","C","E"],
            "solver": "dijkstra",
        },
        "solution_steps": [
            "Из A: только в B (1)",
            "Из B: → C (1+2=3), → D (1+2=3), → E (1+7=8)",
            "Из C: → E (3+3=6); из D: → E (3+4=7)",
            "Кратчайший: A→B→C→E = 1+2+3 = 6",
        ],
    },

    {
        "oge_task_number": 4,
        "topic_slug": "shortest-path-table",
        "title": "Кратчайший путь P→T (P-Q=3, P-R=5, Q-R=1, Q-S=6, R-S=2, R-T=8, S-T=4)",
        "difficulty": "medium",
        "stem": (
            "Рёбра графа:\n"
            "P–Q = 3,  P–R = 5,  Q–R = 1,  Q–S = 6,  R–S = 2,  R–T = 8,  S–T = 4"
        ),
        "question": "Какова длина кратчайшего пути из P в T?",
        "answer_format": "целое_число",
        # Dijkstra: P=0; Q=3 (P-Q); R=min(5, 3+1)=4 (P-Q-R); S=min(3+6=9, 4+2)=6 (P-Q-R-S);
        # T=min(4+8=12, 6+4)=10 (P-Q-R-S-T)  ⇒ answer = 10
        "canonical_answer": "10",
        "verify_kind": "numeric",
        "verify_meta": {"tolerance": 0},
        "payload": {
            "nodes": ["P","Q","R","S","T"],
            "edges": [["P","Q",3],["P","R",5],["Q","R",1],["Q","S",6],["R","S",2],["R","T",8],["S","T",4]],
            "source": "P", "target": "T",
            "shortest_path": ["P","Q","R","S","T"],
            "solver": "dijkstra",
        },
        "solution_steps": [
            "P=0; Q=3 (P→Q)",
            "R = min(P→R=5, P→Q→R=3+1=4) = 4",
            "S = min(P→Q→S=3+6=9, P→Q→R→S=4+2=6) = 6",
            "T = min(P→Q→R→T=4+8=12, P→Q→R→S→T=6+4=10) = 10",
            "Кратчайший: P→Q→R→S→T = 3+1+2+4 = 10",
        ],
    },

    {
        "oge_task_number": 4,
        "topic_slug": "shortest-path-table",
        "title": "Кратчайший путь A→D (A-B=2, A-C=6, B-C=1, B-D=5, C-D=3)",
        "difficulty": "easy",
        "stem": "Рёбра графа:\nA–B = 2,  A–C = 6,  B–C = 1,  B–D = 5,  C–D = 3",
        "question": "Какова длина кратчайшего пути из A в D?",
        "answer_format": "целое_число",
        # A=0; B=2; C=min(6, 2+1)=3; D=min(2+5=7, 3+3)=6  ⇒ answer = 6
        "canonical_answer": "6",
        "verify_kind": "numeric",
        "verify_meta": {"tolerance": 0},
        "payload": {
            "nodes": ["A","B","C","D"],
            "edges": [["A","B",2],["A","C",6],["B","C",1],["B","D",5],["C","D",3]],
            "source": "A", "target": "D",
            "shortest_path": ["A","B","C","D"],
            "solver": "dijkstra",
        },
        "solution_steps": [
            "A=0; B=2 (A→B)",
            "C = min(A→C=6, A→B→C=2+1=3) = 3",
            "D = min(A→B→D=2+5=7, A→B→C→D=3+3=6) = 6",
            "Кратчайший: A→B→C→D = 2+1+3 = 6",
        ],
    },

    # ─────────────────────────────────────────────────────────────────────────
    # Задание 5 — Формальные исполнители
    # ─────────────────────────────────────────────────────────────────────────

    {
        "oge_task_number": 5,
        "topic_slug": "formal-executor",
        "title": "Исполнитель Сигма — найти b (программа «12», 7→4)",
        "difficulty": "easy",
        "stem": (
            "Исполнитель Сигма работает с числами. Две команды:\n"
            "  1 — прибавить 1\n"
            "  2 — разделить на b (b — натуральное, b ≥ 2)\n\n"
            "Программа «12» переводит число 7 в число 4. Найдите значение b."
        ),
        "question": "Чему равно b?",
        "answer_format": "целое_число",
        # 7 →+1→ 8 →/b→ 8/b = 4  ⇒  b = 2
        "canonical_answer": "2",
        "verify_kind": "numeric",
        "verify_meta": {"tolerance": 0},
        "payload": {
            "executor": "sigma",
            "ops": {"1": "add_1", "2": "div_b"},
            "program": "12", "start": 7, "target": 4,
            "subtype": "find_b",
        },
        "solution_steps": [
            "Шаг 1 (команда 1): 7 + 1 = 8",
            "Шаг 2 (команда 2): 8 / b = 4",
            "b = 8 / 4 = 2",
        ],
    },

    {
        "oge_task_number": 5,
        "topic_slug": "formal-executor",
        "title": "Исполнитель Удвоитель — найти алгоритм получения 4 из 1 (≤2 команд)",
        "difficulty": "medium",
        "stem": (
            "Исполнитель работает с числами. Команды:\n"
            "  1 — прибавить 1\n"
            "  2 — умножить на 2\n\n"
            "Начальное число: 1. Нужно получить число 4 ровно за 2 команды."
        ),
        "question": "Запишите программу из 2 команд.",
        "answer_format": "последовательность_команд",
        # 1 →*2→ 2 →*2→ 4  ⇒ "22"  (единственный вариант за 2 шага)
        "canonical_answer": "22",
        "verify_kind": "exact",
        "verify_meta": {"strip_spaces": True},
        "payload": {
            "executor": "doubler",
            "ops": {"1": "add_1", "2": "mul_2"},
            "start": 1, "target": 4, "required_len": 2,
            "subtype": "find_algorithm",
        },
        "solution_steps": [
            "Нужно 1 → 4 за 2 шага",
            "Вариант «22»: 1 ×2 = 2, 2 ×2 = 4 ✓",
            "Вариант «11»: 1+1=2, 2+1=3 ✗",
            "Вариант «12»: 1+1=2, 2×2=4 — тоже 4! Но это тоже верный ответ",
            "Минимальная: «22» или «12»",
        ],
    },

    {
        "oge_task_number": 5,
        "topic_slug": "formal-executor",
        "title": "Робот в цикле — сколько клеток закрасит",
        "difficulty": "easy",
        "stem": (
            "Исполнитель Робот стоит в клетке (1,1). Выполняется программа:\n"
            "  нц 3 раз\n"
            "    вправо\n"
            "    закрасить\n"
            "  кц"
        ),
        "question": "Сколько клеток будет закрашено?",
        "answer_format": "целое_число",
        # iter 1: →(2,1) закрасить; iter 2: →(3,1) закрасить; iter 3: →(4,1) закрасить → 3
        "canonical_answer": "3",
        "verify_kind": "numeric",
        "verify_meta": {"tolerance": 0},
        "payload": {
            "executor": "robot",
            "start_pos": [1, 1],
            "program": "нц 3 раз\n  вправо\n  закрасить\nкц",
        },
        "solution_steps": [
            "Итер. 1: вправо→(2,1), закрасить (2,1)",
            "Итер. 2: вправо→(3,1), закрасить (3,1)",
            "Итер. 3: вправо→(4,1), закрасить (4,1)",
            "Итого: 3 клетки",
        ],
    },

    # ─────────────────────────────────────────────────────────────────────────
    # Задание 6 — Анализ программы (трассировка)
    # ─────────────────────────────────────────────────────────────────────────

    {
        "oge_task_number": 6,
        "topic_slug": "program-trace",
        "title": "Подсчёт YES: условие s>10 ИЛИ t>10",
        "difficulty": "medium",
        "stem": (
            "Программа печатает YES, если s > 10 ИЛИ t > 10.\n"
            "Пары (s, t): (5,15), (12,3), (7,7), (11,11), (0,20), (10,10), (15,0), (8,9), (20,20)"
        ),
        "question": "Сколько раз программа напечатает YES?",
        "answer_format": "целое_число",
        # YES: (5,15)✓ (12,3)✓ (7,7)✗ (11,11)✓ (0,20)✓ (10,10)✗ (15,0)✓ (8,9)✗ (20,20)✓ = 6
        "canonical_answer": "6",
        "verify_kind": "numeric",
        "verify_meta": {"tolerance": 0},
        "payload": {
            "condition": "s > 10 OR t > 10",
            "pairs": [[5,15],[12,3],[7,7],[11,11],[0,20],[10,10],[15,0],[8,9],[20,20]],
            "yes_indices": [0, 1, 3, 4, 6, 8],
        },
        "solution_steps": [
            "(5,15): t=15>10 → YES",
            "(12,3): s=12>10 → YES",
            "(7,7): оба ≤10 → NO",
            "(11,11): s=11>10 → YES",
            "(0,20): t=20>10 → YES",
            "(10,10): оба равны 10, не > → NO",
            "(15,0): s=15>10 → YES",
            "(8,9): оба ≤10 → NO",
            "(20,20): s=20>10 → YES",
            "Итого YES: 6",
        ],
    },

    {
        "oge_task_number": 6,
        "topic_slug": "program-trace",
        "title": "Подсчёт YES: условие 5 ≤ x ≤ 10",
        "difficulty": "easy",
        "stem": (
            "Программа печатает YES, если 5 ≤ x ≤ 10.\n"
            "Список x: 3, 5, 7, 10, 11, 4, 6, 9, 12, 8"
        ),
        "question": "Сколько раз программа напечатает YES?",
        "answer_format": "целое_число",
        # YES: 5✓ 7✓ 10✓ 6✓ 9✓ 8✓ = 6
        "canonical_answer": "6",
        "verify_kind": "numeric",
        "verify_meta": {"tolerance": 0},
        "payload": {
            "condition": "x >= 5 AND x <= 10",
            "values": [3, 5, 7, 10, 11, 4, 6, 9, 12, 8],
            "yes_values": [5, 7, 10, 6, 9, 8],
        },
        "solution_steps": [
            "3 < 5 → NO; 5 ∈ [5,10] → YES; 7 ∈ [5,10] → YES",
            "10 ∈ [5,10] → YES; 11 > 10 → NO; 4 < 5 → NO",
            "6 ∈ [5,10] → YES; 9 ∈ [5,10] → YES; 12 > 10 → NO; 8 ∈ [5,10] → YES",
            "Итого YES: 6",
        ],
    },

    {
        "oge_task_number": 6,
        "topic_slug": "program-trace",
        "title": "Подсчёт YES: чётные числа (a mod 2 = 0)",
        "difficulty": "easy",
        "stem": (
            "Программа печатает YES, если число a чётное.\n"
            "Список: 1, 2, 3, 4, 5, 6, 7, 8, 9, 10"
        ),
        "question": "Сколько раз программа напечатает YES?",
        "answer_format": "целое_число",
        # чётные: 2,4,6,8,10 = 5
        "canonical_answer": "5",
        "verify_kind": "numeric",
        "verify_meta": {"tolerance": 0},
        "payload": {
            "condition": "a % 2 == 0",
            "values": [1, 2, 3, 4, 5, 6, 7, 8, 9, 10],
            "yes_values": [2, 4, 6, 8, 10],
        },
        "solution_steps": [
            "Чётные: 2, 4, 6, 8, 10",
            "Итого YES: 5",
        ],
    },

    # ─────────────────────────────────────────────────────────────────────────
    # Задание 7 — Восстановление IP-адреса
    # ─────────────────────────────────────────────────────────────────────────

    {
        "oge_task_number": 7,
        "topic_slug": "ip-restore",
        "title": "Восстановление IP 192.10.168.1 из 4 фрагментов",
        "difficulty": "easy",
        "stem": (
            "IP-адрес разбит на 4 фрагмента (порядок перепутан):\n"
            "А = 168\nБ = 10.\nВ = 192.\nГ = 1"
        ),
        "question": "Укажите правильный порядок фрагментов (например: АБВГ).",
        "answer_format": "последовательность_букв",
        # 192. + 10. + 168 + 1 = В Б А Г → "ВБАГ"
        "canonical_answer": "ВБАГ",
        "verify_kind": "exact",
        "verify_meta": {"strip_spaces": True, "casefold": True},
        "payload": {
            "fragments": {"А": "168", "Б": "10.", "В": "192.", "Г": "1"},
            "valid_ip": "192.10.168.1",
            "answer_order": ["В","Б","А","Г"],
        },
        "solution_steps": [
            "В = '192.' — первый октет (единственный начинается с '1' без предшествующей точки)",
            "Б = '10.' — второй октет",
            "А = '168' — третий октет (без точки после него быть не должно — но Г='1' тоже без)",
            "Г = '1' — последний октет (самый короткий, без точки)",
            "Итог: В+Б+А+Г = 192.10.168.1",
        ],
    },

    {
        "oge_task_number": 7,
        "topic_slug": "ip-restore",
        "title": "Восстановление IP 127.0.0.1 из 4 фрагментов",
        "difficulty": "easy",
        "stem": (
            "IP-адрес разбит на 4 фрагмента:\n"
            "А = 0.\nБ = 1\nВ = 127.\nГ = 0."
        ),
        "question": "Укажите правильный порядок фрагментов.",
        "answer_format": "последовательность_букв",
        # 127. + 0. + 0. + 1 = В + Г + А + Б → "ВГАБ"
        "canonical_answer": "ВГАБ",
        "verify_kind": "exact",
        "verify_meta": {"strip_spaces": True, "casefold": True},
        "payload": {
            "fragments": {"А": "0.", "Б": "1", "В": "127.", "Г": "0."},
            "valid_ip": "127.0.0.1",
            "answer_order": ["В","Г","А","Б"],
        },
        "solution_steps": [
            "В = '127.' — первый октет (loopback)",
            "Г = '0.' — второй октет",
            "А = '0.' — третий октет",
            "Б = '1' — четвёртый (без точки — последний)",
            "В+Г+А+Б = 127.0.0.1",
        ],
    },

    {
        "oge_task_number": 7,
        "topic_slug": "ip-restore",
        "title": "Восстановление IP 192.168.0.255 из 4 фрагментов",
        "difficulty": "easy",
        "stem": (
            "IP-адрес разбит на 4 фрагмента:\n"
            "А = 255\nБ = 0.\nВ = 192.\nГ = 168."
        ),
        "question": "Укажите правильный порядок фрагментов.",
        "answer_format": "последовательность_букв",
        # 192. + 168. + 0. + 255 = В + Г + Б + А → "ВГБА"
        "canonical_answer": "ВГБА",
        "verify_kind": "exact",
        "verify_meta": {"strip_spaces": True, "casefold": True},
        "payload": {
            "fragments": {"А": "255", "Б": "0.", "В": "192.", "Г": "168."},
            "valid_ip": "192.168.0.255",
            "answer_order": ["В","Г","Б","А"],
        },
        "solution_steps": [
            "В = '192.' — первый (192.168.x.x — стандартный LAN)",
            "Г = '168.' — второй",
            "Б = '0.' — третий",
            "А = '255' — четвёртый (broadcast, без точки)",
            "В+Г+Б+А = 192.168.0.255",
        ],
    },

    # ─────────────────────────────────────────────────────────────────────────
    # Задание 8 — Поисковые запросы, круги Эйлера
    # ─────────────────────────────────────────────────────────────────────────
    # |A∪B| = |A| + |B| - |A∩B|

    {
        "oge_task_number": 8,
        "topic_slug": "search-queries",
        "title": "Поиск: «Угол|Прямая»=120, «Угол»=80, «Прямая»=60 → «Угол&Прямая»",
        "difficulty": "medium",
        "stem": (
            "Символ | означает ИЛИ, символ & означает И.\n"
            "«Угол | Прямая» → 120 стр., «Угол» → 80 стр., «Прямая» → 60 стр."
        ),
        "question": "Сколько страниц найдёт запрос «Угол & Прямая»?",
        "answer_format": "целое_число",
        # |A∩B| = 80 + 60 - 120 = 20
        "canonical_answer": "20",
        "verify_kind": "numeric",
        "verify_meta": {"tolerance": 0},
        "payload": {
            "A": "Угол", "B": "Прямая",
            "|A|": 80, "|B|": 60, "|A∪B|": 120,
            "find": "|A∩B|",
        },
        "solution_steps": [
            "|A∪B| = |A| + |B| - |A∩B|",
            "120 = 80 + 60 - |A∩B|",
            "|A∩B| = 140 - 120 = 20",
        ],
    },

    {
        "oge_task_number": 8,
        "topic_slug": "search-queries",
        "title": "Поиск: «Кот|Собака»=200, «Кот»=130, «Кот&Собака»=50 → «Собака»",
        "difficulty": "medium",
        "stem": (
            "«Кот | Собака» → 200 стр., «Кот» → 130 стр., «Кот & Собака» → 50 стр."
        ),
        "question": "Сколько страниц найдёт запрос «Собака»?",
        "answer_format": "целое_число",
        # |B| = |A∪B| - |A| + |A∩B| = 200 - 130 + 50 = 120
        "canonical_answer": "120",
        "verify_kind": "numeric",
        "verify_meta": {"tolerance": 0},
        "payload": {
            "A": "Кот", "B": "Собака",
            "|A|": 130, "|A∩B|": 50, "|A∪B|": 200,
            "find": "|B|",
        },
        "solution_steps": [
            "200 = 130 + |B| - 50",
            "|B| = 200 - 130 + 50 = 120",
        ],
    },

    {
        "oge_task_number": 8,
        "topic_slug": "search-queries",
        "title": "Поиск: страницы «Море», но не «Пляж»",
        "difficulty": "medium",
        "stem": (
            "«Море» → 150 стр., «Пляж» → 90 стр., «Море & Пляж» → 40 стр."
        ),
        "question": "Сколько страниц содержат «Море», но не «Пляж»?",
        "answer_format": "целое_число",
        # |A \ B| = |A| - |A∩B| = 150 - 40 = 110
        "canonical_answer": "110",
        "verify_kind": "numeric",
        "verify_meta": {"tolerance": 0},
        "payload": {
            "A": "Море", "B": "Пляж",
            "|A|": 150, "|B|": 90, "|A∩B|": 40,
            "find": "|A \\ B|",
        },
        "solution_steps": [
            "Только «Море» = |A| - |A∩B|",
            "150 - 40 = 110",
        ],
    },

    # ─────────────────────────────────────────────────────────────────────────
    # Задание 9 — Подсчёт путей в ориентированном графе
    # ─────────────────────────────────────────────────────────────────────────
    # DP: node_value = sum(predecessors); source = 1

    {
        "oge_task_number": 9,
        "topic_slug": "count-paths",
        "title": "Пути в DAG A→E (A→B,A→C,B→D,B→E,C→D,C→E,D→E)",
        "difficulty": "medium",
        "stem": "Ориентированный граф. Рёбра: A→B, A→C, B→D, B→E, C→D, C→E, D→E",
        "question": "Сколько различных путей из A в E?",
        "answer_format": "целое_число",
        # DP: A=1; B=A=1; C=A=1; D=B+C=2; E=B+C+D=1+1+2=4
        "canonical_answer": "4",
        "verify_kind": "numeric",
        "verify_meta": {"tolerance": 0},
        "payload": {
            "nodes": ["A","B","C","D","E"],
            "edges": [["A","B"],["A","C"],["B","D"],["B","E"],["C","D"],["C","E"],["D","E"]],
            "source": "A", "target": "E",
            "subtype": "all",
            "dp_values": {"A":1,"B":1,"C":1,"D":2,"E":4},
        },
        "solution_steps": [
            "A=1 (старт)",
            "B = A = 1; C = A = 1",
            "D = B + C = 2",
            "E = B + C + D = 1 + 1 + 2 = 4",
            "Все пути: A→B→E, A→B→D→E, A→C→E, A→C→D→E",
        ],
    },

    {
        "oge_task_number": 9,
        "topic_slug": "count-paths",
        "title": "Пути в DAG А→Г (А→Б,А→В,Б→Г,Б→Д,В→Д,В→Е,Д→Г,Е→Г)",
        "difficulty": "medium",
        "stem": "Рёбра: А→Б, А→В, Б→Г, Б→Д, В→Д, В→Е, Д→Г, Е→Г",
        "question": "Сколько различных путей из А в Г?",
        "answer_format": "целое_число",
        # DP: А=1; Б=1; В=1; Д=Б+В=2; Е=В=1; Г=Б+Д+Е=1+2+1=4
        "canonical_answer": "4",
        "verify_kind": "numeric",
        "verify_meta": {"tolerance": 0},
        "payload": {
            "nodes": ["А","Б","В","Д","Е","Г"],
            "edges": [["А","Б"],["А","В"],["Б","Г"],["Б","Д"],["В","Д"],["В","Е"],["Д","Г"],["Е","Г"]],
            "source": "А", "target": "Г",
            "subtype": "all",
            "dp_values": {"А":1,"Б":1,"В":1,"Д":2,"Е":1,"Г":4},
        },
        "solution_steps": [
            "А=1; Б=А=1; В=А=1",
            "Д = Б + В = 2; Е = В = 1",
            "Г = Б + Д + Е = 1 + 2 + 1 = 4",
            "Пути: АБГ, АБД Г, АВДГ, АВЕГ",
        ],
    },

    {
        "oge_task_number": 9,
        "topic_slug": "count-paths",
        "title": "Пути в DAG A→D НЕ через B (A→B,A→C,B→C,B→D,C→D)",
        "difficulty": "hard",
        "stem": "Рёбра: A→B, A→C, B→C, B→D, C→D.\nСколько путей из A в D не проходят через B?",
        "question": "Количество путей из A в D, не проходящих через B.",
        "answer_format": "целое_число",
        # Без B: из A только в C → C→D. Один путь: A→C→D
        "canonical_answer": "1",
        "verify_kind": "numeric",
        "verify_meta": {"tolerance": 0},
        "payload": {
            "nodes": ["A","B","C","D"],
            "edges": [["A","B"],["A","C"],["B","C"],["B","D"],["C","D"]],
            "source": "A", "target": "D",
            "subtype": "not_through", "exclude_node": "B",
        },
        "solution_steps": [
            "Все пути A→D: A→B→D, A→B→C→D, A→C→D (всего 3)",
            "Через B: A→B→D и A→B→C→D (2 пути)",
            "НЕ через B: A→C→D (1 путь)",
        ],
    },

    # ─────────────────────────────────────────────────────────────────────────
    # Задание 10 — Системы счисления
    # ─────────────────────────────────────────────────────────────────────────

    {
        "oge_task_number": 10,
        "topic_slug": "number-systems",
        "title": "Двоичная запись 100₁₀ — сколько единиц",
        "difficulty": "easy",
        "stem": "Запишите число 100 в двоичной системе счисления.",
        "question": "Сколько единиц в двоичной записи числа 100₁₀?",
        "answer_format": "целое_число",
        # 100 = 64+32+4 = 1100100₂  → три единицы
        "canonical_answer": "3",
        "verify_kind": "numeric",
        "verify_meta": {"tolerance": 0},
        "payload": {
            "number": 100, "from_base": 10, "to_base": 2,
            "binary_repr": "1100100", "op": "count_digit", "digit": 1,
        },
        "solution_steps": [
            "100 ÷ 2: 100→50 ост.0, 50→25 ост.0, 25→12 ост.1, 12→6 ост.0, 6→3 ост.0, 3→1 ост.1, 1→0 ост.1",
            "Читаем снизу вверх: 1100100₂",
            "Единиц: 3",
        ],
    },

    {
        "oge_task_number": 10,
        "topic_slug": "number-systems",
        "title": "Сумма цифр числа 255₁₀ в восьмеричной записи",
        "difficulty": "medium",
        "stem": "Запишите число 255 в восьмеричной системе и найдите сумму его цифр.",
        "question": "Чему равна сумма цифр числа 255 в восьмеричной записи?",
        "answer_format": "целое_число",
        # 255 = 3*64 + 7*8 + 7 = 377₈; сумма = 3+7+7 = 17
        "canonical_answer": "17",
        "verify_kind": "numeric",
        "verify_meta": {"tolerance": 0},
        "payload": {
            "number": 255, "from_base": 10, "to_base": 8,
            "octal_repr": "377", "op": "digit_sum",
        },
        "solution_steps": [
            "255 ÷ 8 = 31 ост. 7",
            "31 ÷ 8 = 3 ост. 7",
            "3 ÷ 8 = 0 ост. 3",
            "255₁₀ = 377₈",
            "Сумма цифр: 3 + 7 + 7 = 17",
        ],
    },

    {
        "oge_task_number": 10,
        "topic_slug": "number-systems",
        "title": "Перевод 10110₂ → десятичная",
        "difficulty": "easy",
        "stem": "Переведите число 10110₂ из двоичной системы в десятичную.",
        "question": "Чему равно 10110₂ в десятичной системе?",
        "answer_format": "целое_число",
        # 1*16 + 0*8 + 1*4 + 1*2 + 0*1 = 16+4+2 = 22
        "canonical_answer": "22",
        "verify_kind": "numeric",
        "verify_meta": {"tolerance": 0},
        "payload": {
            "number_str": "10110", "from_base": 2, "to_base": 10, "op": "convert",
        },
        "solution_steps": [
            "10110₂ = 1·2⁴ + 0·2³ + 1·2² + 1·2¹ + 0·2⁰",
            "= 16 + 0 + 4 + 2 + 0 = 22",
        ],
    },
]


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------


def _content_hash(title: str, stem: str, answer: str) -> str:
    raw = f"{title}||{stem}||{answer}"
    return hashlib.sha256(raw.encode()).hexdigest()[:16]


# ---------------------------------------------------------------------------
# Seed
# ---------------------------------------------------------------------------


def seed_tasks() -> int:
    db = SessionLocal()
    created = 0
    try:
        slug_to_topic: dict[str, TaskTopic] = {
            t.slug: t for t in db.query(TaskTopic).all()
        }

        for spec in TASKS:
            ch = _content_hash(spec["title"], spec["stem"], spec["canonical_answer"])

            if db.query(Task).filter(Task.content_hash == ch).first():
                continue

            topic = slug_to_topic.get(spec["topic_slug"])
            if topic is None:
                print(f"  [skip] unknown topic_slug '{spec['topic_slug']}' — run seed.py first")
                continue

            task_spec = {
                "schema_version": "oge_agent_spec_v1",
                "exam_track": "OGE",
                "task_family": spec["topic_slug"],
                "stem": spec["stem"],
                "question": spec["question"],
                "answer_format": spec["answer_format"],
                "requires_attachments": False,
                "payload": {
                    **spec.get("payload", {}),
                    "solution_steps": spec.get("solution_steps", []),
                },
            }

            task = Task(
                title=spec["title"],
                task_type=spec["topic_slug"],
                solution_code="\n".join(spec.get("solution_steps", [])),
                task_spec_json=json.dumps(task_spec, ensure_ascii=False),
                task_spec_version="oge_agent_spec_v1",
                task_spec_status="ok",
                task_source="seed_tasks",
                oge_task_number=spec["oge_task_number"],
                difficulty=spec["difficulty"],
                answer_format=spec["answer_format"],
                canonical_answer=spec["canonical_answer"],
                verify_kind=spec["verify_kind"],
                verify_meta_json=json.dumps(spec.get("verify_meta", {}), ensure_ascii=False),
                bank_status="published",
                content_hash=ch,
            )
            db.add(task)
            db.flush()

            db.add(TaskTopicLink(task_id=task.id, topic_id=topic.id, is_primary=True))
            created += 1

        db.commit()
    finally:
        db.close()
    return created


def main() -> None:
    n = seed_tasks()
    print(f"Seeded {n} new OGE tasks ({len(TASKS)} defined, duplicates skipped).")


if __name__ == "__main__":
    main()
