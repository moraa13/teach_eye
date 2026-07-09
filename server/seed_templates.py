"""Seed the task_templates table with one parametric template per OGE task type (1–10).

Usage:
    python -m server.seed_templates

Idempotent — templates are keyed by (oge_task_number, task_family).
Run after `python -m server.seed` (taxonomy must exist first).
"""

from __future__ import annotations

import json

from server.models import SessionLocal, TaskTemplate, TaskTopic, ExamTrack
from server.template_engine import (
    WORD_BANKS, IP_PRESETS, FANO_PRESETS, LOGIC_PRESETS,
    GRAPH_PRESETS, EXECUTOR_PRESETS, TRACE_PRESETS, SEARCH_PRESETS, PATH_PRESETS,
)

TEMPLATES = [

    # ── Задание №1 — Объём текстовой информации ─────────────────────────────

    {
        "oge_task_number": 1,
        "task_family": "text-volume",
        "topic_slug": "text-volume",
        "title": "Объём текстовой информации",
        "difficulty": "easy",
        "stem_template": (
            "В кодировке {encoding} каждый символ кодируется {bits_per_char} битами. "
            "В текстовом документе записан список: «{word_list}». "
            "Из текста вычеркнули одно слово вместе с запятой и пробелом, идущими после него. "
            "При этом информационный объём текста уменьшился на {delta_bytes} байт."
        ),
        "question": "Какое слово было вычеркнуто?",
        "answer_format": "слово",
        "answer_verify": {"verify_kind": "exact", "verify_meta": {"casefold": True}},
        "slots": [
            {
                "id": "category",
                "label": "Категория (для 🎲)",
                "type": "enum",
                "options": list(WORD_BANKS.keys()),
                "default": "животные",
                "word_bank": WORD_BANKS,
            },
            {
                "id": "encoding",
                "label": "Кодировка",
                "type": "enum",
                "options": ["Windows-1251", "KOI8-R", "Unicode"],
                "default": "Unicode",
            },
            {
                "id": "word_list",
                "label": "Список слов",
                "type": "list",
                # NB: все слова должны быть РАЗНОЙ длины, иначе ответ неоднозначен.
                "default": "лось, зебра, тюлень, носорог",
            },
            {
                "id": "erased_word",
                "label": "Вычеркнутое слово",
                "type": "pick_from_slot",
                "source_slot": "word_list",
                "default": "зебра",
            },
            {"id": "bits_per_char", "label": "Бит/символ", "type": "computed"},
            {"id": "delta_bytes",   "label": "Байт удалено", "type": "computed"},
        ],
    },

    # ── Задание №2 — Декодирование, условие Фано ────────────────────────────

    {
        "oge_task_number": 2,
        "task_family": "decoding-fano",
        "topic_slug": "decoding-fano",
        "title": "Декодирование по условию Фано",
        "difficulty": "easy",
        "stem_template": (
            "Для кодирования букв используется код{fano_note}.\n"
            "Таблица кодов: {codes_display}.\n"
            "Получена кодовая последовательность: {encoded_message}."
        ),
        "question": "Декодируй сообщение (запиши буквы без пробелов).",
        "answer_format": "строка_символов",
        "answer_verify": {"verify_kind": "exact", "verify_meta": {"casefold": True}},
        "slots": [
            {
                "id": "codes",
                "label": "Таблица кодов",
                "type": "codes",
                "default": "А:0, Б:10, В:110, Г:111",
            },
            {
                "id": "fano",
                "label": "Условие Фано",
                "type": "enum",
                "options": ["да", "нет"],
                "default": "да",
            },
            {
                "id": "word",
                "label": "Слово",
                "type": "text",
                "default": "АБВГ",
            },
            {
                "id": "direction",
                "label": "Режим",
                "type": "enum",
                "options": ["decode", "encode"],
                "default": "decode",
            },
            {"id": "codes_display",    "label": "Таблица кодов",  "type": "computed"},
            {"id": "encoded_message",  "label": "Сообщение",       "type": "computed"},
        ],
    },

    # ── Задание №3 — Истинность логических выражений ─────────────────────────

    {
        "oge_task_number": 3,
        "task_family": "logic-expr",
        "topic_slug": "logic-expr",
        "title": "Истинность логического выражения",
        "difficulty": "medium",
        "stem_template": (
            "Найди {want} целое значение переменной x, при котором "
            "логическое выражение {expression} является истинным."
        ),
        "question": "Запиши только число.",
        "answer_format": "целое_число",
        "answer_verify": {"verify_kind": "numeric", "verify_meta": {"tolerance": 0}},
        "slots": [
            {
                "id": "expr_json",
                "label": "Условие",
                "type": "logic_builder",
                "default": json.dumps(
                    {
                        "want": "min",
                        "terms": [
                            {"var": "x", "op": ">=", "value": 50},
                            {"var": "x", "op": "<", "value": 75},
                        ],
                        "joins": ["И"],
                    },
                    ensure_ascii=False,
                ),
            },
            {"id": "expression", "label": "Выражение", "type": "computed"},
            {"id": "want",       "label": "Искать",    "type": "computed"},
        ],
    },

    # ── Задание №4 — Кратчайший путь по таблице дорог ────────────────────────

    {
        "oge_task_number": 4,
        "task_family": "shortest-path-table",
        "topic_slug": "shortest-path-table",
        "title": "Кратчайший путь по таблице дорог",
        "difficulty": "medium",
        "stem_template": "По таблице дорог определи длину кратчайшего пути из {source} в {target}.",
        "question": "Запиши только число.",
        "answer_format": "целое_число",
        "answer_verify": {"verify_kind": "numeric", "verify_meta": {"tolerance": 0}},
        "slots": [
            {
                "id": "graph_json",
                "label": "Таблица дорог",
                "type": "table_builder",
                "default": json.dumps(
                    {"nodes": ["A", "B", "C", "D"],
                     "edges": [["A", "B", 2], ["A", "C", 6], ["B", "C", 1], ["B", "D", 5], ["C", "D", 3]],
                     "source": "A", "target": "D"},
                    ensure_ascii=False,
                ),
            },
            {"id": "source", "label": "Из", "type": "computed"},
            {"id": "target", "label": "В", "type": "computed"},
        ],
    },

    # ── Задание №5 — Формальные исполнители ──────────────────────────────────

    {
        "oge_task_number": 5,
        "task_family": "formal-executor",
        "topic_slug": "formal-executor",
        "title": "Формальные исполнители",
        "difficulty": "easy",
        "stem_template": (
            "Исполнитель преобразует число двумя командами (1 — {op1}, 2 — {op2}). "
            "Получи число {target} из начального числа {start}."
        ),
        "question": "Применяй команды, чтобы получить нужное число.",
        "answer_format": "целое_число",
        "answer_verify": {"verify_kind": "numeric", "verify_meta": {"tolerance": 0}},
        "slots": [
            {
                "id": "exec_json",
                "label": "Исполнитель",
                "type": "executor_builder",
                "default": json.dumps({"start": 1, "op1": "+1", "op2": "*2", "program": "212"}, ensure_ascii=False),
            },
            {"id": "start",  "label": "Старт",     "type": "computed"},
            {"id": "op1",    "label": "Команда 1", "type": "computed"},
            {"id": "op2",    "label": "Команда 2", "type": "computed"},
            {"id": "target", "label": "Цель",      "type": "computed"},
        ],
    },

    # ── Задание №6 — Анализ программы (трассировка) ──────────────────────────

    {
        "oge_task_number": 6,
        "task_family": "program-trace",
        "topic_slug": "program-trace",
        "title": "Анализ программы — подсчёт значений",
        "difficulty": "medium",
        "stem_template": "{task_text}",
        "question": "Запиши только число.",
        "answer_format": "целое_число",
        "answer_verify": {"verify_kind": "numeric", "verify_meta": {"tolerance": 0}},
        "slots": [
            {
                "id": "trace_json",
                "label": "Программа",
                "type": "trace_builder",
                "default": json.dumps(
                    {"mode": "count",
                     "terms": [{"var": "s", "op": ">", "value": 10}, {"var": "t", "op": ">", "value": 10}],
                     "joins": ["ИЛИ"],
                     "pairs": "5,15; 12,3; 7,7; 11,11; 0,20; 10,10; 15,0; 8,9; 20,20"},
                    ensure_ascii=False,
                ),
            },
            {"id": "task_text",     "label": "Текст",  "type": "computed"},
            {"id": "python_cond",   "label": "Python", "type": "computed"},
            {"id": "pairs_display", "label": "Пары",   "type": "computed"},
        ],
    },

    {
        "oge_task_number": 6,
        "task_family": "program-trace",
        "topic_slug": "program-trace",
        "title": "Анализ программы — автогенерация пар",
        "difficulty": "medium",
        "stem_template": "{task_text}",
        "question": "Запиши только число.",
        "answer_verify": {"verify_kind": "numeric", "verify_meta": {"tolerance": 0}},
        "slots": [
            {
                "id": "trace_json",
                "label": "Программа (автогенерация)",
                "type": "trace_builder",
                "default": json.dumps(
                    {"mode": "generate",
                     "condition_id": "s_or_t_greater",
                     "pair_set_id": "classic_oge",
                     "count": 9},
                    ensure_ascii=False,
                ),
            },
            {"id": "task_text",     "label": "Текст",  "type": "computed"},
            {"id": "python_cond",   "label": "Python", "type": "computed"},
            {"id": "pairs_display", "label": "Пары",   "type": "computed"},
        ],
    },

    # ── Задание №7 — Восстановление IP-адреса ────────────────────────────────

    {
        "oge_task_number": 7,
        "task_family": "ip-restore",
        "topic_slug": "ip-restore",
        "title": "Восстановление IP-адреса из фрагментов",
        "difficulty": "easy",
        "stem_template": (
            "Адрес файла в Интернете разбит на фрагменты, записанные в произвольном порядке:\n"
            "{fragments_display}\n"
            "Восстанови правильный адрес."
        ),
        "question": "Запиши буквы фрагментов в правильном порядке.",
        "answer_format": "последовательность_букв",
        "answer_verify": {"verify_kind": "exact", "verify_meta": {"casefold": True, "strip_spaces": True}},
        "slots": [
            {
                "id": "fragments",
                "label": "Адрес → фрагменты",
                "type": "url_builder",
                "default": "http, ://, txt, .net, /, gov, .org",
            },
            {"id": "fragments_display", "label": "Фрагменты", "type": "computed"},
        ],
    },

    # ── Задание №8 — Поисковые запросы (круги Эйлера) ────────────────────────

    {
        "oge_task_number": 8,
        "task_family": "search-queries",
        "topic_slug": "search-queries",
        "title": "Поисковые запросы и круги Эйлера",
        "difficulty": "medium",
        "stem_template": (
            "В языке поисковых запросов | — это ИЛИ, & — это И. "
            "По известным числам найденных страниц определи количество страниц по нужному запросу."
        ),
        "question": "Запиши только число.",
        "answer_format": "целое_число",
        "answer_verify": {"verify_kind": "numeric", "verify_meta": {"tolerance": 0}},
        "slots": [
            {
                "id": "euler_json",
                "label": "Условие",
                "type": "euler_builder",
                "default": json.dumps(
                    {"word_a": "Рыбак", "word_b": "Рыбка", "find": "b",
                     "a": 260, "union": 780, "inter": 50},
                    ensure_ascii=False,
                ),
            },
        ],
    },

    # ── Задание №9 — Подсчёт путей в ориентированном графе ───────────────────

    {
        "oge_task_number": 9,
        "task_family": "count-paths",
        "topic_slug": "count-paths",
        "title": "Подсчёт путей в ориентированном графе",
        "difficulty": "medium",
        "stem_template": (
            "В ориентированном графе нужно найти количество путей "
            "из вершины {source} в вершину {target}."
        ),
        "question": "Сколько различных путей? Запиши только число.",
        "answer_format": "целое_число",
        "answer_verify": {"verify_kind": "numeric", "verify_meta": {"tolerance": 0}},
        "slots": [
            {
                "id": "graph_json",
                "label": "Граф",
                "type": "graph_builder",
                "default": json.dumps(
                    {"nodes": ["А", "Б", "В", "Г", "Д"],
                     "edges": [["А", "Б"], ["А", "В"], ["Б", "Г"], ["В", "Г"], ["В", "Д"], ["Г", "Д"]],
                     "source": "А", "target": "Д"},
                    ensure_ascii=False,
                ),
            },
            {"id": "source", "label": "Из вершины", "type": "computed"},
            {"id": "target", "label": "В вершину",  "type": "computed"},
        ],
    },

    # ── Задание №10 — Системы счисления ──────────────────────────────────────

    {
        "oge_task_number": 10,
        "task_family": "number-systems",
        "topic_slug": "number-systems",
        "title": "Системы счисления",
        "difficulty": "medium",
        "stem_template": (
            "Дано число {number} в {from_base} системе счисления."
        ),
        "question": "Переведи в {to_base} систему счисления (или выполни операцию: {op}). Запиши результат.",
        "answer_format": "целое_число",
        "answer_verify": {"verify_kind": "exact", "verify_meta": {"casefold": True}},
        "slots": [
            {
                "id": "from_base",
                "label": "Из системы",
                "type": "enum",
                "options": ["двоичную", "восьмеричную", "десятичную", "шестнадцатеричную"],
                "default": "десятичную",
            },
            {
                "id": "to_base",
                "label": "В систему",
                "type": "enum",
                "options": ["двоичную", "восьмеричную", "десятичную", "шестнадцатеричную"],
                "default": "двоичную",
            },
            {
                "id": "op",
                "label": "Операция",
                "type": "enum",
                "options": ["перевести", "подсчитать единицы", "сумма цифр"],
                "default": "перевести",
            },
            {
                "id": "number",
                "label": "Число",
                "type": "int",
                "range": [1, 4096],
                "default": 42,
            },
        ],
    },
]


# ── EGE templates ─────────────────────────────────────────────────────────────
# Mirrors the OGE TEMPLATES layout but uses track_slug="ege" and the new family
# slugs from docs/EGE_CONSTRUCTOR_PLAN.md. Each one ports a corpus-validated
# resolver in template_engine.py; we add new entries here as families land.
EGE_TEMPLATES = [
    # ── №1: Информационная модель — кратчайший путь/число путей ─────────────────
    {
        "exam_task_number": 1,
        "task_family": "ege-graph-shortest",
        "topic_slug": None,
        "title": "ЕГЭ №1 — Информационная модель: схема дорог",
        "difficulty": "easy",
        "stem_template": (
            "Дан ориентированный/неориентированный граф городов (см. таблицу/схему). "
            "Источник: {source}, цель: {target}.\n\n"
            "{question_text}"
        ),
        "question": "В ответе запишите эти два номера в возрастающем порядке без пробелов и знаков препинания.",
        "answer_format": "целое_число",
        "answer_verify": {"verify_kind": "numeric", "verify_meta": {"tolerance": 0}},
        "slots": [
            {
                "id": "graph_json",
                "label": "Граф (узлы/рёбра)",
                "type": "graph_builder",
                "default": json.dumps(
                    {"nodes": ["А","Б","В","Г","Д"],
                     "edges": [["А","Б",2],["А","В",6],["Б","Г",3],["В","Г",1],["В","Д",5],["Г","Д",2]],
                     "source": "А", "target": "Д"},
                    ensure_ascii=False,
                ),
            },
            {
                "id": "question_kind", "label": "Что найти", "type": "enum",
                "options": ["shortest_length", "count_shortest", "letter_match"],
                "default": "shortest_length",
            },
            {"id": "source", "label": "Источник", "type": "computed"},
            {"id": "target", "label": "Цель",     "type": "computed"},
            {"id": "question_text", "label": "Текст вопроса", "type": "computed"},
        ],
    },

    # ── №4: Фано — найти длину неизвестного кода ────────────────────────────────
    {
        "exam_task_number": 4,
        "task_family": "ege-fano-unknown",
        "topic_slug": None,
        "title": "ЕГЭ №4 — Декодирование по условию Фано",
        "difficulty": "medium",
        "stem_template": (
            "Для передачи сообщений используется неравномерный двоичный код. "
            "Известны коды некоторых букв: {known_codes}.\n"
            "Найдите {want_text} длину кода буквы {unknown_letter}, при которой "
            "код можно однозначно декодировать (условие Фано)."
        ),
        "question": "В ответе запишите суммарную длину кодовых слов для искомых букв.",
        "answer_format": "целое_число",
        "answer_verify": {"verify_kind": "numeric", "verify_meta": {"tolerance": 0}},
        "slots": [
            {"id": "known_codes",    "label": "Известные коды", "type": "text",
             "default": "А:0, Б:10, В:110"},
            {"id": "unknown_letter", "label": "Неизвестная буква", "type": "text", "default": "Г"},
            {"id": "want", "label": "min/max", "type": "enum",
             "options": ["min", "max"], "default": "min"},
            {"id": "alphabet_bits", "label": "Алфавит кода", "type": "enum",
             "options": ["0,1", "0,1,2"], "default": "0,1"},
            {"id": "max_len", "label": "Макс. длина перебора", "type": "int",
             "range": [1, 12], "default": 8},
            {"id": "want_text", "label": "min/max (текст)", "type": "computed"},
        ],
    },

    # ── №7: Объём кодирования (растровое изображение) ──────────────────────────
    {
        "exam_task_number": 7,
        "task_family": "ege-encoding-volume",
        "topic_slug": None,
        "title": "ЕГЭ №7 — Объём файла-изображения / аудио",
        "difficulty": "medium",
        "stem_template": (
            "Каждое сообщение/файл — растровое изображение {w_old}×{h_old} пикселей с глубиной {bit_depth_old} бит/пиксель. "
            "После сжатия используется {w_new}×{h_new} с глубиной {bit_depth_new} бит/пиксель. "
            "Передаётся {count} файлов.\n\n"
            "Сколько {unit_out} {question_text}?"
        ),
        "question": "В ответе запишите только число.",
        "answer_format": "целое_число",
        "answer_verify": {"verify_kind": "numeric", "verify_meta": {"tolerance": 0}},
        "slots": [
            {"id": "subtype", "label": "Тип", "type": "enum",
             "options": ["raster", "audio"], "default": "raster"},
            {"id": "w_old", "label": "Ширина (старая)", "type": "int", "default": 1024},
            {"id": "h_old", "label": "Высота (старая)", "type": "int", "default": 768},
            {"id": "bit_depth_old", "label": "Бит/пиксель (старая)", "type": "int", "default": 30},
            {"id": "w_new", "label": "Ширина (новая)", "type": "int", "default": 800},
            {"id": "h_new", "label": "Высота (новая)", "type": "int", "default": 600},
            {"id": "bit_depth_new", "label": "Бит/пиксель (новая)", "type": "int", "default": 28},
            {"id": "count", "label": "Количество", "type": "int", "default": 100},
            {"id": "question_kind", "label": "Что найти", "type": "enum",
             "options": ["traffic_saved", "new_size", "old_size"],
             "default": "traffic_saved"},
            {"id": "unit_out", "label": "Единица ответа", "type": "enum",
             "options": ["байт", "Кбайт", "Мбайт", "Гбайт"], "default": "Кбайт"},
            {"id": "round_mode", "label": "Округление", "type": "enum",
             "options": ["floor", "ceil", "exact"], "default": "floor"},
            {"id": "question_text", "label": "Текст вопроса", "type": "computed"},
        ],
    },

    # ── №8: Слова в алфавитном порядке ──────────────────────────────────────────
    {
        "exam_task_number": 8,
        "task_family": "ege-word-list",
        "topic_slug": None,
        "title": "ЕГЭ №8 — Комбинаторика: счёт строк / чисел",
        "difficulty": "medium",
        "stem_template": (
            "Все {word_length}-буквенные слова из букв слова «{source_word}» (без повторений в алфавите) "
            "выписаны в алфавитном порядке и пронумерованы с 1.\n\n"
            "Найдите ответ для условия: {find_kind} (параметр: {n_param})."
        ),
        "question": "В ответе запишите только число.",
        "answer_format": "целое_число",
        "answer_verify": {"verify_kind": "numeric", "verify_meta": {"tolerance": 0}},
        "slots": [
            {"id": "source_word", "label": "Слово-источник алфавита", "type": "text",
             "default": "МОСТ"},
            {"id": "word_length", "label": "Длина слов", "type": "int",
             "range": [2, 10], "default": 4},
            {"id": "find_kind", "label": "Что найти", "type": "enum",
             "options": ["position_of", "count_total", "count_starts_with"],
             "default": "position_of"},
            {"id": "n_param", "label": "Параметр", "type": "text", "default": ""},
        ],
    },

    # ── №9: Excel — строки с условиями (stub) ──────────────────────────────────
    {
        "exam_task_number": 9,
        "task_family": "ege-xlsx-rows",
        "topic_slug": None,
        "title": "ЕГЭ №9 — Обработка строк электронной таблицы",
        "difficulty": "hard",
        "stem_template": (
            "Откройте файл электронной таблицы, содержащей {rows_count} строк по {cols_per_row} натуральных чисел.\n"
            "Условие: {condition_text}\n\n"
            "_(Этот шаблон сейчас в режиме заглушки — генерация xlsx появится с `GeneratePanel`.)_"
        ),
        "question": "В ответе запишите только число.",
        "answer_format": "целое_число",
        "answer_verify": {"verify_kind": "numeric", "verify_meta": {"tolerance": 0}},
        "slots": [
            {"id": "rows_count", "label": "Сколько строк в файле", "type": "int", "default": 1000},
            {"id": "cols_per_row", "label": "Чисел в строке", "type": "int", "default": 7},
            {"id": "condition_text", "label": "Условие (текст)", "type": "text",
             "default": "одно число повторяется трижды и среднее остальных больше повторяющегося"},
            {"id": "expected_answer", "label": "Ответ (вручную)", "type": "text", "default": ""},
        ],
    },

    # ── №11: Битовое кодирование ─────────────────────────────────────────────
    {
        "exam_task_number": 11,
        "task_family": "ege-bit-encoding",
        "topic_slug": None,
        "title": "ЕГЭ №11 — Объём хранения идентификаторов",
        "difficulty": "medium",
        "stem_template": (
            "Каждой записи присваивается идентификатор из алфавита размером {alphabet_size} символов. "
            "Каждый символ кодируется минимально возможным числом бит. "
            "Всего записей: {record_count}. Объём памяти {memory_op_text} {total_memory_value} {total_memory_unit}.\n\n"
            "Определите минимально возможную длину идентификатора."
        ),
        "question": "В ответе запишите только целое число — количество байт.",
        "answer_format": "целое_число",
        "answer_verify": {"verify_kind": "numeric", "verify_meta": {"tolerance": 0}},
        "slots": [
            {"id": "alphabet_size", "label": "Размер алфавита", "type": "int", "default": 62},
            {"id": "record_count", "label": "Сколько записей", "type": "int", "default": 5895222},
            {"id": "total_memory_value", "label": "Объём памяти", "type": "int", "default": 23},
            {"id": "total_memory_unit", "label": "Единица", "type": "enum",
             "options": ["байт", "Кбайт", "Мбайт", "Гбайт"], "default": "Мбайт"},
            {"id": "memory_op", "label": "Условие", "type": "enum",
             "options": ["more_than", "at_most", "exactly"], "default": "more_than"},
            {"id": "find_kind", "label": "Что найти", "type": "enum",
             "options": ["min_serial_length", "bits_per_char", "min_total_memory", "max_record_count"],
             "default": "min_serial_length"},
            {"id": "serial_length", "label": "Длина (для inv. задач)", "type": "int", "default": 0},
            {"id": "memory_op_text", "label": "Текст условия", "type": "computed"},
        ],
    },

    # ── №13: уже было — оставляем ─────────────────────────────────────────────
    {
        "exam_task_number": 13,
        "task_family": "ege-network-mask",
        "topic_slug": None,
        "title": "ЕГЭ №13 — IP-адресация, маска подсети",
        "difficulty": "easy",
        "stem_template": (
            "В терминологии сетей TCP/IP маской сети называют двоичное число, "
            "которое показывает, какая часть IP-адреса узла относится к адресу сети, "
            "а какая — к адресу узла в этой сети. Адрес сети получается в результате "
            "применения поразрядной конъюнкции к заданному адресу узла и его маске.\n\n"
            "Широковещательным адресом называется специализированный адрес, в котором "
            "на месте нулей в маске стоят единицы. Адрес сети и широковещательный адрес "
            "не могут быть использованы для адресации сетевых устройств.\n\n"
            "Сеть задана IP-адресом одного из входящих в неё узлов {node_ip} "
            "и сетевой маской {mask}. Найдите {question_text}. "
            "В ответе укажите {answer_format_text}.\n\n"
            "Например, если бы найденный адрес был равен {example_ip}, "
            "то в ответе следовало бы записать: {example_answer}."
        ),
        "question": "В ответе укажите только число.",
        "answer_format": "число_или_строка",
        "answer_verify": {"verify_kind": "exact", "verify_meta": {"strip_spaces": True}},
        "slots": [
            {"id": "node_ip", "label": "IP узла",  "type": "text", "default": "146.180.173.153"},
            {"id": "mask",    "label": "Маска",     "type": "text", "default": "255.192.0.0"},
            {
                "id": "question_kind",
                "label": "Что найти",
                "type": "enum",
                "options": [
                    "наибольший_ip", "наименьший_ip", "адрес_сети",
                    "broadcast", "число_узлов", "номер_узла",
                ],
                "default": "наибольший_ip",
            },
            {
                "id": "answer_format",
                "label": "Формат ответа",
                "type": "enum",
                "options": [
                    "без_разделителей", "сумма_октетов", "точки", "число", "битов_в_маске",
                ],
                "default": "без_разделителей",
            },
            {"id": "question_text",      "label": "Текст вопроса",    "type": "computed"},
            {"id": "answer_format_text", "label": "Текст формата",    "type": "computed"},
            {"id": "example_ip",         "label": "Пример (IP)",      "type": "computed"},
            {"id": "example_answer",     "label": "Пример (ответ)",   "type": "computed"},
        ],
    },

    # ── №14: Системы счисления — многочлен в базе k ──────────────────────────
    {
        "exam_task_number": 14,
        "task_family": "ege-bases-poly",
        "topic_slug": None,
        "title": "ЕГЭ №14 — Системы счисления (полином-маска)",
        "difficulty": "hard",
        "stem_template": (
            "Значение арифметического выражения (сумма слагаемых вида coef·base^exp) "
            "записали в системе счисления с основанием {final_base}.\n\n"
            "Найдите по условию: {find_kind} (параметр-цифра: {digit})."
        ),
        "question": "Основание системы счисления указывать не нужно.",
        "answer_format": "целое_число",
        "answer_verify": {"verify_kind": "numeric", "verify_meta": {"tolerance": 0}},
        "slots": [
            {"id": "terms_json", "label": "Слагаемые (JSON)", "type": "text",
             "default": json.dumps([
                 {"coef": 1, "base": 2, "exp": 24, "sign": "+"},
                 {"coef": 1, "base": 2, "exp": 14, "sign": "+"},
                 {"coef": 1, "base": 2, "exp":  5, "sign": "-"},
             ], ensure_ascii=False)},
            {"id": "final_base", "label": "Итоговая база", "type": "int",
             "range": [2, 36], "default": 2},
            {"id": "find_kind", "label": "Что найти", "type": "enum",
             "options": ["count_zeros", "count_digit", "digit_sum", "count_even", "count_odd"],
             "default": "count_digit"},
            {"id": "digit", "label": "Цифра (для count_digit)", "type": "int",
             "range": [0, 35], "default": 1},
        ],
    },

    # ── №17: Файл чисел — пары/тройки с условием (stub) ──────────────────────
    {
        "exam_task_number": 17,
        "task_family": "ege-file-tuples",
        "topic_slug": None,
        "title": "ЕГЭ №17 — Анализ последовательности из файла",
        "difficulty": "hard",
        "stem_template": (
            "Файл `{file_name}` содержит {n_numbers} натуральных чисел в диапазоне "
            "[{range_min}, {range_max}].\n"
            "Условие: {condition_text}\n\n"
            "_(Шаблон в режиме заглушки — генератор файлов появится с `GeneratePanel`.)_"
        ),
        "question": "В данной задаче под тройкой подразумевается три идущих подряд элемента последовательности.",
        "answer_format": "целое_число",
        "answer_verify": {"verify_kind": "numeric", "verify_meta": {"tolerance": 0}},
        "slots": [
            {"id": "file_name", "label": "Имя файла", "type": "text", "default": "17.txt"},
            {"id": "n_numbers", "label": "Сколько чисел", "type": "int", "default": 10000},
            {"id": "range_min", "label": "Мин. значение", "type": "int", "default": -100000},
            {"id": "range_max", "label": "Макс. значение", "type": "int", "default": 100000},
            {"id": "condition_text", "label": "Условие", "type": "text",
             "default": "пары чисел, сумма которых кратна 7, индексы различаются ≤ 1000"},
            {"id": "expected_answer", "label": "Ответ (вручную)", "type": "text", "default": ""},
        ],
    },
]


# ── EGE placeholder templates ─────────────────────────────────────────────────
# Skeletons for the 18 task numbers that don't have a real resolver yet (2, 3, 5,
# 6, 10, 12, 15, 16, 18–27). Each placeholder shows the canonical KEGE demo
# stem (from the kompege.ru corpus) so the teacher sees a real FIPI-style task
# out of the box, and can override the text or write their own answer via the
# `stem_override` / `expected_answer` slots. `template_engine.compute_answer`
# falls back to `expected_answer` when no parametric resolver is registered.
# Real resolvers replace these per the rollout in docs/EGE_CONSTRUCTOR_PLAN.md.

# Each entry: (exam_task_number, task_family, short_title, demo_stem, question).
# Source for stem + question: «Демоверсия» row in `tasks WHERE task_source='kompege'`
# (the most common last-sentence ending across ~30 samples). №20 / №21 have no
# kompege data — formulations follow the standard FIPI wording.
_EGE_PLACEHOLDER_SPECS: list[tuple[int, str, str, str, str]] = [
    (
        3, "ege-db-multi",
        "Реляционные базы данных",
        "В файле приведён фрагмент базы данных «Кондитерские изделия» о поставках "
        "конфет и печенья в магазины районов города. База данных состоит из трёх "
        "таблиц. Таблица «Движение товаров» содержит записи о поставках товаров в "
        "магазины в течение первой половины августа 2021 г., а также информацию о "
        "проданных товарах.",
        "В ответе запишите только число.",
    ),
    (
        5, "ege-cond-executor",
        "Анализ алгоритма для исполнителя",
        "На вход алгоритма подаётся натуральное число N. Алгоритм строит по нему "
        "новое число R по правилу: 1. Строится двоичная запись числа N. "
        "2. а) если N делится на 3, к этой записи дописываются три последние "
        "двоичные цифры; б) иначе остаток от деления умножается на 3, переводится "
        "в двоичную запись и дописывается в конец. Полученная запись — двоичная "
        "запись искомого R.",
        "В ответе запишите это число в десятичной системе счисления.",
    ),
    (
        6, "ege-turtle",
        "Алгоритм для исполнителя «Черепаха»",
        "Исполнитель Черепаха действует на плоскости с декартовой системой координат. "
        "В начальный момент Черепаха находится в начале координат, её голова направлена "
        "вдоль положительного направления оси ординат, хвост опущен. При опущенном хвосте "
        "Черепаха оставляет на поле след в виде линии. У исполнителя 5 команд: Поднять хвост, "
        "Опустить хвост, Вперёд n, Назад n, Направо k (поворот по часовой стрелке на k "
        "градусов), Налево k.",
        "Сколько точек с целочисленными координатами будут находиться внутри полученной фигуры "
        "(точки на линиях не учитывать)?",
    ),
    (
        10, "ege-text-search",
        "Поиск информации в тексте",
        "Определите, сколько раз в тексте указанной главы повести встречается заданное "
        "сочетание букв с учётом регистра только в составе других слов, но не как "
        "отдельное слово.",
        "В ответе укажите только число.",
    ),
    (
        12, "ege-editor-executor",
        "Исполнитель «Редактор» / МТ",
        "Исполнитель Редактор получает на вход строку цифр и преобразовывает её. Редактор "
        "может выполнять две команды: заменить (v, w) — где v и w — цепочки символов — и "
        "нашлось (v) — проверка того, что цепочка v встречается в строке.",
        "Какая строка получится в результате применения приведённой ниже программы к указанной строке?",
    ),
    (
        15, "ege-logic-segments",
        "Системы логических уравнений (отрезки)",
        "На числовой прямой даны отрезки A и B. Для какого наименьшего натурального числа A "
        "формула ((x ∈ A) → (x ∈ B)) ∨ (x ∈ P) тождественно истинна для любого "
        "действительного x?",
        "В ответе укажите наименьшее значение, при котором формула истинна при любых "
        "целых неотрицательных x и y.",
    ),
    (
        16, "ege-recursion",
        "Рекурсивные алгоритмы",
        "Алгоритм вычисления значения функции F(n), где n — натуральное число, задан "
        "соотношениями: F(n) = n при n > 2024; F(n) = n × F(n+1), если n ≤ 2024. "
        "Чему равно значение выражения F(2022) / F(2024)?",
        "В ответе запишите целое число.",
    ),
    (
        18, "ege-grid-dp",
        "Динамика на сетке (Робот)",
        "Квадрат разлинован на N × N клеток (1 < N ≤ 30). Исполнитель Робот может "
        "перемещаться по клеткам, выполняя за одно перемещение одну из двух команд: "
        "вправо или вниз. Квадрат ограничен внешними стенами; между соседними клетками "
        "могут быть внутренние стены. Перед каждым запуском в каждой клетке лежит монета "
        "достоинством от 1 до 100. Посетив клетку, Робот забирает монету с собой.",
        "Определите максимальную и минимальную денежную сумму, которую может собрать Робот, "
        "пройдя из левой верхней клетки в правую нижнюю.",
    ),
    (
        19, "ege-game-theory",
        "Теория игр: выигрышная стратегия",
        "Два игрока, Петя и Ваня, играют в следующую игру. Перед игроками лежит куча камней. "
        "Игроки ходят по очереди, первый ход делает Петя. За один ход игрок может добавить "
        "в кучу один камень или увеличить количество камней в куче в два раза. Игра завершается, "
        "когда количество камней становится не менее 129. Победителем считается игрок, "
        "сделавший последний ход. В начальный момент в куче было S камней, 1 ≤ S ≤ 128.",
        "Укажите минимальное значение S, при котором Петя выигрывает первым ходом.",
    ),
    (
        20, "ege-game-theory",
        "Теория игр: анализ ходов",
        "Условия игры те же, что в задании №19. Найдите два значения S, при которых у Пети "
        "есть выигрышная стратегия, причём одновременно выполняются два условия: Петя не "
        "может выиграть за один ход и Петя может выиграть своим вторым ходом независимо от "
        "того, как будет ходить Ваня.",
        "В ответе перечислите найденные значения в порядке возрастания.",
    ),
    (
        21, "ege-game-theory",
        "Теория игр: выигрыш за 1–2 хода",
        "Условия игры те же, что в задании №19. Найдите минимальное значение S, при котором "
        "одновременно выполняются два условия: у Вани есть выигрышная стратегия, позволяющая "
        "ему выиграть первым или вторым ходом при любой игре Пети, и у Вани нет стратегии, "
        "которая позволила бы ему гарантированно выиграть первым ходом.",
        "В ответе укажите найденное значение S.",
    ),
    (
        22, "ege-multivar-trace",
        "Многошаговая трассировка",
        "В файле содержится информация о совокупности N вычислительных процессов, которые "
        "могут выполняться параллельно или последовательно. Процесс B зависит от процесса A, "
        "если для выполнения B необходимы результаты A. В этом случае процессы выполняются "
        "только последовательно. В таблице: ID процесса, время выполнения (мс), список ID "
        "процессов, от которых он зависит.",
        "Для выполнения задания используйте данные из прилагаемого файла.",
    ),
    (
        23, "ege-count-programs",
        "Количество программ исполнителя",
        "Исполнитель преобразует число на экране. У исполнителя есть три команды: "
        "A. Прибавить 1; B. Умножить на 2; C. Возвести в квадрат. Программа для исполнителя — "
        "это последовательность команд. Сколько существует программ, для которых при исходном "
        "числе 2 результатом является число 20, при этом траектория вычислений не содержит "
        "числа 11?",
        "Траектория вычислений программы — это последовательность результатов выполнения всех команд программы.",
    ),
    (
        24, "ege-string-search",
        "Обработка строки из файла",
        "Текстовый файл состоит из символов T, U, V, W, X, Y и Z. Определите в прилагаемом "
        "файле максимальное количество идущих подряд символов (длину непрерывной "
        "подпоследовательности), среди которых символ T встречается ровно 100 раз.",
        "Для выполнения этого задания следует написать программу.",
    ),
    (
        25, "ege-divisors-search",
        "Поиск делителей",
        "Назовём маской числа последовательность цифр, в которой могут встречаться символы "
        "«?» (ровно одна произвольная цифра) и «*» (любая последовательность цифр произвольной "
        "длины, в том числе пустая). Среди натуральных чисел, не превышающих 10¹⁰, найдите все "
        "числа, соответствующие маске 1?2157*4, делящиеся на 2024 без остатка.",
        "В таблице для ответа укажите найденные числа в порядке возрастания, в правом столбце — "
        "соответствующее частное от деления на 2024.",
    ),
    (
        26, "ege-file-sort",
        "Сортировка/выбор из файла",
        "Входной файл содержит сведения о заявках на проведение мероприятий в конференц-зале. "
        "В каждой заявке указаны время начала и время окончания мероприятия (в минутах от "
        "начала суток). Если время начала одного мероприятия меньше времени окончания другого, "
        "провести можно только одно из них. Если время окончания одного совпадает со временем "
        "начала другого — оба.",
        "Определите максимальное количество мероприятий, которые можно провести, и максимально "
        "возможный перерыв между двумя последними мероприятиями.",
    ),
    (
        27, "ege-two-file-param",
        "Параметризованный перебор по двум файлам",
        "Фрагмент звёздного неба спроецирован на плоскость с декартовой системой координат. "
        "Учёный разбивает множество точек на N непересекающихся непустых подмножеств "
        "(кластеров), таких что точки каждого кластера лежат внутри прямоугольника со "
        "сторонами длиной H и W, причём эти прямоугольники между собой не пересекаются. "
        "Стороны прямоугольников не обязательно параллельны координатным осям.",
        "Для выполнения задания используйте данные из прилагаемого файла.",
    ),
]


def _placeholder_template(num: int, family: str, title: str, stem_text: str, question: str) -> dict:
    """Skeleton EGE template — canonical KEGE demo stem + manual override slots."""
    return {
        "exam_task_number": num,
        "task_family": family,
        "topic_slug": None,
        "title": f"ЕГЭ №{num} — {title}",
        "difficulty": "medium",
        "stem_template": f"{stem_text}\n\n{{stem_override}}",
        "question": question,
        "answer_format": "строка",
        "answer_verify": {"verify_kind": "exact", "verify_meta": {"casefold": True}},
        "variant": "placeholder",
        "slots": [
            {"id": "stem_override", "label": "Текст задания (свой вариант)", "type": "text", "default": ""},
            {"id": "expected_answer", "label": "Правильный ответ", "type": "text", "default": ""},
        ],
    }


EGE_TEMPLATES.extend(
    _placeholder_template(n, f, t, stem, q) for n, f, t, stem, q in _EGE_PLACEHOLDER_SPECS
)


def _ege_truth_table_template() -> dict:
    """EGE №2 — truth-table permutation puzzle. Teacher edits the Boolean
    expression and the partially-revealed table via TruthTableBuilder; the
    resolver re-validates and computes the unique permutation answer."""
    default_puzzle = (
        '{"rows":['
        '{"cells":[1,null,1,null],"F":1},'
        '{"cells":[0,1,null,0],"F":1},'
        '{"cells":[null,1,1,0],"F":1}'
        '],"answer":"zyxw","vars":["w","x","y","z"]}'
    )
    return {
        "exam_task_number": 2,
        "task_family": "ege-truth-table",
        "topic_slug": None,
        "title": "ЕГЭ №2 — Таблицы истинности логических функций",
        "difficulty": "medium",
        "stem_template": (
            "Миша заполнял таблицу истинности функции {expression}, но успел "
            "заполнить лишь фрагмент из трёх различных её строк, даже не указав, "
            "какому столбцу таблицы соответствует каждая из переменных w, x, y, z.\n\n"
            "{puzzle_html}\n\n"
            "Определите, какому столбцу таблицы соответствует каждая из переменных "
            "w, x, y, z."
        ),
        "question": "Буквы в ответе пишите подряд, никаких разделителей между буквами ставить не нужно.",
        "answer_format": "строка",
        "answer_verify": {"verify_kind": "exact", "verify_meta": {"casefold": True}},
        "slots": [
            {"id": "expression", "label": "Логическое выражение", "type": "text",
             "default": "F=(x∨y)∧¬(y≡z)∧¬w"},
            {"id": "puzzle", "label": "Таблица истинности", "type": "truth_table_builder",
             "default": default_puzzle},
            {"id": "puzzle_html", "label": "HTML таблицы", "type": "computed"},
            {"id": "expected_answer", "label": "Ответ", "type": "computed"},
        ],
    }


EGE_TEMPLATES.append(_ege_truth_table_template())


def _get_topic_id(db, slug: str | None) -> int | None:
    if not slug:
        return None
    topic = db.query(TaskTopic).filter(TaskTopic.slug == slug).first()
    return topic.id if topic else None


def _get_track_id(db, slug: str) -> int | None:
    track = db.query(ExamTrack).filter(ExamTrack.slug == slug).first()
    return track.id if track else None


def _upsert_template(
    db, *, tpl: dict, track_slug: str, exam_num: int, num_field: str,
) -> None:
    """Generic upsert for OGE and EGE templates — same shape, different track + number field."""
    family = tpl["task_family"]
    # Match by (track_id, exam_task_number) — natural per-track identity. Two templates may share
    # a `task_family` (e.g. EGE №19/20/21 all use `ege-game-theory` while waiting for resolvers),
    # so widget_type alone can't disambiguate.
    track_id = _get_track_id(db, track_slug)
    existing = (
        db.query(TaskTemplate)
        .filter(TaskTemplate.track_id == track_id, TaskTemplate.exam_task_number == exam_num)
        .first()
    )
    tj = {
        "schema_version": f"{track_slug}_template_v1",
        "task_family": family,
        num_field: exam_num,
        "exam_task_number": exam_num,
        "stem_template": tpl["stem_template"],
        "question": tpl.get("question", ""),
        "answer_format": tpl.get("answer_format", ""),
        "answer_verify": tpl.get("answer_verify", {"verify_kind": "exact", "verify_meta": {}}),
        "slots": tpl["slots"],
    }
    if tpl.get("variant"):
        tj["variant"] = tpl["variant"]
    payload = json.dumps(tj, ensure_ascii=False)
    if existing:
        existing.template_json = payload
        existing.status = "published"
        existing.track_id = track_id
        existing.exam_task_number = exam_num
        existing.widget_type = family
        existing.title = tpl["title"]
        existing.difficulty = tpl["difficulty"]
        if track_slug == "oge":
            existing.oge_task_number = exam_num
    else:
        topic_id = _get_topic_id(db, tpl.get("topic_slug"))
        db.add(TaskTemplate(
            title=tpl["title"],
            track_id=track_id,
            exam_task_number=exam_num,
            oge_task_number=exam_num if track_slug == "oge" else None,
            difficulty=tpl["difficulty"],
            widget_type=family,
            base_topic_id=topic_id,
            schema_version=f"{track_slug}_template_v1",
            template_json=payload,
            status="published",
        ))


def seed_templates() -> None:
    db = SessionLocal()
    try:
        for tpl in TEMPLATES:
            _upsert_template(
                db, tpl=tpl, track_slug="oge",
                exam_num=tpl["oge_task_number"], num_field="oge_task_number",
            )
        for tpl in EGE_TEMPLATES:
            _upsert_template(
                db, tpl=tpl, track_slug="ege",
                exam_num=tpl["exam_task_number"], num_field="exam_task_number",
            )
        db.commit()
        print(f"[seed_templates] {len(TEMPLATES)} OGE + {len(EGE_TEMPLATES)} EGE templates seeded.")
    finally:
        db.close()


if __name__ == "__main__":
    seed_templates()
