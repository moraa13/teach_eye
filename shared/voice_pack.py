# [VIBE-CONTEXT]
# Role: The product's spoken voice — short reaction lines for the student UI, all in one persona
#        ("Бережный Сократ", see docs/teaching_concept.md). Widgets pull a line by event key.
# State: Session 21 — first voice pack: interface micro-copy (buckets 1 of the content plan).
#        Hint ladders and topic intros land alongside their families next.
# Why: One source of tone keeps the product sounding like a single kind person, and never leaks an
#      answer. Reactions are DATA (not hardcoded in widgets) so the voice can evolve without touching UI.

from __future__ import annotations

import hashlib

# ---------------------------------------------------------------------------
# Micro-copy bank — event key → variants. Every line obeys the five voice rules:
# never reveal an answer, reframe errors as footing, ask rather than instruct,
# praise the process, stay short and warm. (docs/teaching_concept.md)
# ---------------------------------------------------------------------------

VOICE: dict[str, list[str]] = {
    # ── Correct ──────────────────────────────────────────────────────────────
    "correct": [
        "Вот оно. Ты дошёл сам — это и есть самое ценное.",
        "Точно. Чувствуешь, как сошлось? Запомни это ощущение.",
        "Да, именно так. Ход мысли был верный.",
        "Сходится. Ты не угадал — ты понял.",
    ],
    "correct_first_try": [
        "С первого захода. Это уже не везение, это видно.",
        "Сразу в цель. Тема тебе даётся — пробуем глубже?",
        "Чисто и сразу. Красиво сработано.",
    ],
    "correct_after_struggle": [
        "Вот теперь — да. И тем ценнее, что ты не бросил.",
        "Дожал. Самые крепкие знания — те, что достались не сразу.",
        "Получилось. Запомни этот путь: ты сам себя вывел.",
    ],

    # ── Incorrect — снять напряжение, вернуть на шаг, спросить ────────────────
    "incorrect": [
        "Спокойно, это не тупик. Давай вернёмся на шаг: что мы знаем точно?",
        "Не сходится — и это нормально. Где была первая развилка?",
        "Почти. Одна деталь увела в сторону — давай её найдём.",
        "Ошибка — это подсказка, а не приговор. Перечитаем условие?",
    ],
    "incorrect_repeat": [
        "Ты держишься молодцом. Может, откроем первую подсказку — вместе проще.",
        "Давай сбавим темп. Прочитай условие вслух — часто ответ прячется в одной фразе.",
        "Так бывает у всех. Возьми подсказку — это не слабость, это стратегия.",
    ],

    # ── Застрял / простой ────────────────────────────────────────────────────
    "idle": [
        "Не спеши. Перечитай условие вслух — там часто и лежит зацепка.",
        "Если застопорилось — начни с того, что точно понятно. Дальше пойдёт.",
        "Можно взять подсказку. Это нормальный ход, а не сдача.",
    ],

    # ── Открыл подсказку — нормализуем просьбу о помощи ───────────────────────
    "hint_opened": [
        "Хорошо, что спросил. Смотри сюда — и попробуй дальше сам.",
        "Просить помощь — это и есть учиться. Вот направление.",
        "Окей, подсвечу путь. Последний шаг оставлю тебе — он твой.",
    ],

    # ── Прогресс ─────────────────────────────────────────────────────────────
    "levelup": [
        "Ты вырос. Эта тема теперь по плечу — берём сложнее?",
        "Новый уровень. Ты заметно увереннее, чем в начале.",
        "Готов идти выше. Я вижу прогресс — и ты должен его видеть.",
    ],
    "streak": [
        "Третья подряд. Это уже не везение, это навык.",
        "Серия! Ты поймал ритм — держи его.",
        "Подряд и уверенно. Так выглядит понимание.",
    ],

    # ── Начало / конец сессии ────────────────────────────────────────────────
    "session_start": [
        "Привет. Сегодня без спешки — разберёмся вместе.",
        "Готов? Я рядом. Ошибаться можно, это часть пути.",
        "Начнём. Моя задача — не дать ответ, а помочь тебе его найти.",
    ],
    "session_end": [
        "На сегодня всё. Ты сделал больше, чем кажется.",
        "Хороший заход. Завтра будет ещё чуть проще — так это и работает.",
        "Молодец, что дошёл до конца. До встречи.",
    ],
}

# Fallback used when a caller asks for an unknown event — neutral and safe.
_FALLBACK = "Идём дальше — у тебя получается."


def variants(event: str) -> list[str]:
    """All phrasings for an event (empty list if the event is unknown)."""
    return list(VOICE.get(event, []))


def pick(event: str, seed: str | int | None = None) -> str:
    """Returns one line for an event.

    `seed` (e.g. a submission id or attempt count) makes the choice STABLE — the same seed
    always yields the same line, so a phrase doesn't flicker across re-renders of one attempt.
    With seed=None a deterministic-but-rotating default (the first variant) is returned; callers
    that want true randomness should pass an explicit seed.
    """
    options = VOICE.get(event)
    if not options:
        return _FALLBACK
    if seed is None:
        return options[0]
    digest = hashlib.md5(f"{event}:{seed}".encode("utf-8")).hexdigest()
    return options[int(digest[:8], 16) % len(options)]
