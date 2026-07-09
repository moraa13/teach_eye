# [VIBE-CONTEXT]
# Role: Bridge between the task bank and Lesson Mode — turns a bank Task into a lesson widget the
#        runtime already understands, and grades a student's answer server-side.
# State: Session 19 — Phase 1. MVP carrier is the `short_answer` widget (covers 9/10 part-1 tasks).
#        Structured renderers (multiple_choice, graphs, …) and template variant generation land in
#        later phases; this module is the seam they will plug into.
# Why: A bank task must be droppable into a lesson with one call, and grading must honour the hard
#      product rule — NEVER send the canonical answer to the student. So the client-facing config is
#      answer-free and grading happens here against shared/task_verify.

from __future__ import annotations

from typing import Any

from server import template_engine
from server.ingestion.pipeline import compute_content_hash
from server.lesson_mode import dump_json, load_json
from server.models import Task
from shared.task_verify import check_answer


# ── Freeform task creation (shared by /bank/tasks/freeform and seed_materials) ─
# Kept here so the endpoint and the seed agree on what a "freeform" task row looks like —
# they used to drift (the seed hand-rolled an almost-identical Task object).

def create_freeform_task(
    db,
    *,
    title: str,
    stem_html: str,
    answer: str,
    answer_type: str = "short",
    widget_type: str = "freeform_short",
    widget_config: dict | None = None,
    oge_task_number: int | None = None,
    difficulty: str = "easy",
    task_source: str = "freeform",
) -> Task:
    """Creates (or reuses) a published Task carrying free rich-text content.

    Idempotency: keyed by Task.content_hash (sha256 of normalized stem + answer). Two callers asking
    for the same content get the same row — so re-running the materials seed never duplicates the
    task bank.
    """
    spec = {
        "stem_html": stem_html,
        "answer_type": answer_type,
        "canonical_answer": answer,
        "widget_config": widget_config or {},
    }
    content_hash = compute_content_hash(stem_html, answer)
    existing = db.query(Task).filter(Task.content_hash == content_hash).first()
    if existing:
        return existing
    task = Task(
        title=title,
        oge_task_number=oge_task_number,
        difficulty=difficulty,
        task_spec_json=dump_json(spec),
        answer_format=answer_type,
        canonical_answer=answer,
        verify_kind="exact" if answer_type == "short" else "none",
        bank_status="published",
        task_source=task_source,
        content_hash=content_hash,
    )
    db.add(task)
    db.flush()
    return task


def load_freeform_task(task: Task) -> dict:
    """Reverses create_freeform_task — pulls the fields the editor needs to prefill."""
    spec = load_json(task.task_spec_json, {}) or {}
    return {
        "id": task.id,
        "title": task.title or "",
        "oge_task_number": task.oge_task_number,
        "difficulty": task.difficulty or "easy",
        "stem_html": spec.get("stem_html") or "",
        "answer_type": spec.get("answer_type") or task.answer_format or "short",
        "answer": spec.get("canonical_answer") or task.canonical_answer or "",
        "widget_config": spec.get("widget_config") or {},
    }


def update_freeform_task(
    db,
    task: Task,
    *,
    title: str,
    stem_html: str,
    answer: str,
    answer_type: str,
    widget_config: dict | None = None,
    oge_task_number: int | None = None,
    difficulty: str = "easy",
) -> Task:
    """Updates an existing freeform task in place. Mirrors create_freeform_task's spec shape."""
    spec = {
        "stem_html": stem_html,
        "answer_type": answer_type,
        "canonical_answer": answer,
        "widget_config": widget_config or {},
    }
    task.title = title
    task.oge_task_number = oge_task_number
    task.difficulty = difficulty
    task.task_spec_json = dump_json(spec)
    task.answer_format = answer_type
    task.canonical_answer = answer
    task.verify_kind = "exact" if answer_type == "short" else "none"
    task.content_hash = compute_content_hash(stem_html, answer)
    db.flush()
    return task


# Reward (in tenths of a star) suggested per difficulty when a task doesn't carry its own.
_DIFFICULTY_REWARD_TENTHS = {"easy": 2, "medium": 3, "hard": 4}
_DEFAULT_REWARD_TENTHS = 2

# The MVP widget type that carries free short answers (text/number). Net-new on the runtime side;
# its config contract is defined here. It is SERVER-GRADED — config never contains the answer.
SHORT_ANSWER_WIDGET = "short_answer"


def reward_tenths_for(task: Task) -> int:
    """Suggested star reward for a task, derived from its difficulty."""
    return _DIFFICULTY_REWARD_TENTHS.get((task.difficulty or "").lower(), _DEFAULT_REWARD_TENTHS)


def _student_prompt(task: Task) -> str:
    """Builds the text shown to the student from the task spec, never leaking the answer.

    Prefers the structured spec's stem + question; falls back to the title. The teacher's analysis
    (ai_analysis) and any solution data are intentionally excluded — those could seed hints in the
    future, but must never be dumped wholesale into what the student sees.
    """
    spec = load_json(task.task_spec_json, {}) or {}
    stem = (spec.get("stem") or "").strip()
    question = (spec.get("question") or "").strip()
    parts = [p for p in (stem, question) if p]
    if parts:
        return "\n\n".join(parts)
    # Freeform / scraped tasks (e.g. КЕГЭ) keep their content as rich HTML in stem_html — the widget
    # has a separate field for that. Here we just need *some* non-empty prompt for legacy callers.
    if (spec.get("stem_html") or "").strip():
        return ""
    return (task.title or "Задание").strip()


# ── Structured interactive widgets (Session 21) ──────────────────────────────
# Each is server-graded: the config carries only what the widget needs to RENDER, never the
# canonical answer. The student's manipulation produces an answer string graded by grade_task_answer.
WIDGET_TEXT_VOLUME = "text_volume_pick"
WIDGET_CODE_TABLE = "code_table"
WIDGET_BINARY_GAME = "binary_game"
WIDGET_LOGIC_PICK = "logic_pick"
WIDGET_ORDER_DRAG = "order_drag"
WIDGET_EULER = "euler"
WIDGET_ROAD_TABLE = "road_table"
WIDGET_GRAPH_PATHS = "graph_paths"
WIDGET_EXECUTOR = "executor_game"
WIDGET_TRACE = "trace_count"

# Russian system-name → numeric base, shared with the number-systems family.
_BASE_BY_LABEL = {"двоичную": 2, "восьмеричную": 8, "десятичную": 10, "шестнадцатеричную": 16}


def _task_family_and_slots(task: Task) -> tuple[str, dict[str, Any]]:
    """Returns (task_family, slot_values) recorded on a generated variant, else ('', {})."""
    spec = load_json(task.task_spec_json, {}) or {}
    family = spec.get("task_family") or task.task_type or ""
    slot_values = ((spec.get("payload") or {}).get("slot_values")) or {}
    return family, dict(slot_values)


def _base_config(task: Task) -> dict[str, Any]:
    # `verify_kind == "none"` means the task is open-ended (reading-comprehension question,
    # a book-imported "report" prompt, etc.) — there's no automated check at all, and the
    # widget UX must NOT pretend there is one (auto-grading would always return `correct: false`,
    # which surfaces as "неверно" on every answer the student types).
    auto_graded = (task.verify_kind or "none").lower() != "none"
    spec = load_json(task.task_spec_json, {}) or {}
    return {
        "task_id": task.id,
        "prompt": _student_prompt(task),
        "stem_html": spec.get("stem_html") or "",
        "answer_format": task.answer_format or "",
        "oge_task_number": task.oge_task_number,
        "reward_tenths": reward_tenths_for(task),
        # Kept for backwards compat — widget code that read `server_graded` continues to work.
        "server_graded": auto_graded,
        # New explicit flag: when False, the widget shows a self-check / "ответ зафиксирован"
        # UX and never hits POST /bank/tasks/.../grade.
        "auto_graded": auto_graded,
    }


def _build_text_volume(family: str, slots: dict) -> dict | None:
    """Task 1: student clicks which word was erased. Answer (erased_word) is NOT sent."""
    r = template_engine.resolve_slots({"task_family": family}, slots)
    words = r.get("_words") or [w.strip() for w in (r.get("word_list") or "").split(",") if w.strip()]
    if not words:
        return None
    return {
        "widget_type": WIDGET_TEXT_VOLUME,
        "words": words,
        "encoding": r.get("encoding_label", ""),
        "bits_per_char": r.get("bits_per_char", ""),
        "delta_bytes": r.get("delta_bytes", ""),
    }


def _build_code_table(family: str, slots: dict) -> dict | None:
    """Task 2: drag symbols to decode/encode. The answer (word for decode, bits for encode) is hidden."""
    r = template_engine.resolve_slots({"task_family": family}, slots)
    codes = r.get("_codes") or {}
    if not codes:
        return None
    direction = r.get("_direction", "decode")
    cfg = {
        "widget_type": WIDGET_CODE_TABLE,
        "codes": codes,
        "direction": direction,
        "fano_ok": bool(r.get("_fano_ok", True)),
    }
    if direction == "encode":
        cfg["word"] = r.get("word", "")               # prompt; answer = bits (hidden)
    else:
        cfg["message"] = r.get("encoded_message", "")  # prompt; answer = word (hidden)
    return cfg


def _build_binary_game(family: str, slots: dict) -> dict | None:
    """Task 10: only the binary-convert case becomes a bit-toggle game; others fall back."""
    r = template_engine.resolve_slots({"task_family": family}, slots)
    if r.get("op", "перевести") != "перевести":
        return None
    from_base = _BASE_BY_LABEL.get(r.get("from_base", "десятичную"), 10)
    to_base = _BASE_BY_LABEL.get(r.get("to_base", "двоичную"), 2)
    if to_base != 2:
        return None
    try:
        decimal = int(str(slots.get("number", "0")), from_base)
    except (ValueError, TypeError):
        return None
    return {
        "widget_type": WIDGET_BINARY_GAME,
        "target": decimal,                 # the number to build by toggling bits (prompt)
        "from_base": from_base,
        "to_base": to_base,
        "bits": max(decimal.bit_length(), 4),
    }


def _build_logic(family: str, slots: dict) -> dict | None:
    """Task 3: the student taps the smallest/largest integer on a number line. Answer is hidden."""
    r = template_engine.resolve_slots({"task_family": family}, slots)
    rng = r.get("_range") or [0, 100]
    lo, hi = int(rng[0]), int(rng[1])
    if hi - lo > 60:  # keep the number line tappable
        hi = lo + 60
    return {
        "widget_type": WIDGET_LOGIC_PICK,
        "expression": r.get("expression", ""),
        "want": r.get("want", ""),
        "range_lo": lo,
        "range_hi": hi,
    }


def _build_order(family: str, slots: dict) -> dict | None:
    """Task 7: drag labelled fragments into the correct order. Answer (letter order) is hidden."""
    r = template_engine.resolve_slots({"task_family": family}, slots)
    display = r.get("_display") or {}
    if not display:
        return None
    return {
        "widget_type": WIDGET_ORDER_DRAG,
        "items": [{"label": k, "text": v} for k, v in display.items()],
    }


def _build_euler(family: str, slots: dict) -> dict | None:
    """Task 8: Euler/Venn (2 or 3 sets); the asked region is hidden — the student computes it."""
    r = template_engine.resolve_slots({"task_family": family}, slots)
    cfg = r.get("_euler")
    if not cfg:
        return None

    def s(k):
        v = cfg.get(k)
        return None if v in (None, "") else str(v)

    if str(cfg.get("mode")) == "3":
        find = cfg.get("find", "bc")
        known = {k: s(k) for k in ("a", "b", "c", "ab", "ac", "bc", "abc", "u")}
        known[find] = None
        return {
            "widget_type": WIDGET_EULER, "mode": "3",
            "words": cfg.get("words") or ["A", "B", "C"], "find": find, "known": known,
        }

    find = (cfg.get("find") or "b")
    known = {"a": s("a"), "b": s("b"), "union": s("union"), "inter": s("inter")}
    known[find] = None
    return {
        "widget_type": WIDGET_EULER, "mode": "2",
        "word_a": cfg.get("word_a") or "А", "word_b": cfg.get("word_b") or "Б",
        "find": find, "known": known,
    }


def _build_table(family: str, slots: dict) -> dict | None:
    """Task 4: shows the symmetric road table; the student enters the shortest-path length (hidden)."""
    r = template_engine.resolve_slots({"task_family": family}, slots)
    cfg = r.get("_graph")
    if not cfg or not cfg.get("nodes"):
        return None
    nodes = cfg["nodes"]
    idx = {n: i for i, n in enumerate(nodes)}
    matrix = [["" for _ in nodes] for _ in nodes]
    for e in cfg.get("edges", []):
        if len(e) >= 3 and e[0] in idx and e[1] in idx:
            i, j = idx[e[0]], idx[e[1]]
            matrix[i][j] = matrix[j][i] = str(e[2])
    return {
        "widget_type": WIDGET_ROAD_TABLE,
        "nodes": nodes,
        "matrix": matrix,
        "source": cfg.get("source"),
        "target": cfg.get("target"),
    }


def _build_graph(family: str, slots: dict) -> dict | None:
    """Task 9: directed graph; the student enters the number of paths source→target (hidden)."""
    r = template_engine.resolve_slots({"task_family": family}, slots)
    cfg = r.get("_graph")
    if not cfg or not cfg.get("nodes"):
        return None
    return {
        "widget_type": WIDGET_GRAPH_PATHS,
        "nodes": cfg["nodes"],
        "edges": cfg.get("edges", []),
        "source": cfg.get("source"),
        "target": cfg.get("target"),
    }


def _build_trace(family: str, slots: dict) -> dict | None:
    """Task 6: count-mode → interactive trace widget; find-mode → plain number answer (short_answer)."""
    r = template_engine.resolve_slots({"task_family": family}, slots)
    if r.get("_mode") == "find" or "python_cond" not in r:
        return None
    pairs = r.get("_pairs") or template_engine._parse_pairs(slots.get("pairs"))
    return {
        "widget_type": WIDGET_TRACE,
        "python_cond": r.get("python_cond", ""),
        "pairs": [list(p) for p in pairs],
    }


def _build_executor(family: str, slots: dict) -> dict | None:
    """Task 5: the student applies two operations to reach the target; the built value is the answer."""
    r = template_engine.resolve_slots({"task_family": family}, slots)
    cfg = r.get("_exec")
    if not cfg:
        return None
    try:
        target = int(r.get("_answer", "0"))
        start = int(str(cfg.get("start", "0")))
    except (ValueError, TypeError):
        return None
    return {
        "widget_type": WIDGET_EXECUTOR,
        "start": start,
        "op1": cfg.get("op1", "+1"),
        "op2": cfg.get("op2", "*2"),
        "target": target,
    }


_WIDGET_BUILDERS = {
    "text-volume": _build_text_volume,
    "decoding-fano": _build_code_table,
    "number-systems": _build_binary_game,
    "logic-expr": _build_logic,
    "ip-restore": _build_order,
    "search-queries": _build_euler,
    "shortest-path-table": _build_table,
    "count-paths": _build_graph,
    "formal-executor": _build_executor,
    "program-trace": _build_trace,
}


def task_to_widget(task: Task) -> dict[str, Any]:
    """Maps a bank Task to a Lesson Mode widget spec (widget_type + CLIENT-SAFE config).

    The returned config is safe to send to the student: render params + task_id for grading, but
    NEVER the canonical answer or verification rules. Grade submissions with grade_task_answer().

    Structured interactive widgets (text_volume_pick / code_table / binary_game) are emitted for the
    families that have a builder; everything else falls back to the universal `short_answer` carrier.
    """
    base = _base_config(task)
    family, slots = _task_family_and_slots(task)
    builder = _WIDGET_BUILDERS.get(family)
    if builder and slots:
        try:
            extra = builder(family, slots)
        except Exception:
            extra = None
        if extra:
            widget_type = extra.pop("widget_type")
            return {"widget_type": widget_type, "title": task.title or "", "config": {**base, **extra}}

    return {
        "widget_type": SHORT_ANSWER_WIDGET,
        "title": task.title or "",
        "config": base,
    }


def grade_task_answer(task: Task, student_raw: Any) -> bool:
    """Server-side grade of a student's raw answer against the task's hidden canonical answer.

    Pure verifiers (exact/set/numeric/regex/none) run here via shared/task_verify. Impure kinds
    (code_tests, and heavier simulate variants) are handled by their own server-side graders in
    later phases; this function returns False for them so nothing is ever falsely marked correct.
    """
    verify_kind = (task.verify_kind or "none").lower()
    if verify_kind in {"code_tests"}:
        # Requires running the student's code — handled elsewhere, not in the pure path.
        return False
    meta = load_json(task.verify_meta_json, {}) or {}
    return check_answer(student_raw, task.canonical_answer, verify_kind, meta)
