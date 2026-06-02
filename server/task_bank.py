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

from server.lesson_mode import load_json
from server.models import Task
from shared.task_verify import check_answer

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
    (ai_analysis) and any solution data are intentionally excluded — those can seed hints later, but
    must never be dumped wholesale into what the student sees.
    """
    spec = load_json(task.task_spec_json, {}) or {}
    stem = (spec.get("stem") or "").strip()
    question = (spec.get("question") or "").strip()
    parts = [p for p in (stem, question) if p]
    if parts:
        return "\n\n".join(parts)
    return (task.title or "Задание").strip()


def task_to_widget(task: Task) -> dict[str, Any]:
    """Maps a bank Task to a Lesson Mode widget spec (widget_type + CLIENT-SAFE config).

    The returned config is safe to send to the student: it carries the prompt, the expected answer
    format and the reward, plus the task_id so the server can grade — but NEVER the canonical answer
    or the verification rules. Grade submissions with grade_task_answer().

    For now every bank task is rendered as a `short_answer` widget (the universal part-1 carrier).
    Structured widget mappings (multiple_choice, road_table, …) attach here in later phases.
    """
    config: dict[str, Any] = {
        "task_id": task.id,
        "prompt": _student_prompt(task),
        "answer_format": task.answer_format or "",
        "oge_task_number": task.oge_task_number,
        "reward_tenths": reward_tenths_for(task),
        "server_graded": True,  # the runtime must POST the answer for grading, not check locally
    }
    return {
        "widget_type": SHORT_ANSWER_WIDGET,
        "title": task.title or "",
        "config": config,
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
