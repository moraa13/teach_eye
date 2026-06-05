"""Seed the task_templates table with one parametric template per OGE task type (1–10).

Usage:
    python -m server.seed_templates

Idempotent — templates are keyed by (oge_task_number, task_family).
Run after `python -m server.seed` (taxonomy must exist first).
"""

from __future__ import annotations

import json

from server.models import SessionLocal, TaskTemplate, TaskTopic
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
            "Текст хранится в кодировке {encoding} ({bits_per_char} бит на символ). "
            "Из списка «{word_list}» одно слово вычеркнули вместе с запятой и пробелом. "
            "Размер файла уменьшился на {delta_bytes} байт."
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
                "range": [1, 255],
                "default": 42,
            },
        ],
    },
]


def _get_topic_id(db, slug: str) -> int | None:
    topic = db.query(TaskTopic).filter(TaskTopic.slug == slug).first()
    return topic.id if topic else None


def seed_templates() -> None:
    db = SessionLocal()
    try:
        for tpl in TEMPLATES:
            oge_num = tpl["oge_task_number"]
            family = tpl["task_family"]
            existing = (
                db.query(TaskTemplate)
                .filter(
                    TaskTemplate.oge_task_number == oge_num,
                    TaskTemplate.widget_type == family,
                )
                .first()
            )
            tj = {
                "schema_version": "oge_template_v1",
                "task_family": family,
                "oge_task_number": oge_num,
                "stem_template": tpl["stem_template"],
                "question": tpl["question"],
                "answer_format": tpl["answer_format"],
                "answer_verify": tpl["answer_verify"],
                "slots": tpl["slots"],
            }
            if existing:
                existing.template_json = json.dumps(tj, ensure_ascii=False)
                existing.status = "published"
            else:
                topic_id = _get_topic_id(db, tpl["topic_slug"])
                db.add(TaskTemplate(
                    title=tpl["title"],
                    oge_task_number=oge_num,
                    difficulty=tpl["difficulty"],
                    widget_type=family,
                    base_topic_id=topic_id,
                    schema_version="oge_template_v1",
                    template_json=json.dumps(tj, ensure_ascii=False),
                    status="published",
                ))
        db.commit()
        print(f"[seed_templates] {len(TEMPLATES)} templates seeded.")
    finally:
        db.close()


if __name__ == "__main__":
    seed_templates()
