# [VIBE-CONTEXT]
# Role: Provisional topic taxonomy for ОГЭ informatics (grade 9), seeded into the TaskTopic tree.
# State: Session 19 — Phase 0 of the task bank. This is a PROVISIONAL tree: it gives the bank a
#        usable structure today and is refined later from the example tasks the teacher supplies.
# Why: The taxonomy is data, not schema — TaskTopic is a self-referential tree, so deepening or
#      re-labelling topics is a row edit (re-run the seed), never an Alembic migration.
#
# NOTE: ОГЭ task numbering shifts year to year. oge_task_number below is best-effort for the
#       current ФИПИ demo structure (15 tasks, part 1 = 1..10 short answer, part 2 = 11..15
#       practical). Treat numbers as hints, confirm against the teacher's real materials.

from __future__ import annotations

from typing import Any

# Top-level categories (parent_slug = None) followed by their leaf topics. The seed walks this
# list in order, so every parent appears before any child that references it.
TOPIC_TREE: list[dict[str, Any]] = [
    # ── Категории ──────────────────────────────────────────────────────────
    {"slug": "info-coding", "title": "Информация и кодирование", "parent_slug": None,
     "oge_task_number": None, "meta": {"category": True}},
    {"slug": "logic", "title": "Логика", "parent_slug": None,
     "oge_task_number": None, "meta": {"category": True}},
    {"slug": "algorithms", "title": "Алгоритмы и программирование", "parent_slug": None,
     "oge_task_number": None, "meta": {"category": True}},
    {"slug": "files-data", "title": "Файлы, поиск и данные", "parent_slug": None,
     "oge_task_number": None, "meta": {"category": True}},
    {"slug": "documents", "title": "Документы и презентации", "parent_slug": None,
     "oge_task_number": None, "meta": {"category": True}},
    {"slug": "graphs", "title": "Графы, схемы и таблицы", "parent_slug": None,
     "oge_task_number": None, "meta": {"category": True}},

    # ── Информация и кодирование ──────────────────────────────────────────
    {"slug": "text-volume", "title": "Объём текстовой информации", "parent_slug": "info-coding",
     "oge_task_number": 1, "meta": {"difficulty": "easy"}},
    {"slug": "decoding-fano", "title": "Декодирование, условие Фано", "parent_slug": "info-coding",
     "oge_task_number": 2, "meta": {"difficulty": "easy"}},
    {"slug": "ip-restore", "title": "Восстановление IP-адреса (фрагменты)", "parent_slug": "info-coding",
     "oge_task_number": 7, "meta": {"difficulty": "easy", "also": "восстановление ссылки/почты"}},
    {"slug": "number-systems", "title": "Системы счисления и перевод оснований", "parent_slug": "info-coding",
     "oge_task_number": 10, "meta": {"difficulty": "medium"}},

    # ── Логика ─────────────────────────────────────────────────────────────
    {"slug": "logic-expr", "title": "Истинность логических выражений", "parent_slug": "logic",
     "oge_task_number": 3, "meta": {"difficulty": "medium"}},
    {"slug": "search-queries", "title": "Поисковые запросы (круги Эйлера)", "parent_slug": "logic",
     "oge_task_number": 8, "meta": {"difficulty": "medium"}},

    # ── Алгоритмы и программирование ──────────────────────────────────────
    {"slug": "formal-executor", "title": "Формальные исполнители", "parent_slug": "algorithms",
     "oge_task_number": 5, "meta": {"difficulty": "easy"}},
    {"slug": "program-trace", "title": "Анализ программы (что выведет)", "parent_slug": "algorithms",
     "oge_task_number": 6, "meta": {"difficulty": "medium"}},
    {"slug": "robot-kumir", "title": "Робот / Кумир (формальный исполнитель)", "parent_slug": "algorithms",
     "oge_task_number": 15, "meta": {"difficulty": "hard", "part": 2}},
    {"slug": "programming", "title": "Программирование (свободный код)", "parent_slug": "algorithms",
     "oge_task_number": 16, "meta": {"difficulty": "hard", "part": 2}},

    # ── Графы, схемы и таблицы ────────────────────────────────────────────
    {"slug": "shortest-path-table", "title": "Кратчайший путь по таблице дорог", "parent_slug": "graphs",
     "oge_task_number": 4, "meta": {"difficulty": "medium"}},
    {"slug": "count-paths", "title": "Подсчёт путей в ориентированном графе", "parent_slug": "graphs",
     "oge_task_number": 9, "meta": {"difficulty": "medium", "subtypes": ["all", "through", "not_through"]}},

    # ── Файлы, поиск и данные ─────────────────────────────────────────────
    # NOTE: 11/12 не подтверждены примерами учителя — sdamgia часть 2 идёт 13(док)/14(таблица)/
    # 15(Робот)/16(программирование). Держим без номера, пока не подтвердим. (provisional)
    {"slug": "file-search-count", "title": "Поиск в текстовом файле: количество", "parent_slug": "files-data",
     "oge_task_number": None, "meta": {"part": 2, "provisional": True}},
    {"slug": "file-search-cond", "title": "Поиск в текстовом файле: с условием", "parent_slug": "files-data",
     "oge_task_number": None, "meta": {"part": 2, "provisional": True}},
    {"slug": "spreadsheets", "title": "Электронные таблицы", "parent_slug": "files-data",
     "oge_task_number": 14, "meta": {"difficulty": "medium", "part": 2}},

    # ── Документы и презентации ───────────────────────────────────────────
    {"slug": "documents-presentation", "title": "Текстовый документ / презентация", "parent_slug": "documents",
     "oge_task_number": 13, "meta": {"difficulty": "easy", "part": 2}},
]


def iter_topics() -> list[dict[str, Any]]:
    """Returns the taxonomy with a stable sort_order assigned by position in TOPIC_TREE."""
    out: list[dict[str, Any]] = []
    for index, topic in enumerate(TOPIC_TREE):
        item = dict(topic)
        item.setdefault("meta", {})
        item["sort_order"] = index
        out.append(item)
    return out


def validate_tree() -> list[str]:
    """Returns a list of structural problems (unknown parents, duplicate slugs); empty if valid."""
    errors: list[str] = []
    slugs = [t["slug"] for t in TOPIC_TREE]
    seen: set[str] = set()
    for slug in slugs:
        if slug in seen:
            errors.append(f"duplicate_slug:{slug}")
        seen.add(slug)
    for topic in TOPIC_TREE:
        parent = topic.get("parent_slug")
        if parent is not None and parent not in seen:
            errors.append(f"unknown_parent:{topic['slug']}->{parent}")
    return errors
