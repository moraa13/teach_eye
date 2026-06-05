# [VIBE-CONTEXT]
# Role: AI feedback and task-analysis engine for Teacher's Eye — wraps Claude API.
# State: Session 4 — added analyze_task() for multimodal task pre-analysis; student feedback
#        now receives the pre-computed task analysis as context for sharper hints.
# State: structured multimodal ingest — single JSON spec for a future step agent + teacher_summary.
# Why: Isolating all LLM logic here keeps server/main.py clean and makes it trivial to
#      swap models or add prompt versioning without touching routing code.

import base64
import io
import json
from dataclasses import dataclass

import anthropic
from PIL import Image

from shared.config import ANTHROPIC_API_KEY

OGE_AGENT_SPEC_VERSION = "oge_agent_spec_v1"
_CLAUDE_MODEL = "claude-opus-4-7"

# ---------------------------------------------------------------------------
# Prompts
# ---------------------------------------------------------------------------

_FEEDBACK_SYSTEM_PROMPT = """Ты — добрый и терпеливый ассистент учителя информатики в школе. \
Твоя задача — помочь ученику 8–9 класса самостоятельно найти ошибку в своём коде или решении.

Правила, которые ты должен соблюдать неукоснительно:
1. Никогда не пиши исправленный код и не давай готовый ответ.
2. Объясняй ошибку простыми словами, понятными 14-летнему ребёнку.
3. Дай подсказку: в какую сторону думать, что проверить, на что обратить внимание.
4. Будь подбадривающим — напомни, что ошибаться нормально и это часть обучения.
5. Если код выглядит правильным — похвали ученика и предложи подумать над краевыми случаями.
6. Отвечай на русском языке. Максимальная длина ответа — 5–7 предложений."""

_ANALYSIS_PROMPT_TEMPLATE = """Ты — опытный учитель информатики. Тебе дано изображение задачи \
и правильное решение от учителя.

Выполни следующее:
1. Кратко опиши, в чём суть задачи (1–2 предложения).
2. Разбери правильное решение: что в нём ключевое, какой алгоритм или концепция используется.
3. Перечисли 3–5 типичных ошибок, которые может допустить ученик 8–9 класса при решении этой задачи.

Правильное решение учителя:
{solution_code}

Отвечай на русском языке. Будь конкретным и кратким."""

_STRUCTURED_TASK_PROMPT_TEMPLATE = """Ты — опытный учитель информатики. По скриншоту условия задачи \
и тексту решения учителя верни РОВНО ОДИН JSON-объект. Без текста до или после. Без markdown-блоков.

Обязательные поля корня JSON:
- "teacher_summary": строка на русском — для подсказок ученику: кратко суть задачи; ключевая идея верного решения; 3–5 типичных ошибок (без выдачи готового ответа на задачу).
- "schema_version": строка — ровно "{schema_version}"
- "exam_track": "OGE" | "EGE" | "Другое" — по контексту условия
- "task_family": строка — скопируй дословно значение из блока «Тип с клиента» ниже
- "stem": строка — полное условие своими словами, как на изображении (без чужого разбора «Решение»)
- "question": строка — что просят получить в ответе
- "answer_format": строка — например "строка", "целое_число", "последовательность_букв"
- "requires_attachments": boolean — true если для решения нужны файлы на диске (архив, таблица, каталог), иначе false
- "payload": объект — специфичные данные для алгоритма. Заполни по смыслу задачи; для задач про кодировку и размер в байтах можешь добавить числовые поля:
  "encoding_bits_per_character" (число или null),
  "size_delta_bytes" (число или null),
  "quoted_fragments" (массив строк),
  "list_items" (массив строк),
  "notes" (строка, опционально).

Правильное решение учителя (текст или код):
{solution_code}

Тип с клиента (положи дословно в task_family):
{task_family}
"""

# ---------------------------------------------------------------------------
# Internal helpers
# ---------------------------------------------------------------------------


def _client() -> anthropic.Anthropic:
    """Returns a configured Anthropic client; raises ValueError if key is missing."""
    if ANTHROPIC_API_KEY == "YOUR_ANTHROPIC_API_KEY_HERE" or not ANTHROPIC_API_KEY:
        raise ValueError(
            "ANTHROPIC_API_KEY is not set. "
            "Replace the placeholder in shared/config.py before using the AI engine."
        )
    return anthropic.Anthropic(api_key=ANTHROPIC_API_KEY)


def _image_source_from_bytes(image_bytes: bytes) -> dict:
    """Builds an Anthropic image source block from raw bytes."""
    with Image.open(io.BytesIO(image_bytes)) as image:
        fmt = (image.format or "PNG").upper()
    media_type = {
        "PNG": "image/png",
        "JPEG": "image/jpeg",
        "JPG": "image/jpeg",
        "WEBP": "image/webp",
        "GIF": "image/gif",
    }.get(fmt, "image/png")
    return {
        "type": "base64",
        "media_type": media_type,
        "data": base64.standard_b64encode(image_bytes).decode("utf-8"),
    }


def _extract_text_response(response: anthropic.types.Message) -> str:
    """Extracts and joins text blocks from a Claude response."""
    chunks: list[str] = []
    for block in response.content:
        if getattr(block, "type", None) == "text":
            text = getattr(block, "text", "")
            if text:
                chunks.append(text)
    return "\n".join(chunks).strip()


def _extract_json_object(raw: str) -> dict:
    """Parses a JSON object from model output, tolerating fenced markdown."""
    text = raw.strip()
    fence = text.find("```")
    if fence != -1:
        after = text[fence + 3 :]
        nl = after.find("\n")
        if nl != -1:
            after = after[nl + 1 :]
        end = after.rfind("```")
        if end != -1:
            text = after[:end].strip()
    return json.loads(text)


_REQUIRED_SPEC_ROOT_KEYS = frozenset(
    {
        "schema_version",
        "exam_track",
        "task_family",
        "stem",
        "question",
        "answer_format",
        "requires_attachments",
        "payload",
        "teacher_summary",
    }
)


def _validate_spec_root(data: dict) -> str | None:
    """Returns an error string if invalid, else None."""
    missing = _REQUIRED_SPEC_ROOT_KEYS - data.keys()
    if missing:
        return f"missing_keys:{sorted(missing)}"
    if not isinstance(data.get("payload"), dict):
        return "payload_not_object"
    if data.get("schema_version") != OGE_AGENT_SPEC_VERSION:
        return "schema_version_mismatch"
    return None


_EXTRACT_CATALOG_ID_PROMPTS: dict[str, str] = {
    "reshu_oge": (
        "По скриншоту задания (часто Решу ОГЭ или похожий вид) найди номер задачи в базе. "
        "Обычно это число после символа № или в строке вида «Тип N № 43766». "
        "Верни РОВНО один JSON-объект вида {\"problem_id\": \"43766\"} — только цифры в строке. "
        "Если номер не удаётся определить, верни {\"problem_id\": null}. "
        "Без markdown и без текста вокруг JSON."
    ),
    "kege": (
        "По скриншоту задания из материалов КЕГЭ / КИМ ЕГЭ найди числовой идентификатор задания "
        "(часто в шапке или после «№»). Верни JSON {\"problem_id\": \"...\"} где значение — только цифры. "
        "Если не найден — {\"problem_id\": null}. Только JSON, без markdown."
    ),
    "fipi": (
        "По скриншоту найди код или номер, связанный с формулировкой задания ФИПИ / кодификатора "
        "(например фрагмент вроде 1.2.2 или иной краткий код без длинного текста условия). "
        "Верни JSON {\"problem_id\": \"код\"}: латиница/цифры/точки допустимы, без пробелов в значении. "
        "Если нет — {\"problem_id\": null}. Только JSON, без markdown."
    ),
}


def extract_catalog_problem_id(image_bytes: bytes, source: str) -> str | None:
    """Calls Claude vision to read catalog problem id from a screenshot.

    ``source`` is one of: reshu_oge, kege, fipi.

    Returns digits/compact string or None; raises ValueError / RuntimeError on hard failures.
    """
    prompt = _EXTRACT_CATALOG_ID_PROMPTS.get(source)
    if not prompt:
        raise ValueError(f"Unknown task catalog source: {source!r}")

    client = _client()
    image_source = _image_source_from_bytes(image_bytes)
    try:
        response = client.messages.create(
            model=_CLAUDE_MODEL,
            max_tokens=512,
            cache_control={"type": "ephemeral"},
            thinking={"type": "adaptive"},
            messages=[
                {
                    "role": "user",
                    "content": [
                        {"type": "image", "source": image_source},
                        {"type": "text", "text": prompt},
                    ],
                }
            ],
        )
        raw_text = _extract_text_response(response)
    except Exception as exc:
        raise RuntimeError(f"Claude extract_catalog_problem_id failed: {exc}") from exc

    if not raw_text:
        return None

    try:
        root = _extract_json_object(raw_text)
    except (json.JSONDecodeError, ValueError, TypeError):
        return None

    if not isinstance(root, dict):
        return None

    pid = root.get("problem_id")
    if pid is None:
        return None
    if isinstance(pid, (int, float)):
        s = str(int(pid))
        return s if s.isdigit() else None
    if isinstance(pid, str):
        s = pid.strip()
        return s if s else None
    return None


def extract_catalog_problem_id_or_fallback(image_bytes: bytes, source: str) -> str | None:
    """Never raises; returns None when extraction is impossible or API is down."""
    try:
        return extract_catalog_problem_id(image_bytes, source)
    except (ValueError, RuntimeError):
        return None


@dataclass(frozen=True)
class StructuredAnalyzeOutcome:
    """Result of multimodal structured task ingest (never raises from the fallback wrapper)."""

    teacher_summary: str
    spec_json: str | None
    spec_status: str
    spec_error: str | None = None


def analyze_task_structured(
    image_bytes: bytes, solution_code: str, task_family: str
) -> tuple[dict, str]:
    """Calls Claude; returns (spec_dict_without_teacher_summary, teacher_summary)."""
    client = _client()
    prompt = _STRUCTURED_TASK_PROMPT_TEMPLATE.format(
        schema_version=OGE_AGENT_SPEC_VERSION,
        solution_code=solution_code or "(решение не указано)",
        task_family=task_family or "(не указан)",
    )
    image_source = _image_source_from_bytes(image_bytes)
    try:
        response = client.messages.create(
            model=_CLAUDE_MODEL,
            max_tokens=4000,
            cache_control={"type": "ephemeral"},
            thinking={"type": "adaptive"},
            messages=[
                {
                    "role": "user",
                    "content": [
                        {"type": "image", "source": image_source},
                        {"type": "text", "text": prompt},
                    ],
                }
            ],
        )
        raw_text = _extract_text_response(response)
    except Exception as exc:
        raise RuntimeError(f"Claude structured task call failed: {exc}") from exc

    if not raw_text:
        raise RuntimeError("Claude returned an empty response")

    try:
        root = _extract_json_object(raw_text)
    except (json.JSONDecodeError, ValueError, TypeError) as exc:
        raise RuntimeError(f"model_output_not_json:{exc}") from exc

    if not isinstance(root, dict):
        raise RuntimeError("model_output_not_object")

    err = _validate_spec_root(root)
    if err:
        raise RuntimeError(f"invalid_spec:{err}")

    summary = root.get("teacher_summary")
    if not isinstance(summary, str) or not summary.strip():
        raise RuntimeError("invalid_spec:teacher_summary")

    teacher_summary = summary.strip()
    spec_body = {k: v for k, v in root.items() if k != "teacher_summary"}
    return spec_body, teacher_summary


def analyze_task_structured_or_fallback(
    image_bytes: bytes, solution_code: str, task_family: str
) -> StructuredAnalyzeOutcome:
    """Multimodal structured ingest; never raises — safe for FastAPI BackgroundTasks."""
    try:
        spec_body, teacher_summary = analyze_task_structured(image_bytes, solution_code, task_family)
    except ValueError:
        stub = "(анализ недоступен: ключ Claude не настроен)"
        return StructuredAnalyzeOutcome(
            teacher_summary=stub,
            spec_json=None,
            spec_status="skipped",
            spec_error="claude_key_missing",
        )
    except RuntimeError as exc:
        msg = str(exc)
        loose_summary = analyze_task_or_fallback(image_bytes, solution_code)
        return StructuredAnalyzeOutcome(
            teacher_summary=loose_summary,
            spec_json=None,
            spec_status="failed",
            spec_error=msg[:500],
        )

    try:
        canonical = json.dumps(spec_body, ensure_ascii=False)
    except (TypeError, ValueError) as exc:
        loose_summary = analyze_task_or_fallback(image_bytes, solution_code)
        return StructuredAnalyzeOutcome(
            teacher_summary=loose_summary,
            spec_json=None,
            spec_status="failed",
            spec_error=f"json_serialize:{exc}"[:500],
        )

    return StructuredAnalyzeOutcome(
        teacher_summary=teacher_summary,
        spec_json=canonical,
        spec_status="ok",
        spec_error=None,
    )


# ---------------------------------------------------------------------------
# Public API — task analysis
# ---------------------------------------------------------------------------


def analyze_task(image_bytes: bytes, solution_code: str) -> str:
    """Sends the task screenshot + teacher's solution to Claude for pre-analysis.

    Returns a structured string describing the task, the correct approach, and
    typical student mistakes. This is stored in tasks.ai_analysis and later
    injected as context into every student-feedback prompt for this task.

    Raises ValueError if the API key is not configured.
    Raises RuntimeError on any Claude API or network failure.
    """
    client = _client()
    # [AI-INTERACTION] Multimodal call: image (task screenshot) + text (solution + prompt).
    prompt = _ANALYSIS_PROMPT_TEMPLATE.format(solution_code=solution_code or "(решение не указано)")
    image_source = _image_source_from_bytes(image_bytes)
    try:
        response = client.messages.create(
            model=_CLAUDE_MODEL,
            max_tokens=2500,
            cache_control={"type": "ephemeral"},
            thinking={"type": "adaptive"},
            messages=[
                {
                    "role": "user",
                    "content": [
                        {"type": "image", "source": image_source},
                        {"type": "text", "text": prompt},
                    ],
                }
            ],
        )
        return _extract_text_response(response)
    except Exception as exc:
        raise RuntimeError(f"Claude analyze_task call failed: {exc}") from exc


def analyze_task_or_fallback(image_bytes: bytes, solution_code: str) -> str:
    """Convenience wrapper for analyze_task that never raises — returns a stub on failure."""
    # [VIBE-CHECK] Monitor fallback frequency — high rate signals missing key or quota exhaustion.
    try:
        return analyze_task(image_bytes, solution_code)
    except ValueError:
        return "(анализ недоступен: ключ Claude не настроен)"
    except RuntimeError:
        return "(анализ недоступен: ошибка сети или сервиса Claude)"


# ---------------------------------------------------------------------------
# Public API — student feedback
# ---------------------------------------------------------------------------


def get_student_feedback(
    solution_text: str,
    task_type: str = "",
    task_analysis: str = "",
) -> str:
    """Sends the student's solution to Claude and returns a supportive teacher hint.

    task_analysis (pre-generated by analyze_task) is injected as context so Claude
    already knows the task description, correct approach, and typical mistakes —
    this makes the hint significantly more targeted than a generic prompt.

    Deliberately never includes the correct answer — the system prompt enforces
    a Socratic, hint-only style so the student must still do the cognitive work.

    Raises ValueError if the API key has not been configured.
    Raises RuntimeError on any Claude API or network failure.
    """
    client = _client()
    # [AI-INTERACTION] Single-turn generation with optional pre-analysis context.
    task_context = f"Тип задания: {task_type}\n\n" if task_type else ""
    analysis_context = (
        f"Предварительный анализ задачи (описание, правильный подход, типичные ошибки):\n"
        f"{task_analysis}\n\n"
        if task_analysis
        else ""
    )
    prompt = (
        f"{task_context}"
        f"{analysis_context}"
        f"Ответ/код ученика:\n{solution_text}"
    )

    try:
        response = client.messages.create(
            model=_CLAUDE_MODEL,
            max_tokens=900,
            cache_control={"type": "ephemeral"},
            thinking={"type": "adaptive"},
            system=_FEEDBACK_SYSTEM_PROMPT,
            messages=[{"role": "user", "content": prompt}],
        )
        return _extract_text_response(response)
    except Exception as exc:
        raise RuntimeError(f"Claude API call failed: {exc}") from exc


def get_feedback_or_fallback(
    solution_text: str,
    task_type: str = "",
    task_analysis: str = "",
) -> str:
    """Convenience wrapper that always returns a string — never raises.

    Returns the AI feedback on success, or a user-facing fallback message on any
    failure (missing key, network error, quota exceeded, etc.) so callers never
    have to guard against exceptions.
    """
    # [VIBE-CHECK] Monitor fallback frequency in production — high rate means key is missing or quota hit.
    try:
        return get_student_feedback(solution_text, task_type, task_analysis)
    except ValueError:
        return (
            "⚠️ ИИ-подсказки временно недоступны: ключ Claude не настроен. "
            "Спроси учителя напрямую!"
        )
    except RuntimeError:
        return (
            "⚠️ Не удалось получить подсказку от учителя — проблема с сетью или сервисом Claude. "
            "Попробуй отправить решение ещё раз позже."
        )
