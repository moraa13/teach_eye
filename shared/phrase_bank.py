from __future__ import annotations

import hashlib
import json
import os
from functools import lru_cache
from pathlib import Path
from string import Formatter
from typing import Any


BANK_PATH = Path(__file__).resolve().parent / "data" / "phrase_bank" / "oge.json"
TOPIC_GROUPS = ("correct", "correct_struggle", "incorrect", "incorrect_repeat", "hint", "signature")


class _SafeFormat(dict):
    def __missing__(self, key: str) -> str:
        return "{" + key + "}"


@lru_cache(maxsize=1)
def load(path: str | Path = BANK_PATH) -> dict[str, Any]:
    return json.loads(Path(path).read_text(encoding="utf-8"))


def topic_key_for_oge_task(oge_task_number: int | None, bank: dict[str, Any] | None = None) -> str | None:
    if oge_task_number is None:
        return None
    bank = bank or load()
    for key, topic in bank.get("topics", {}).items():
        if oge_task_number in topic.get("oge_tasks", []):
            return key
    return None


def feedback_event(correct: bool, attempt_number: int | None = None) -> str:
    if correct:
        return "correct_struggle" if attempt_number and attempt_number > 1 else "correct"
    return "incorrect_repeat" if attempt_number and attempt_number > 1 else "incorrect"


def variants(
    topic_key: str | None,
    event: str,
    bank: dict[str, Any] | None = None,
) -> list[str]:
    bank = bank or load()
    if topic_key:
        items = bank.get("topics", {}).get(topic_key, {}).get(event)
        if items:
            return list(items)

    common = bank.get("common", {})
    items = common.get(event)
    if items:
        return list(items)
    if event == "correct_struggle":
        return list(common.get("correct", []))
    if event == "incorrect_repeat":
        return list(common.get("incorrect", []))
    return []


def pick(
    topic_key: str | None = None,
    event: str = "correct",
    *,
    seed: str | int | None = None,
    values: dict[str, Any] | None = None,
    bank: dict[str, Any] | None = None,
) -> str:
    options = variants(topic_key, event, bank)
    if not options:
        return ""
    index = 0
    if seed is not None:
        digest = hashlib.md5(f"{topic_key}:{event}:{seed}".encode("utf-8")).hexdigest()
        index = int(digest[:8], 16) % len(options)
    return options[index].format_map(_SafeFormat(values or {}))


def validate(bank: dict[str, Any] | None = None) -> list[str]:
    bank = bank or load()
    errors: list[str] = []

    for section in ("common", "streaks"):
        items_by_key = bank.get(section)
        if not isinstance(items_by_key, dict) or not items_by_key:
            errors.append(f"missing_section:{section}")
            continue
        for key, items in items_by_key.items():
            _validate_phrase_list(errors, f"{section}.{key}", items)

    topics = bank.get("topics")
    if not isinstance(topics, dict) or not topics:
        errors.append("missing_section:topics")
        return errors

    seen_oge_numbers: set[int] = set()
    for topic_key, topic in topics.items():
        oge_tasks = topic.get("oge_tasks")
        if not isinstance(oge_tasks, list):
            errors.append(f"{topic_key}.oge_tasks:not_list")
        else:
            for number in oge_tasks:
                if not isinstance(number, int):
                    errors.append(f"{topic_key}.oge_tasks:not_int")
                elif number in seen_oge_numbers:
                    errors.append(f"duplicate_oge_task:{number}")
                else:
                    seen_oge_numbers.add(number)

        declared = set(topic.get("placeholders") or [])
        for group in TOPIC_GROUPS:
            items = topic.get(group)
            _validate_phrase_list(errors, f"{topic_key}.{group}", items)
            for phrase in items or []:
                for placeholder in _placeholders(str(phrase)):
                    if placeholder not in declared:
                        errors.append(f"{topic_key}.{group}:undeclared_placeholder:{placeholder}")

    return errors


def save(bank: dict[str, Any], path: str | Path = BANK_PATH) -> None:
    errors = validate(bank)
    if errors:
        raise ValueError("; ".join(errors))
    target = Path(path)
    target.parent.mkdir(parents=True, exist_ok=True)
    temp = target.with_suffix(target.suffix + ".tmp")
    temp.write_text(json.dumps(bank, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    os.replace(temp, target)
    load.cache_clear()


def _validate_phrase_list(errors: list[str], path: str, items: Any) -> None:
    if not isinstance(items, list) or not items:
        errors.append(f"{path}:empty_or_not_list")
        return
    for index, item in enumerate(items):
        if not isinstance(item, str) or not item.strip():
            errors.append(f"{path}[{index}]:empty_or_not_string")


def _placeholders(text: str) -> set[str]:
    return {
        field_name
        for _, field_name, _, _ in Formatter().parse(text)
        if field_name
    }
