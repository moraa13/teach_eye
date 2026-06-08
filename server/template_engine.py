"""Parametric OGE task template engine.

Takes a TaskTemplate with template_json (schema_version "oge_template_v1") and
slot_values chosen by the teacher, renders the task text, computes the canonical
answer, and can emit a fully verified Task variant.

All heavy math lives in per-family *_handler functions at the bottom of this file.
The template_json contains only metadata needed for the UI (slot definitions, text
template, verify rules). Computation is always server-side.
"""

from __future__ import annotations

import hashlib
import json
import random
from typing import Any

# ---------------------------------------------------------------------------
# Word banks for task-1 (text-volume) category slot
# ---------------------------------------------------------------------------

# Each category spans several distinct word lengths so the constructor can build a list where every
# word has a unique length (a hard requirement for task 1 — otherwise the erased word is ambiguous).
WORD_BANKS: dict[str, list[str]] = {
    "животные": [
        "кот", "рысь", "зебра", "кролик", "носорог", "крокодил",  # 3,4,5,6,7,8
        "лев", "волк", "лиса", "лошадь", "пантера", "бегемот",
    ],
    "птицы": [
        "сыч", "сова", "грач", "голубь", "снегирь", "ласточка",  # 3,4,4,6,7,8
        "орёл", "утка", "синица", "воробей", "пингвин",
    ],
    "рыбы": [
        "сом", "окунь", "карась", "сельдь", "тунец", "горбуша",  # 3,5,6,6,5,7
        "щука", "лещ", "форель", "осётр", "камбала",
    ],
    "овощи": [
        "лук", "репа", "тыква", "морковь", "капуста", "баклажан",  # 3,4,5,7,7,8
        "перец", "свёкла", "чеснок", "кабачок", "редиска",
    ],
    "фрукты": [
        "инжир", "груша", "банан", "яблоко", "ананас", "апельсин",  # 5,5,5,6,6,8
        "киви", "слива", "лимон", "персик", "абрикос",
    ],
    "ягоды": [
        "ежевика", "малина", "вишня", "клюква", "смородина", "земляника",
        "арбуз", "калина", "брусника",
    ],
    "деревья": [
        "ель", "дуб", "ива", "клён", "берёза", "осина", "тополь", "лиственница",
        "сосна", "ольха", "рябина", "каштан",
    ],
    "цветы": [
        "мак", "роза", "пион", "ирис", "тюльпан", "ромашка", "гвоздика",
        "лилия", "астра", "нарцисс", "василёк",
    ],
    "города": [
        "Уфа", "Омск", "Пермь", "Казань", "Воронеж", "Краснодар",  # 3,4,5,6,7,9
        "Тула", "Сочи", "Самара", "Калуга", "Иркутск",
    ],
    "страны": [
        "Чад", "Перу", "Чили", "Кения", "Бельгия", "Австрия", "Аргентина",
        "Куба", "Индия", "Франция", "Норвегия",
    ],
    "реки": [
        "Обь", "Лена", "Волга", "Москва", "Амазонка", "Миссисипи",  # 3,4,5,6,8,9
        "Дон", "Урал", "Кубань", "Енисей", "Иртыш",
    ],
    "планеты": [
        "Марс", "Земля", "Венера", "Юпитер", "Меркурий", "Сатурн", "Уран", "Нептун",
    ],
    "металлы": [
        "цинк", "медь", "литий", "никель", "вольфрам", "алюминий",
        "железо", "олово", "свинец", "платина",
    ],
    "профессии": [
        "врач", "повар", "юрист", "пилот", "инженер", "строитель", "программист",
        "физик", "химик", "учитель", "историк",
    ],
}

# ---------------------------------------------------------------------------
# IP presets for task-7 (ip-restore)
# Each preset: valid_ip, fragments dict, correct answer order (letters)
# ---------------------------------------------------------------------------

IP_PRESETS: list[dict[str, Any]] = [
    {
        "label": "192.168.0.255",
        "valid_ip": "192.168.0.255",
        "fragments": {"А": "192.", "Б": "168.", "В": "0.", "Г": "255"},
        "answer_order": "АБВГ",
        "full_text": "192.168.0.255",
    },
    {
        "label": "127.0.0.1",
        "valid_ip": "127.0.0.1",
        "fragments": {"А": "127.", "Б": "0.", "В": "0.", "Г": "1"},
        "answer_order": "АБВГ",
        "full_text": "127.0.0.1",
    },
    {
        "label": "192.10.168.1",
        "valid_ip": "192.10.168.1",
        "fragments": {"А": "10.", "Б": "192.", "В": "1", "Г": "168."},
        "answer_order": "БГАВ",
        "full_text": "192.10.168.1",
    },
    {
        "label": "10.0.0.255",
        "valid_ip": "10.0.0.255",
        "fragments": {"А": "0.", "Б": "255", "В": "10.", "Г": "0."},
        "answer_order": "ВГАБ",
        "full_text": "10.0.0.255",
    },
    {
        "label": "172.16.254.1",
        "valid_ip": "172.16.254.1",
        "fragments": {"А": "172.", "Б": "254.", "В": "16.", "Г": "1"},
        "answer_order": "АВБГ",
        "full_text": "172.16.254.1",
    },
]

# ---------------------------------------------------------------------------
# Fano code presets for task-2 (decoding-fano)
# ---------------------------------------------------------------------------

FANO_PRESETS: list[dict[str, Any]] = [
    {
        "label": "Алфавит А,Б,В,Г — набор 1",
        "alphabet": ["А", "Б", "В", "Г"],
        "codes": {"А": "0", "Б": "10", "В": "110", "Г": "111"},
        "encoded_message": "010110111",
        "answer": "АБВГ",
        "direction": "decode",
    },
    {
        "label": "Алфавит А,Б,В,Г — набор 2",
        "alphabet": ["А", "Б", "В", "Г"],
        "codes": {"А": "11", "Б": "10", "В": "01", "Г": "00"},
        "encoded_message": "11100100",
        "answer": "АБВГ",
        "direction": "decode",
    },
    {
        "label": "Алфавит Д,Е,Ж,З — набор 1",
        "alphabet": ["Д", "Е", "Ж", "З"],
        "codes": {"Д": "0", "Е": "10", "Ж": "110", "З": "111"},
        "encoded_message": "010111110",
        "answer": "ДЕЖЖЗ",
        "direction": "decode",
    },
    {
        "label": "Алфавит Д,Е,Ж,З — набор 2",
        "alphabet": ["Д", "Е", "Ж", "З"],
        "codes": {"Д": "00", "Е": "01", "Ж": "10", "З": "11"},
        "encoded_message": "000110",
        "answer": "ДЕЖЕ",
        "direction": "decode",
    },
    {
        "label": "Алфавит А,Б,В,Г,Д — набор 1",
        "alphabet": ["А", "Б", "В", "Г", "Д"],
        "codes": {"А": "0", "Б": "10", "В": "110", "Г": "1110", "Д": "1111"},
        "encoded_message": "01011101111",
        "answer": "АБГД",
        "direction": "decode",
    },
]

# ---------------------------------------------------------------------------
# Logic expression presets for task-3
# ---------------------------------------------------------------------------

LOGIC_PRESETS: list[dict[str, Any]] = [
    {
        "label": "x > 20 И x < 35",
        "expression": "x > 20 И x < 35",
        "want": "наибольшее",
        "answer": "34",
        "want_key": "max",
    },
    {
        "label": "x >= 15 И x <= 30",
        "expression": "x >= 15 И x <= 30",
        "want": "наименьшее",
        "answer": "15",
        "want_key": "min",
    },
    {
        "label": "x > 100 И x < 200",
        "expression": "x > 100 И x < 200",
        "want": "наибольшее",
        "answer": "199",
        "want_key": "max",
    },
    {
        "label": "x >= 50 И x < 75",
        "expression": "x >= 50 И x < 75",
        "want": "наименьшее",
        "answer": "50",
        "want_key": "min",
    },
    {
        "label": "x > 7 И x <= 16",
        "expression": "x > 7 И x <= 16",
        "want": "наибольшее",
        "answer": "16",
        "want_key": "max",
    },
]

# ---------------------------------------------------------------------------
# Graph presets for task-4 (shortest-path-table)
# ---------------------------------------------------------------------------

GRAPH_PRESETS: list[dict[str, Any]] = [
    {
        "label": "Граф 5 городов — вариант А",
        "stem_extra": "По таблице дорог между городами А, Б, В, Г, Д найди кратчайший путь из А в Д.",
        "nodes": ["А", "Б", "В", "Г", "Д"],
        "edges": [["А","Б",2],["А","В",6],["Б","Г",3],["В","Г",1],["В","Д",5],["Г","Д",2]],
        "source": "А", "target": "Д",
        "answer": "7",
    },
    {
        "label": "Граф 5 городов — вариант Б",
        "stem_extra": "По таблице дорог между городами А, Б, В, Г, Д найди кратчайший путь из А в Д.",
        "nodes": ["А", "Б", "В", "Г", "Д"],
        "edges": [["А","Б",3],["А","В",1],["Б","Д",7],["В","Г",2],["Г","Д",3]],
        "source": "А", "target": "Д",
        "answer": "6",
    },
    {
        "label": "Граф 6 городов — вариант А",
        "stem_extra": "По таблице дорог между городами А,Б,В,Г,Д,Е найди кратчайший путь из А в Е.",
        "nodes": ["А","Б","В","Г","Д","Е"],
        "edges": [["А","Б",4],["А","В",2],["Б","Г",1],["В","Г",3],["В","Д",5],["Г","Е",3],["Д","Е",1]],
        "source": "А", "target": "Е",
        "answer": "8",
    },
]

# ---------------------------------------------------------------------------
# Executor presets for task-5 (formal-executor)
# ---------------------------------------------------------------------------

EXECUTOR_PRESETS: list[dict[str, Any]] = [
    {
        "label": "Исполнитель Сигма — +3 / ×2",
        "executor": "sigma",
        "ops": {"прибавь 3": "+3", "умножь на 2": "*2"},
        "program": ["прибавь 3", "умножь на 2", "прибавь 3"],
        "start": 2, "answer": "13",
    },
    {
        "label": "Исполнитель Сигма — +2 / ×3",
        "executor": "sigma",
        "ops": {"прибавь 2": "+2", "умножь на 3": "*3"},
        "program": ["умножь на 3", "прибавь 2", "умножь на 3"],
        "start": 1, "answer": "15",
    },
    {
        "label": "Исполнитель Сигма — +5 / ×2",
        "executor": "sigma",
        "ops": {"прибавь 5": "+5", "умножь на 2": "*2"},
        "program": ["прибавь 5", "умножь на 2", "прибавь 5"],
        "start": 3, "answer": "21",
    },
    {
        "label": "Исполнитель Удвой/Добавь1",
        "executor": "sigma",
        "ops": {"удвой": "*2", "прибавь 1": "+1"},
        "program": ["прибавь 1", "удвой", "прибавь 1", "удвой"],
        "start": 0, "answer": "6",
    },
]

# ---------------------------------------------------------------------------
# Program trace presets for task-6
# ---------------------------------------------------------------------------

TRACE_PRESETS: list[dict[str, Any]] = [
    {
        "label": "Числа 1..10, условие чётные",
        "condition_text": "число чётное",
        "values": list(range(1, 11)),
        "predicate": lambda x: x % 2 == 0,
        "answer": "5",
    },
    {
        "label": "Числа 1..20, условие кратно 3",
        "condition_text": "число кратно 3",
        "values": list(range(1, 21)),
        "predicate": lambda x: x % 3 == 0,
        "answer": "6",
    },
    {
        "label": "Числа 1..15, условие нечётные",
        "condition_text": "число нечётное",
        "values": list(range(1, 16)),
        "predicate": lambda x: x % 2 != 0,
        "answer": "8",
    },
    {
        "label": "Числа 5..15, условие > 10",
        "condition_text": "число больше 10",
        "values": list(range(5, 16)),
        "predicate": lambda x: x > 10,
        "answer": "5",
    },
]

# ---------------------------------------------------------------------------
# Search queries presets for task-8 (Euler circles)
# ---------------------------------------------------------------------------

SEARCH_PRESETS: list[dict[str, Any]] = [
    {
        "label": "Запросы А и Б — найти |A∩B|",
        "A": 40, "B": 30, "union": 60, "find": "|A∩B|",
        "answer": "10",
    },
    {
        "label": "Запросы А и Б — найти |A∪B|",
        "A": 25, "B": 35, "intersection": 10, "find": "|A∪B|",
        "answer": "50",
    },
    {
        "label": "Запросы А и Б — найти |B|",
        "A": 50, "union": 70, "intersection": 15, "find": "|B|",
        "answer": "35",
    },
    {
        "label": "Запросы А и Б — найти |A|",
        "B": 45, "union": 80, "intersection": 20, "find": "|A|",
        "answer": "55",
    },
]

# ---------------------------------------------------------------------------
# Path counting presets for task-9 (count paths in DAG)
# ---------------------------------------------------------------------------

PATH_PRESETS: list[dict[str, Any]] = [
    {
        "label": "Граф А→Д, 4 узла",
        "nodes": ["А","Б","В","Г","Д"],
        "edges": [["А","Б"],["А","В"],["Б","Г"],["В","Г"],["В","Д"],["Г","Д"]],
        "source": "А", "target": "Д",
        "answer": "3",
    },
    {
        "label": "Граф А→Е, 5 узлов",
        "nodes": ["А","Б","В","Г","Д","Е"],
        "edges": [["А","Б"],["А","В"],["Б","Г"],["В","Г"],["В","Д"],["Г","Е"],["Д","Е"]],
        "source": "А", "target": "Е",
        "answer": "4",
    },
    {
        "label": "Граф 1→6, числовые узлы",
        "nodes": ["1","2","3","4","5","6"],
        "edges": [["1","2"],["1","3"],["2","4"],["3","4"],["3","5"],["4","6"],["5","6"]],
        "source": "1", "target": "6",
        "answer": "4",
    },
]

# ---------------------------------------------------------------------------
# Helper utilities
# ---------------------------------------------------------------------------

def _make_word_list(category: str, erased_word: str) -> list[str]:
    """Returns 4 words from the category: 3 others + erased_word at seeded position."""
    bank = WORD_BANKS.get(category, [])
    others = sorted([w for w in bank if w.lower() != erased_word.lower()])[:3]
    if len(others) < 3:
        others = (others * 4)[:3]
    pos = int(hashlib.md5(erased_word.lower().encode()).hexdigest()[:4], 16) % 4
    result = list(others)
    result.insert(pos, erased_word)
    return result


def _compute_delta_bytes(erased_word: str, bits_per_char: int) -> int:
    """Delta bytes when erased_word + ', ' separator is removed from Unicode/8-bit text."""
    total_chars = len(erased_word) + 2  # word + ", " separator
    return total_chars * bits_per_char // 8


def _convert_number(n: int, from_base: int, to_base: int) -> str:
    if from_base != 10:
        n = int(str(n), from_base)
    if to_base == 2:
        return bin(n)[2:]
    if to_base == 8:
        return oct(n)[2:]
    if to_base == 16:
        return hex(n)[2:].upper()
    return str(n)


def _count_ones(n: int, from_base: int) -> int:
    if from_base != 10:
        n = int(str(n), from_base)
    return bin(n).count("1")


def _digit_sum(n: int, from_base: int, in_base: int) -> int:
    """Sum of digits of n (given in from_base) when written in in_base."""
    if from_base != 10:
        n = int(str(n), from_base)
    if in_base == 10:
        return sum(int(d) for d in str(n))
    digits = _convert_number(n, 10, in_base)
    return sum(int(d, in_base) for d in digits)


# ── Free-edit helpers for the code-table family (task 2) ──────────────────────

def _parse_codes(raw: Any) -> dict[str, str]:
    """Parses a codes map from a dict, JSON string, or 'А:0, Б:10' text into {LETTER: code}."""
    if isinstance(raw, dict):
        return {str(k).strip().upper(): str(v).strip() for k, v in raw.items() if str(k).strip()}
    if not raw:
        return {}
    text = str(raw).strip()
    if text.startswith("{"):
        try:
            d = json.loads(text)
            return {str(k).strip().upper(): str(v).strip() for k, v in d.items() if str(k).strip()}
        except (ValueError, TypeError):
            return {}
    out: dict[str, str] = {}
    for pair in text.replace(";", ",").replace("→", ":").split(","):
        if ":" not in pair:
            continue
        k, v = pair.split(":", 1)
        k = k.strip().upper()
        if k:
            out[k] = v.strip()
    return out


def _is_fano(codes: dict[str, str]) -> bool:
    """True if no code is a prefix of another (Fano / prefix-free) → unique decoding."""
    vals = [v for v in codes.values() if v]
    for i, a in enumerate(vals):
        for j, b in enumerate(vals):
            if i != j and b.startswith(a):
                return False
    return True


def _encode_word(codes: dict[str, str], word: str) -> str:
    """Concatenates the code of each letter of word; unknown letters contribute nothing."""
    return "".join(codes.get(ch.upper(), "") for ch in (word or ""))


def _decode_message(codes: dict[str, str], message: str) -> str:
    """Greedy prefix decode (correct when codes are Fano). Best-effort on mismatch."""
    rev = {v: k for k, v in codes.items() if v}
    out: list[str] = []
    buf = ""
    for bit in (message or ""):
        buf += bit
        if buf in rev:
            out.append(rev[buf])
            buf = ""
    return "".join(out)


# ── Generic free-edit helpers (tasks 3-9) ─────────────────────────────────────

def _loadj(raw: Any, default: Any) -> Any:
    """Parses a JSON string slot value into a list/dict; passes through if already parsed."""
    if isinstance(raw, (list, dict)):
        return raw
    if not raw:
        return default
    try:
        return json.loads(raw)
    except (ValueError, TypeError):
        return default


_CMP_OPS = {
    ">": lambda a, b: a > b, ">=": lambda a, b: a >= b, "≥": lambda a, b: a >= b,
    "<": lambda a, b: a < b, "<=": lambda a, b: a <= b, "≤": lambda a, b: a <= b,
    "=": lambda a, b: a == b, "==": lambda a, b: a == b,
    "!=": lambda a, b: a != b, "≠": lambda a, b: a != b,
}


def _cmp(value: Any, op: str, target: Any) -> bool:
    fn = _CMP_OPS.get(str(op))
    if not fn:
        return False
    try:
        return bool(fn(int(value), int(target)))
    except (ValueError, TypeError):
        return False


def _eval_terms(terms: list, joins: list, varmap: dict) -> bool:
    """Evaluates conditions (each {var, op, value, neg}) joined by И/ИЛИ with И > ИЛИ precedence."""
    if not terms:
        return False
    vals = []
    for t in terms:
        v = varmap.get(t.get("var", "x"), 0)
        r = _cmp(v, t.get("op", ">"), t.get("value", 0))
        if t.get("neg"):
            r = not r
        vals.append(r)
    groups = [[vals[0]]]
    for i, j in enumerate(joins):
        if str(j).strip().upper() in ("ИЛИ", "OR", "|"):
            groups.append([vals[i + 1]])
        else:
            groups[-1].append(vals[i + 1])
    return any(all(g) for g in groups)


def _terms_text(terms: list, joins: list, default_var: str = "x") -> str:
    """Human-readable expression like 'x >= 50 И x < 75'."""
    parts = []
    for i, t in enumerate(terms):
        var = t.get("var", default_var)
        piece = f"{var} {t.get('op', '>')} {t.get('value', 0)}"
        if t.get("neg"):
            piece = f"НЕ ({piece})"
        parts.append(piece)
        if i < len(joins):
            parts.append(str(joins[i]))
    return " ".join(parts)


def _dijkstra(nodes: list, edges: list, source: str, target: str) -> int | None:
    """Shortest path length on an undirected weighted graph. edges = [[u, v, w], ...]."""
    import heapq
    adj: dict[str, list] = {n: [] for n in nodes}
    for e in edges:
        if len(e) < 3:
            continue
        u, v, w = str(e[0]), str(e[1]), e[2]
        try:
            w = int(w)
        except (ValueError, TypeError):
            continue
        adj.setdefault(u, []).append((v, w))
        adj.setdefault(v, []).append((u, w))
    dist = {n: float("inf") for n in adj}
    dist[source] = 0
    pq = [(0, source)]
    while pq:
        d, u = heapq.heappop(pq)
        if d > dist.get(u, float("inf")):
            continue
        for v, w in adj.get(u, []):
            if d + w < dist.get(v, float("inf")):
                dist[v] = d + w
                heapq.heappush(pq, (d + w, v))
    result = dist.get(target, float("inf"))
    return None if result == float("inf") else int(result)


def _count_paths(nodes: list, edges: list, source: str, target: str) -> int:
    """Counts distinct directed paths source→target in a DAG. edges = [[u, v], ...]."""
    adj: dict[str, list] = {}
    for e in edges:
        if len(e) < 2:
            continue
        adj.setdefault(str(e[0]), []).append(str(e[1]))
    memo: dict[str, int] = {}

    def dfs(node: str) -> int:
        if node == target:
            return 1
        if node in memo:
            return memo[node]
        total = sum(dfs(n) for n in adj.get(node, []))
        memo[node] = total
        return total

    return dfs(str(source))


# ---------------------------------------------------------------------------
# Per-family slot resolvers and answer computers
# ---------------------------------------------------------------------------

def _resolve_text_volume(slots: dict) -> dict:
    """Computes derived slots for task-1 (text-volume).

    Free-edit: a teacher-typed `word_list` wins; otherwise the list is built from the category bank
    (preset/quick-start). `erased_word` is the answer; `delta_bytes` is computed from its length.
    """
    enc_map = {"Windows-1251": 8, "KOI8-R": 8, "Unicode": 16}
    encoding = slots.get("encoding", "Unicode")
    bits = enc_map.get(encoding, 16)
    erased_word = (slots.get("erased_word") or "").strip()

    free_list = (slots.get("word_list") or "").strip()
    if free_list:
        words = [w.strip() for w in free_list.replace(";", ",").split(",") if w.strip()]
    else:
        category = slots.get("category", "животные")
        words = _make_word_list(category, erased_word)
    if erased_word and erased_word not in words:
        words = words + [erased_word]

    delta = _compute_delta_bytes(erased_word, bits) if erased_word else 0
    return {
        **slots,
        "bits_per_char": str(bits),
        "delta_bytes": str(delta),
        "word_list": ", ".join(words),
        "encoding_label": encoding,
        "_words": words,
    }


def _answer_text_volume(resolved: dict) -> str:
    return resolved.get("erased_word", "")


_ORDER_LETTERS = "АБВГДЕЖЗИКЛМНОП"


def _resolve_ip_restore(slots: dict) -> dict:
    """Task 7 — free-edit: teacher gives fragments in correct order; engine labels a shuffled display.

    Letters are assigned to a deterministically-shuffled arrangement; the answer is the letter
    sequence that restores the correct order (so the student reorders the labelled fragments).
    """
    raw = (slots.get("fragments") or "").strip()
    if raw:
        frags = [f.strip() for f in raw.replace(";", ",").split(",") if f.strip()]
        n = len(frags)
        letters = _ORDER_LETTERS[:n]
        rnd = random.Random(int(hashlib.md5(raw.encode("utf-8")).hexdigest()[:8], 16))
        order = list(range(n))
        rnd.shuffle(order)
        display = {letters[i]: frags[order[i]] for i in range(n)}   # label → fragment (shuffled)
        place = {order[i]: i for i in range(n)}                      # correct-index → display-index
        answer = "".join(letters[place[k]] for k in range(n))       # labels in correct order
        frag_lines = "  ".join(f"{k}) {v}" for k, v in display.items())
        return {
            **slots,
            "_display": display,
            "_answer": answer,
            "fragments_display": frag_lines,
            "full_text": "".join(frags),
        }

    # preset / legacy fallback
    preset_label = slots.get("ip_preset", IP_PRESETS[0]["label"])
    preset = next((p for p in IP_PRESETS if p["label"] == preset_label), IP_PRESETS[0])
    frags = preset["fragments"]
    frag_lines = "  ".join(f"{k}: «{v}»" for k, v in frags.items())
    return {
        **slots,
        "_display": dict(frags),
        "_answer": preset.get("answer_order", "АБВГ"),
        "fragments_display": frag_lines,
        "valid_ip": preset["valid_ip"],
    }


def _answer_ip_restore(resolved: dict) -> str:
    return resolved.get("_answer", "")


def _resolve_number_systems(slots: dict) -> dict:
    base_map = {"двоичную": 2, "восьмеричную": 8, "десятичную": 10, "шестнадцатеричную": 16}
    from_label = slots.get("from_base", "десятичную")
    to_label = slots.get("to_base", "двоичную")
    op = slots.get("op", "перевести")
    from_base = base_map.get(from_label, 10)
    to_base = base_map.get(to_label, 2)
    try:
        n = int(str(slots.get("number", "10")))
    except ValueError:
        n = 10
    if op == "перевести":
        answer = _convert_number(n, from_base, to_base)
    elif op == "подсчитать единицы":
        answer = str(_count_ones(n, from_base))
    elif op == "сумма цифр":
        answer = str(_digit_sum(n, from_base, from_base))
    else:
        answer = _convert_number(n, from_base, to_base)
    return {**slots, "_computed_answer": answer, "from_base": from_label, "to_base": to_label}


def _answer_number_systems(resolved: dict) -> str:
    return resolved.get("_computed_answer", "0")


def _resolve_fano(slots: dict) -> dict:
    """Resolves task-2 (decoding-fano), free-edit with direction.

    Free-edit: a teacher-typed `codes` map + `word` + `direction` win. "decode" authors backwards —
    the engine encodes the word into the message the student will decode (answer = the word). "encode"
    asks the student to produce the bit string (answer = the bits). Falls back to a preset otherwise.
    """
    codes = _parse_codes(slots.get("codes") or slots.get("codes_json"))
    word = (slots.get("word") or "").strip().upper()
    direction = (slots.get("direction") or "decode").strip().lower()

    if not codes:  # preset / quick-start fallback (legacy behaviour)
        label = slots.get("fano_preset", FANO_PRESETS[0]["label"])
        preset = next((p for p in FANO_PRESETS if p["label"] == label), FANO_PRESETS[0])
        codes = preset["codes"]
        word = preset.get("answer", "")
        direction = preset.get("direction", "decode")

    # Whether to present (and validate) this as a Fano / prefix-free code — not every task is.
    fano_flag = str(slots.get("fano", "да")).strip().lower() not in ("нет", "no", "false", "0", "off")
    fano_note = ", удовлетворяющий условию Фано" if fano_flag else ""

    fano_ok = _is_fano(codes)
    if direction == "encode":
        message = ""              # student builds the bit string
        answer = _encode_word(codes, word)
    else:                          # decode (authoring backwards)
        message = _encode_word(codes, word)
        answer = word

    codes_display = "  ".join(f"{k} → {v}" for k, v in codes.items())
    return {
        **slots,
        "_codes": codes,
        "_answer": answer,
        "_direction": direction,
        "_fano_ok": fano_ok if fano_flag else True,
        "word": word,
        "codes_display": codes_display,
        "encoded_message": message,
        "fano_note": fano_note,
    }


def _answer_fano(resolved: dict) -> str:
    return resolved.get("_answer", "")


def _resolve_logic(slots: dict) -> dict:
    """Task 3 — free-edit: conditions on x joined by И/ИЛИ/НЕ; answer is the smallest/largest x."""
    expr = _loadj(slots.get("expr_json"), None)
    if expr and expr.get("terms"):
        terms = expr["terms"]
        joins = expr.get("joins", [])
        want = expr.get("want", "max")
        values = [int(t.get("value", 0)) for t in terms] or [0]
        lo, hi = min(values) - 5, max(values) + 5
        trues = [x for x in range(lo, hi + 1) if _eval_terms(terms, joins, {"x": x})]
        answer = "" if not trues else str(max(trues) if want == "max" else min(trues))
        return {
            **slots,
            "_answer": answer,
            "_range": [lo, hi],
            "expression": _terms_text(terms, joins, "x"),
            "want": "наибольшее" if want == "max" else "наименьшее",
        }

    # preset / legacy fallback
    label = slots.get("logic_preset", LOGIC_PRESETS[0]["label"])
    preset = next((p for p in LOGIC_PRESETS if p["label"] == label), LOGIC_PRESETS[0])
    return {**slots, "_answer": preset["answer"], "expression": preset["expression"], "want": preset["want"]}


def _answer_logic(resolved: dict) -> str:
    return resolved.get("_answer", "")


def _resolve_graph(slots: dict) -> dict:
    """Task 4 — free-edit: shortest path on an undirected weighted graph (Dijkstra)."""
    cfg = _loadj(slots.get("graph_json"), None)
    if cfg and cfg.get("nodes"):
        nodes = cfg["nodes"]
        source = cfg.get("source") or (nodes[0] if nodes else "")
        target = cfg.get("target") or (nodes[-1] if nodes else "")
        d = _dijkstra(nodes, cfg.get("edges", []), source, target)
        return {**slots, "_graph": cfg, "_answer": "" if d is None else str(d), "source": source, "target": target}

    label = slots.get("graph_preset", GRAPH_PRESETS[0]["label"])
    preset = next((p for p in GRAPH_PRESETS if p["label"] == label), GRAPH_PRESETS[0])
    return {
        **slots,
        "_graph": {"nodes": preset["nodes"], "edges": preset["edges"], "source": preset["source"], "target": preset["target"]},
        "_answer": preset.get("answer", ""),
        "stem_extra": preset.get("stem_extra", ""),
        "source": preset["source"],
        "target": preset["target"],
    }


def _answer_graph(resolved: dict) -> str:
    return resolved.get("_answer", "")


def _apply_op(value: int, op: str) -> int:
    """Applies an op token to value.

    Arithmetic: '+3', '-2', '*2', '/4'. Specials: 'sqr' (square), 'del_last' (drop last digit),
    'del:D' (erase every digit D).
    """
    op = str(op).strip()
    low = op.lower()
    if low in ("sqr", "^2", "²"):
        return value * value
    if low in ("del_last", "del-last"):
        return value // 10
    if low.startswith("del:"):
        d = low[4:].strip()
        s = "".join(ch for ch in str(value) if ch != d)
        try:
            return int(s) if s else 0
        except ValueError:
            return 0
    if len(op) < 2:
        return value
    sign = op[0]
    try:
        n = int(op[1:])
    except ValueError:
        return value
    if sign == "+":
        return value + n
    if sign == "-":
        return value - n
    if sign in ("*", "×", "x", "х"):
        return value * n
    if sign in ("/", "÷"):
        return value // n if n else value
    return value


def _resolve_executor(slots: dict) -> dict:
    """Task 5 — free-edit: two operations + a program (sequence of 1/2); answer is the result value."""
    cfg = _loadj(slots.get("exec_json"), None)
    if cfg:
        start = _ni(cfg.get("start")) or 0
        op1 = cfg.get("op1", "+1")
        op2 = cfg.get("op2", "*2")
        program = str(cfg.get("program", ""))
        val = start
        for ch in program:
            if ch == "1":
                val = _apply_op(val, op1)
            elif ch == "2":
                val = _apply_op(val, op2)
        return {
            **slots, "_exec": cfg, "_answer": str(val),
            "start": str(start), "op1": op1, "op2": op2, "target": str(val), "program": program,
        }

    label = slots.get("executor_preset", EXECUTOR_PRESETS[0]["label"])
    preset = next((p for p in EXECUTOR_PRESETS if p["label"] == label), EXECUTOR_PRESETS[0])
    return {**slots, "_answer": preset.get("answer", ""), "start": str(preset["start"])}


def _answer_executor(resolved: dict) -> str:
    return resolved.get("_answer", "")


def _parse_pairs(raw: Any) -> list[tuple[int, int]]:
    """Parses '5,15; 12,3; 7 7' into [(5,15),(12,3),(7,7)]."""
    out = []
    for chunk in str(raw or "").replace(";", "\n").split("\n"):
        nums = [n for n in chunk.replace(",", " ").split() if n.strip()]
        if len(nums) >= 2:
            try:
                out.append((int(nums[0]), int(nums[1])))
            except ValueError:
                pass
    return out


def _terms_python(terms: list, joins: list) -> str:
    """Renders the condition as a Python boolean expression (for the student-facing program)."""
    pymap = {"=": "==", "≠": "!=", "≥": ">=", "≤": "<="}
    parts = []
    for i, t in enumerate(terms):
        var = t.get("var", "s")
        op = pymap.get(t.get("op", ">"), t.get("op", ">"))
        piece = f"{var} {op} {t.get('value', 0)}"
        if t.get("neg"):
            piece = f"not ({piece})"
        parts.append(piece)
        if i < len(joins):
            parts.append("and" if str(joins[i]).strip().upper() in ("И", "AND") else "or")
    return " ".join(parts)


def _resolve_trace(slots: dict) -> dict:
    """Task 6 — two modes: count YES over (s,t) pairs, or find the threshold A giving exactly N YES."""
    tj = _loadj(slots.get("trace_json"), None) or _loadj(slots.get("cond_json"), None)
    # cond_json (legacy) has no "mode"; treat it as count.
    if tj and (tj.get("terms") or tj.get("mode")):
        pairs = _parse_pairs(tj.get("pairs") if "pairs" in tj else slots.get("pairs"))
        disp = "; ".join(f"({s}, {t})" for s, t in pairs)

        if tj.get("mode") == "find":
            var = tj.get("var", "s")
            op = tj.get("op", ">")
            tc = int(tj.get("target_count", 0) or 0)
            want = tj.get("want", "max")
            vals = [s if var == "s" else t for (s, t) in pairs] or [0]
            good = [A for A in range(min(vals) - 2, max(vals) + 3)
                    if sum(1 for (s, t) in pairs if _cmp(s if var == "s" else t, op, A)) == tc]
            ans = "" if not good else str(max(good) if want == "max" else min(good))
            want_word = "наибольшем" if want == "max" else "наименьшем"
            task_text = (
                f"Программа печатает «ДА», если {var} {op} A.\n"
                f"Пары (s, t): {disp}\n"
                f"При каком {want_word} целом A ровно {tc} пар(ы) напечатают «ДА»?"
            )
            return {**slots, "_answer": ans, "_mode": "find", "python_cond": f"{var} {op} A",
                    "pairs_display": disp, "task_text": task_text}

        terms, joins = tj.get("terms", []), tj.get("joins", [])
        cnt = sum(1 for (s, t) in pairs if _eval_terms(terms, joins, {"s": s, "t": t}))
        cond_text = _terms_text(terms, joins, "s")
        task_text = (
            f"Программа печатает «ДА», если {cond_text}.\n"
            f"Пары (s, t): {disp}\n"
            f"Для скольких пар напечатается «ДА»?"
        )
        return {**slots, "_answer": str(cnt), "_mode": "count", "_pairs": pairs,
                "condition_text": cond_text, "python_cond": _terms_python(terms, joins),
                "pairs_display": disp, "task_text": task_text}

    label = slots.get("trace_preset", TRACE_PRESETS[0]["label"])
    preset = next((p for p in TRACE_PRESETS if p["label"] == label), TRACE_PRESETS[0])
    return {**slots, "_answer": preset.get("answer", "0"), "condition_text": preset["condition_text"]}


def _answer_trace(resolved: dict) -> str:
    preset = _TRACE_PRESET_LOOKUP.get(
        _get_trace_label({}),
        TRACE_PRESETS[0],
    )
    return preset.get("answer", "0")


def _get_trace_label(slots: dict) -> str:
    return slots.get("trace_preset", TRACE_PRESETS[0]["label"])


_TRACE_PRESET_LOOKUP = {p["label"]: p for p in TRACE_PRESETS}


def _answer_trace_v2(resolved: dict) -> str:
    return resolved.get("_answer", "0")


def _ni(x: Any) -> int | None:
    """Parse an int, or None if blank/invalid."""
    try:
        return int(str(x).strip())
    except (ValueError, TypeError, AttributeError):
        return None


_EULER3_COEF = {"u": 1, "a": -1, "b": -1, "c": -1, "ab": 1, "ac": 1, "bc": 1, "abc": -1}


def _solve3(q: dict, find: str) -> int | None:
    """3-set inclusion-exclusion: |A∪B∪C| = Σsingles − Σpairs + triple. Solves the one missing value.

    The triple is inferred as 0 when any pair is 0 (a common ОГЭ shortcut: A∩B∩C ⊆ A∩B).
    """
    vals = {k: _ni(q.get(k)) for k in _EULER3_COEF}
    if vals["abc"] is None and find != "abc" and any(vals[p] == 0 for p in ("ab", "ac", "bc")):
        vals["abc"] = 0
    if any(vals[k] is None for k in _EULER3_COEF if k != find):
        return None
    s = sum(_EULER3_COEF[k] * vals[k] for k in _EULER3_COEF if k != find)
    x = -s / _EULER3_COEF[find]
    return int(x) if x == int(x) else None


def _resolve_search(slots: dict) -> dict:
    """Task 8 — free-edit inclusion-exclusion. 2-set: {word_a, word_b, a, b, union, inter, find}.
    3-set (mode "3"): {words[3], a, b, c, ab, ac, bc, abc, u, find}. `find` names the unknown.
    """
    cfg = _loadj(slots.get("euler_json"), None)
    if cfg and str(cfg.get("mode")) == "3":
        ans = _solve3(cfg, cfg.get("find", "bc"))
        return {**slots, "_answer": "" if ans is None else str(ans), "_euler": cfg}
    if cfg:
        find = (cfg.get("find") or "b")
        a, b, u, i = _ni(cfg.get("a")), _ni(cfg.get("b")), _ni(cfg.get("union")), _ni(cfg.get("inter"))
        ans = None
        if find == "union" and None not in (a, b, i):
            ans = a + b - i
        elif find == "a" and None not in (b, u, i):
            ans = u - b + i
        elif find == "b" and None not in (a, u, i):
            ans = u - a + i
        elif find == "inter" and None not in (a, b, u):
            ans = a + b - u
        return {**slots, "_answer": "" if ans is None else str(ans), "_euler": cfg}

    # preset / legacy fallback
    label = slots.get("search_preset", SEARCH_PRESETS[0]["label"])
    preset = next((p for p in SEARCH_PRESETS if p["label"] == label), SEARCH_PRESETS[0])
    return {**slots, "_answer": preset.get("answer", "0")}


def _answer_search(resolved: dict) -> str:
    return resolved.get("_answer", "0")


def _resolve_paths(slots: dict) -> dict:
    """Task 9 — free-edit: count distinct directed paths source→target in a DAG."""
    cfg = _loadj(slots.get("graph_json"), None)
    if cfg and cfg.get("nodes"):
        nodes = cfg["nodes"]
        source = cfg.get("source") or (nodes[0] if nodes else "")
        target = cfg.get("target") or (nodes[-1] if nodes else "")
        cnt = _count_paths(nodes, cfg.get("edges", []), source, target)
        return {**slots, "_graph": cfg, "_answer": str(cnt), "source": source, "target": target}

    label = slots.get("path_preset", PATH_PRESETS[0]["label"])
    preset = next((p for p in PATH_PRESETS if p["label"] == label), PATH_PRESETS[0])
    return {
        **slots,
        "_graph": {"nodes": preset["nodes"], "edges": preset["edges"], "source": preset["source"], "target": preset["target"]},
        "_answer": preset.get("answer", "0"),
        "source": preset["source"],
        "target": preset["target"],
    }


def _answer_paths(resolved: dict) -> str:
    return resolved.get("_answer", "0")


# ---------------------------------------------------------------------------
# Dispatch tables
# ---------------------------------------------------------------------------

_RESOLVERS = {
    "text-volume":         _resolve_text_volume,
    "ip-restore":          _resolve_ip_restore,
    "number-systems":      _resolve_number_systems,
    "decoding-fano":       _resolve_fano,
    "logic-expr":          _resolve_logic,
    "shortest-path-table": _resolve_graph,
    "formal-executor":     _resolve_executor,
    "program-trace":       _resolve_trace,
    "search-queries":      _resolve_search,
    "count-paths":         _resolve_paths,
}

_ANSWER_COMPUTERS = {
    "text-volume":         _answer_text_volume,
    "ip-restore":          _answer_ip_restore,
    "number-systems":      _answer_number_systems,
    "decoding-fano":       _answer_fano,
    "logic-expr":          _answer_logic,
    "shortest-path-table": _answer_graph,
    "formal-executor":     _answer_executor,
    "program-trace":       _answer_trace_v2,
    "search-queries":      _answer_search,
    "count-paths":         _answer_paths,
}

# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

def validate_slots(template_json: dict, slot_values: dict) -> list[str]:
    """Validates slot values against slot definitions. Returns list of error messages."""
    errors = []
    slots = template_json.get("slots", [])
    for slot in slots:
        slot_id = slot.get("id", "")
        slot_type = slot.get("type", "")
        value = slot_values.get(slot_id)

        if value is None or value == "":
            continue

        if slot_type == "enum":
            options = slot.get("options", [])
            if value not in options:
                errors.append(f"Slot '{slot_id}': value must be one of {options}")

        elif slot_type == "int":
            range_val = slot.get("range")
            if range_val and len(range_val) == 2:
                try:
                    int_val = int(value)
                    if int_val < range_val[0] or int_val > range_val[1]:
                        errors.append(f"Slot '{slot_id}': value must be between {range_val[0]} and {range_val[1]}")
                except (ValueError, TypeError):
                    errors.append(f"Slot '{slot_id}': value must be an integer")

    return errors


def resolve_slots(template_json: dict, slot_values: dict) -> dict:
    """Returns fully-resolved slot dict (user values + computed derived values)."""
    family = template_json.get("task_family", "")
    resolver = _RESOLVERS.get(family)
    if resolver:
        return resolver(dict(slot_values))
    return dict(slot_values)


class _SafeDict(dict):
    """Format mapping that yields '' for missing keys, so an unset slot never blanks the whole stem."""

    def __missing__(self, key: str) -> str:
        return ""


def render_text(template: str, resolved: dict) -> str:
    """Substitutes {slot_id} placeholders in any text; missing slots become ''."""
    safe = _SafeDict({k: v for k, v in resolved.items() if not k.startswith("_")})
    try:
        return str(template or "").format_map(safe)
    except (ValueError, IndexError):
        return str(template or "")


def render_stem(template_json: dict, resolved: dict) -> str:
    """Renders the stem text, substituting {slot_id} placeholders; missing slots become ''."""
    return render_text(template_json.get("stem_template", ""), resolved)


def compute_answer(template_json: dict, resolved: dict) -> str:
    """Returns the canonical answer string for the resolved slot values."""
    family = template_json.get("task_family", "")
    computer = _ANSWER_COMPUTERS.get(family)
    if computer:
        return computer(resolved)
    return ""


def _content_hash(stem: str, answer: str) -> str:
    raw = f"{stem}|||{answer}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()[:16]


def preview(template_json: dict, slot_values: dict, extra_text: str = "") -> dict:
    """Renders the task without saving — safe to call repeatedly for live preview.

    Returns stem, question, extra_text, answer_format, resolved_slots (no answer).
    """
    resolved = resolve_slots(template_json, slot_values)
    stem = render_stem(template_json, resolved)
    question = render_text(template_json.get("question", ""), resolved)
    answer_format = template_json.get("answer_format", "")
    safe_slots = {k: v for k, v in resolved.items() if not k.startswith("_")}
    return {
        "stem": stem,
        "question": question,
        "extra_text": extra_text,
        "answer_format": answer_format,
        "resolved_slots": safe_slots,
    }


def generate_variant(
    db: Any,
    template: Any,  # TaskTemplate ORM object
    slot_values: dict,
    extra_text: str = "",
) -> Any:  # Task ORM object
    """Creates and persists a Task variant from a template + slot values.

    Idempotent by content_hash — if the same variant already exists (published),
    returns the existing Task rather than creating a duplicate.
    """
    from server.models import Task, TaskTopic, TaskTopicLink
    from server.lesson_mode import dump_json

    tj = json.loads(template.template_json or "{}")
    resolved = resolve_slots(tj, slot_values)
    stem = render_stem(tj, resolved)
    answer = compute_answer(tj, resolved)
    question = render_text(tj.get("question", ""), resolved)
    answer_format = tj.get("answer_format", "")

    full_stem = stem + ("\n\n" + extra_text if extra_text.strip() else "")

    av = tj.get("answer_verify", {})
    verify_kind = av.get("verify_kind", "exact")
    verify_meta = av.get("verify_meta", {"casefold": True})

    # Hash the full configuration, not just the visible stem — otherwise two different tables/graphs
    # that share the same source/target/answer collide and the idempotency check returns the wrong task.
    seed = json.dumps(slot_values, ensure_ascii=False, sort_keys=True)
    chash = _content_hash(full_stem + "||" + seed, answer)

    # Idempotency: return existing published task with same hash
    existing = (
        db.query(Task)
        .filter(Task.content_hash == chash, Task.bank_status == "published")
        .first()
    )
    if existing:
        return existing

    spec = {
        "schema_version": "oge_agent_spec_v1",
        "exam_track": "OGE",
        "task_family": tj.get("task_family", ""),
        "stem": full_stem,
        "question": question,
        "answer_format": answer_format,
        "requires_attachments": False,
        "payload": {
            "slot_values": {k: v for k, v in slot_values.items()},
            "extra_text": extra_text,
        },
    }

    task = Task(
        title=f"ОГЭ №{template.oge_task_number} — {template.title}",
        oge_task_number=template.oge_task_number,
        difficulty=template.difficulty or "easy",
        answer_format=answer_format,
        canonical_answer=answer,
        verify_kind=verify_kind,
        verify_meta_json=dump_json(verify_meta),
        bank_status="published",
        template_id=template.id,
        variant_seed=json.dumps(slot_values, ensure_ascii=False, sort_keys=True),
        content_hash=chash,
        task_spec_json=dump_json(spec),
        task_spec_version="oge_agent_spec_v1",
        task_spec_status="ok",
    )
    db.add(task)
    db.flush()

    # Link to template's base topic if set
    if template.base_topic_id:
        db.add(TaskTopicLink(task_id=task.id, topic_id=template.base_topic_id, is_primary=True))

    return task
