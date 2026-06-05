# [VIBE-CONTEXT]
# Role: Bulk pedagogy enrichment — runs Claude over the task bank and writes "Бережный Сократ"
#        teacher-side context (essence / key idea / typical mistakes) into Task.ai_analysis, which
#        get_student_feedback() injects into every live hint.
# State: Session 21 — bucket 3 of the content plan. THIS is the script that spends the $10 console
#        credit; defaults to Haiku so the credit stretches to thousands of tasks.
# Why: Per-task pedagogy is the one content bucket that scales with the bank — so it's automated,
#      while the fixed persona assets (voice_pack, hint ladders, intros) stay hand-written.
#
# Usage:
#   python -m server.enrich_bank --dry-run          # show what WOULD run, no API spend
#   python -m server.enrich_bank --limit 3          # enrich 3 tasks (try it cheap first)
#   python -m server.enrich_bank                     # enrich all un-enriched tasks
#   python -m server.enrich_bank --force --oge 1     # re-enrich every задание №1
#
# Idempotent: skips tasks that already have ai_analysis unless --force.

from __future__ import annotations

import argparse
import sys
import time

from server.ai_engine import HAIKU_MODEL, format_pedagogy, generate_task_pedagogy
from server.lesson_mode import dump_json, load_json
from server.models import SessionLocal, Task

# Approximate USD per million tokens for cost reporting. Haiku 4.5 list price; update if it changes.
_PRICE_PER_MTOK = {
    "claude-haiku-4-5-20251001": {"in": 1.0, "out": 5.0, "cache_read": 0.1, "cache_write": 1.25},
    "claude-opus-4-7": {"in": 15.0, "out": 75.0, "cache_read": 1.5, "cache_write": 18.75},
}
_ROUGH_PER_TASK_USD = {"claude-haiku-4-5-20251001": 0.003, "claude-opus-4-7": 0.07}


def _task_texts(task: Task) -> tuple[str, str, str]:
    """Returns (stem, question, solution_hint) for a task, reading the structured spec."""
    spec = load_json(task.task_spec_json, {}) or {}
    stem = (spec.get("stem") or "").strip() or (task.title or "").strip()
    question = (spec.get("question") or "").strip()
    solution_hint = (task.solution_code or "").strip()
    if not solution_hint:
        steps = ((spec.get("payload") or {}).get("solution_steps")) or []
        solution_hint = "\n".join(str(s) for s in steps)
    return stem, question, solution_hint


def _usage_cost(model: str, usage) -> float:
    """Estimates USD cost of one call from response.usage; 0.0 if usage is unavailable."""
    price = _PRICE_PER_MTOK.get(model)
    if not usage or not price:
        return 0.0
    inp = getattr(usage, "input_tokens", 0) or 0
    out = getattr(usage, "output_tokens", 0) or 0
    cw = getattr(usage, "cache_creation_input_tokens", 0) or 0
    cr = getattr(usage, "cache_read_input_tokens", 0) or 0
    return (
        inp * price["in"]
        + out * price["out"]
        + cw * price["cache_write"]
        + cr * price["cache_read"]
    ) / 1_000_000


def _select(db, force: bool, oge: int | None, limit: int | None) -> list[Task]:
    q = db.query(Task)
    if oge is not None:
        q = q.filter(Task.oge_task_number == oge)
    if not force:
        q = q.filter((Task.ai_analysis.is_(None)) | (Task.ai_analysis == ""))
    q = q.order_by(Task.id)
    if limit:
        q = q.limit(limit)
    return q.all()


def enrich(model: str, force: bool, oge: int | None, limit: int | None, dry_run: bool) -> int:
    db = SessionLocal()
    try:
        tasks = _select(db, force, oge, limit)
        if not tasks:
            print("Нечего обогащать — все задачи уже с ai_analysis (или фильтр пуст).")
            return 0

        if dry_run:
            rough = _ROUGH_PER_TASK_USD.get(model, 0.01) * len(tasks)
            print(f"[dry-run] К обогащению: {len(tasks)} задач(и) на модели {model}.")
            print(f"[dry-run] Грубая оценка стоимости: ~${rough:.2f} (без вызовов API).")
            for t in tasks[:10]:
                print(f"  #{t.id}  №{t.oge_task_number or '?'}  {(t.title or '')[:60]}")
            if len(tasks) > 10:
                print(f"  … и ещё {len(tasks) - 10}")
            return 0

        done = 0
        failed = 0
        total_cost = 0.0
        print(f"Обогащаю {len(tasks)} задач(и) на {model}…")
        for t in tasks:
            stem, question, hint = _task_texts(t)
            if not stem:
                print(f"  #{t.id} [skip] пустое условие")
                continue
            try:
                data, usage = generate_task_pedagogy(stem, question, t.task_type or "", hint, model)
            except ValueError as exc:  # missing key — fatal, stop the run
                print(f"\n⚠️  {exc}")
                print("Выставь ANTHROPIC_API_KEY и попробуй снова.")
                break
            except RuntimeError as exc:
                failed += 1
                print(f"  #{t.id} [fail] {str(exc)[:80]}")
                continue

            text = format_pedagogy(data)
            t.ai_analysis = text
            # Keep the structured spec in sync so future readers see the same summary.
            spec = load_json(t.task_spec_json, {}) or {}
            if isinstance(spec, dict):
                spec["teacher_summary"] = text
                t.task_spec_json = dump_json(spec)
            db.commit()

            cost = _usage_cost(model, usage)
            total_cost += cost
            done += 1
            print(f"  #{t.id} ✓ №{t.oge_task_number or '?'}  (~${cost:.4f})")
            time.sleep(0.2)  # be gentle on the API

        print(f"\nГотово: обогащено {done}, ошибок {failed}. Потрачено ≈ ${total_cost:.3f}.")
        return done
    finally:
        db.close()


def main() -> None:
    ap = argparse.ArgumentParser(description="Bulk-enrich the task bank with Бережный Сократ pedagogy.")
    ap.add_argument("--model", default=HAIKU_MODEL, help=f"Claude model (default: {HAIKU_MODEL})")
    ap.add_argument("--limit", type=int, default=None, help="Max tasks to process")
    ap.add_argument("--oge", type=int, default=None, help="Only задание № N")
    ap.add_argument("--force", action="store_true", help="Re-enrich even if ai_analysis already set")
    ap.add_argument("--dry-run", action="store_true", help="Show targets and cost estimate, no API calls")
    args = ap.parse_args()

    enrich(args.model, args.force, args.oge, args.limit, args.dry_run)


if __name__ == "__main__":
    sys.exit(main())
