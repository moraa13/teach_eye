# [VIBE-CONTEXT]
# Role: One-shot generator for UI label phrasings. Reads shared/ui_labels.py:LABELS, calls Claude
#        once per key (system prompt is cached), validates output, writes into ui_labels table.
# State: Session 22 — MVP scope: lesson.entry.* + task.correct.N / task.incorrect.N (N=1..10).
# Why: We generate copy ONCE on a quality model and persist it. The web client just t() it.
#
# Usage:
#   python -m server.generate_labels --dry-run                # list keys, no API calls
#   python -m server.generate_labels --limit 3                # 3 keys → status='draft' (cheap sanity)
#   python -m server.generate_labels --key task.correct.1     # regen one key into 'draft'
#   python -m server.generate_labels --commit                 # full run, writes status='active'
#                                                              # (retires previous active rows)
#
# Idempotent by default: skips keys that already have an 'active' row unless --regenerate.

from __future__ import annotations

import argparse
import json
import sys
import time
from datetime import datetime
from typing import Any

from server.ai_engine import SONNET_MODEL, _client, _extract_json_object, _extract_text_response
from server.models import SessionLocal, UiLabel
from shared.ui_labels import LABELS, VARIANTS_PER_KEY

# Approximate USD per million tokens — for cost reporting. Update if Anthropic prices change.
_PRICE_PER_MTOK = {
    "claude-haiku-4-5-20251001":   {"in": 1.0,  "out": 5.0,  "cache_read": 0.1,  "cache_write": 1.25},
    "claude-sonnet-4-5-20250929":  {"in": 3.0,  "out": 15.0, "cache_read": 0.3,  "cache_write": 3.75},
    "claude-opus-4-7":             {"in": 15.0, "out": 75.0, "cache_read": 1.5,  "cache_write": 18.75},
}


# The system prompt is cacheable — paid for once across the whole run.
_LABELS_SYSTEM_PROMPT = """Ты — продуктовый редактор школьной платформы TeachEye для подростков 13–16 лет, \
которые готовятся к ОГЭ по информатике. Пишешь короткие надписи интерфейса (кнопки, заголовки, реакции).

Тон: продуктовый, на «ты», с лёгкой теплотой — но без панибратства, без сюсюканья, без подростковой кринж-лексики. \
Чисто, по делу, со скрытой эмпатией. Эталон-ориентир: голос современных учебных приложений (Duolingo, Stepik) \
на русском — короткий, прямой, с искрой.

ЖЁСТКИЕ ПРАВИЛА:
1. Никогда не раскрывай и не намекай на конкретный ответ задачи (числа, слова, последовательности).
2. Не разбирай ошибку и не объясняй метод решения в реакциях task.incorrect.N — это делает другая часть системы.
3. Без эмодзи. Совсем. (Один значок ✓/✗ — нормально, но это рендерит UI, не ты.)
4. Без markdown, без кавычек вокруг фразы, без точек в конце коротких кнопок.
5. Строго укладывайся в лимит длины (символов с пробелами).
6. Если в контексте указаны переменные {var}, используй их буквально в фигурных скобках.
7. Варианты внутри одного ключа должны различаться по формулировке, а не быть синонимами одной фразы.
8. Не используй слова: «дружок», «привет!», «ой», «упс», «ура», «класс!», «молодец!». Они либо детские, либо стёртые.

Для реакций на задачи держи в голове: ученик только что нажал «проверить» и увидел результат. \
Фраза появляется рядом со значком ✓ или ✗. Это не объяснение — это короткий человеческий отклик.

ФОРМАТ ОТВЕТА: ровно один JSON-объект, без markdown, без текста вокруг:
{"variants": ["вариант 1", "вариант 2", ...]}

Ровно столько вариантов, сколько попросили. Каждый — отдельная самостоятельная надпись."""


def _build_user_prompt(key: str, meta: dict, n_variants: int) -> str:
    parts = [
        f"label_key: {key}",
        f"Назначение: {meta['ctx']}",
        f"Максимальная длина: {meta['max']} символов.",
    ]
    if meta.get("vars"):
        names = ", ".join("{" + v + "}" for v in meta["vars"])
        parts.append(f"Обязательные плейсхолдеры в тексте: {names}")
    parts.append(f"Сколько вариантов прислать: ровно {n_variants}.")
    return "\n".join(parts)


def _validate_variants(variants: Any, meta: dict, n_expected: int) -> list[str]:
    """Returns clean variants list; raises RuntimeError on any violation."""
    if not isinstance(variants, list) or len(variants) != n_expected:
        raise RuntimeError(f"expected_{n_expected}_variants_got:{type(variants).__name__}_{len(variants) if isinstance(variants, list) else '?'}")
    out: list[str] = []
    seen: set[str] = set()
    for i, v in enumerate(variants):
        if not isinstance(v, str):
            raise RuntimeError(f"variant_{i}_not_string")
        text = v.strip().strip('"').strip("'").strip()
        if not text:
            raise RuntimeError(f"variant_{i}_empty")
        if len(text) > meta["max"]:
            raise RuntimeError(f"variant_{i}_too_long:{len(text)}>{meta['max']}")
        # Banned tokens — caught by prompt rules but enforced here too.
        lowered = text.lower()
        for banned in ("молодец!", "упс", "ура!", "класс!", "ой!", "дружок"):
            if banned in lowered:
                raise RuntimeError(f"variant_{i}_banned_token:{banned}")
        for placeholder in meta.get("vars", []):
            if "{" + placeholder + "}" not in text:
                raise RuntimeError(f"variant_{i}_missing_placeholder:{placeholder}")
        # Markdown / fence leakage.
        if "```" in text or text.startswith("#"):
            raise RuntimeError(f"variant_{i}_markdown")
        key = text.lower()
        if key in seen:
            raise RuntimeError(f"variant_{i}_duplicate")
        seen.add(key)
        out.append(text)
    return out


def _usage_cost(model: str, usage) -> float:
    """Estimates USD cost of one call from response.usage; 0.0 if unavailable."""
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


def _generate_one(key: str, meta: dict, model: str, n_variants: int) -> tuple[list[str], Any]:
    """Calls Claude once for one key, returns (variants, usage). Raises on any failure."""
    client = _client()
    user_text = _build_user_prompt(key, meta, n_variants)
    response = client.messages.create(
        model=model,
        max_tokens=600,
        system=[
            {
                "type": "text",
                "text": _LABELS_SYSTEM_PROMPT,
                "cache_control": {"type": "ephemeral"},
            }
        ],
        messages=[{"role": "user", "content": user_text}],
    )
    raw = _extract_text_response(response)
    if not raw:
        raise RuntimeError("empty_response")
    try:
        data = _extract_json_object(raw)
    except (json.JSONDecodeError, ValueError, TypeError) as exc:
        raise RuntimeError(f"not_json:{exc}") from exc
    variants = _validate_variants(data.get("variants"), meta, n_variants)
    return variants, getattr(response, "usage", None)


def _select_keys(only_key: str | None, limit: int | None) -> list[str]:
    keys = list(LABELS.keys())
    if only_key:
        if only_key not in LABELS:
            raise SystemExit(f"Неизвестный ключ: {only_key}")
        return [only_key]
    if limit:
        return keys[:limit]
    return keys


def _already_active(db, key: str) -> bool:
    return (
        db.query(UiLabel)
        .filter(UiLabel.label_key == key, UiLabel.status == "active")
        .first()
        is not None
    )


def _write_variants(db, key: str, variants: list[str], model: str, target_status: str) -> None:
    """Writes new variants. If target_status='active', retires the previous active rows first."""
    if target_status == "active":
        existing = (
            db.query(UiLabel)
            .filter(UiLabel.label_key == key, UiLabel.status == "active")
            .all()
        )
        for row in existing:
            row.status = "retired"
    else:
        # For draft we clear any prior draft for the same key so we don't accumulate.
        db.query(UiLabel).filter(
            UiLabel.label_key == key, UiLabel.status == "draft"
        ).delete(synchronize_session=False)

    now = datetime.utcnow()
    for idx, text in enumerate(variants):
        db.add(UiLabel(
            label_key=key,
            variant_idx=idx,
            text=text,
            status=target_status,
            model=model,
            created_at=now,
        ))
    db.commit()


def run(
    model: str,
    dry_run: bool,
    limit: int | None,
    only_key: str | None,
    regenerate: bool,
    commit: bool,
) -> None:
    keys = _select_keys(only_key, limit)
    target_status = "active" if commit else "draft"

    print(f"Модель: {model}")
    print(f"Целевой статус: {target_status}  (commit={'on' if commit else 'off'})")
    print(f"Ключей в плане: {len(keys)}")

    if dry_run:
        print("\n[dry-run] Без вызовов API. Список ключей:")
        for k in keys:
            meta = LABELS[k]
            print(f"  - {k}  (max={meta['max']}, vars={meta['vars']})")
        return

    db = SessionLocal()
    done = 0
    skipped = 0
    failed = 0
    total_cost = 0.0
    try:
        for key in keys:
            meta = LABELS[key]
            if not regenerate and target_status == "draft" and _already_active(db, key):
                # Draft mode is for sanity — don't bother regenerating keys that already have active.
                pass  # allow draft over active for dev sanity
            if not regenerate and target_status == "active" and _already_active(db, key):
                print(f"  {key} [skip] уже active (используй --regenerate, чтобы перегенерить)")
                skipped += 1
                continue
            try:
                variants, usage = _generate_one(key, meta, model, VARIANTS_PER_KEY)
            except ValueError as exc:
                print(f"\n[!]  {exc}")
                print("Выставь ANTHROPIC_API_KEY и попробуй снова.")
                return
            except RuntimeError as exc:
                failed += 1
                print(f"  {key} [fail] {str(exc)[:80]}")
                continue
            _write_variants(db, key, variants, model, target_status)
            cost = _usage_cost(model, usage)
            total_cost += cost
            done += 1
            preview = variants[0][:60].replace("\n", " ")
            print(f"  {key} ✓ ({len(variants)} вариантов, ~${cost:.4f})  «{preview}…»")
            time.sleep(0.2)  # gentle pacing
        print(
            f"\nГотово: записано {done}, пропущено {skipped}, ошибок {failed}. "
            f"Потрачено ≈ ${total_cost:.3f}."
        )
    finally:
        db.close()


def main() -> None:
    ap = argparse.ArgumentParser(description="Generate UI label variants into ui_labels table.")
    ap.add_argument("--model", default=SONNET_MODEL, help=f"Claude model (default: {SONNET_MODEL})")
    ap.add_argument("--dry-run", action="store_true", help="List keys without calling the API")
    ap.add_argument("--limit", type=int, default=None, help="Process only the first N keys")
    ap.add_argument("--key", default=None, help="Process only this single label_key")
    ap.add_argument("--regenerate", action="store_true", help="Overwrite even if active row exists")
    ap.add_argument("--commit", action="store_true",
                    help="Write rows as status='active' (retires prior). Default writes 'draft'.")
    args = ap.parse_args()
    run(
        model=args.model,
        dry_run=args.dry_run,
        limit=args.limit,
        only_key=args.key,
        regenerate=args.regenerate,
        commit=args.commit,
    )


if __name__ == "__main__":
    sys.exit(main())
