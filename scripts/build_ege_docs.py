"""Build the docs/ege/ Obsidian vault: one numbered markdown per task.

Merges per-task data from:
  - data/templates/task_{N}.draft.json     (invariants + question/answer clusters)
  - data/templates/task_{N}.polished.json  (slot value buckets)

into a single readable file at:
  - docs/ege/{NN}_{family_slug}.md

Plus a vault index at docs/ege/00_INDEX.md that wiki-links every task page and
groups them by what shared builder / resolver kit they will reuse.

Why a dedicated builder rather than extending polish_corpus.py: the polish script
runs on raw corpus data and stays a pure "data → stats" pipeline; this script
runs on the *derived* artifacts and is a "stats → vault" pipeline. Keeping them
separate means we can re-shoot one without re-running the other, and the vault
output is versioned (under docs/) while the inputs stay in the gitignored
data/templates/ scratch space.

Usage:
  python scripts/build_ege_docs.py              # rebuild every task we have data for
  python scripts/build_ege_docs.py --task 13    # rebuild a single page
"""
from __future__ import annotations

import argparse
import json
import logging
import sys
from dataclasses import dataclass
from pathlib import Path

log = logging.getLogger("build_ege_docs")

DEFAULT_DATA_DIR = Path("data/templates")
DEFAULT_OUT_DIR = Path("docs/ege")


# ── Task → family / slug / title catalogue ──────────────────────────────────
# Source: docs/EGE_CONSTRUCTOR_PLAN.md ("27 семейств КЕГЭ — карта реюза" + agreed
# UI taxonomy). Centralised here so renumbering/renaming a family is one diff.
@dataclass(frozen=True)
class FamilyInfo:
    family: str           # task_family slug used in template_engine.py
    slug: str             # short slug for the filename (without task number prefix)
    title: str            # human title shown at the top of the page
    summary: str          # one-line "what this task is about"
    tags: tuple[str, ...]
    related_families: tuple[str, ...] = ()  # other task families this one shares code with


_FAMILIES: dict[int, FamilyInfo] = {
    1:  FamilyInfo("ege-graph-shortest",     "graph_shortest",     "Информационные модели: граф/таблица дорог",
                   "Кратчайший путь по таблице расстояний между узлами.",
                   ("ege", "graphs"),
                   ("oge-shortest-path-table", "ege-count-paths")),
    4:  FamilyInfo("ege-fano-unknown-code",  "fano_unknown_code",  "Условие Фано — неизвестный код",
                   "Дан набор кодов на N букв; найти min/max длину недостающего, при которой набор остаётся префиксным.",
                   ("ege", "coding"),
                   ("oge-decoding-fano",)),
    7:  FamilyInfo("ege-encoding-volume",    "encoding_volume",    "Объём кодирования (изображение / звук / видео)",
                   "Растровое изображение, звук, видео — посчитать объём, экономию трафика, время передачи.",
                   ("ege", "encoding"),
                   ("ege-bit-encoding",)),
    8:  FamilyInfo("ege-word-list",          "word_list",          "Слова в алфавитном порядке",
                   "Все K-буквенные слова из алфавита, упорядоченные лексикографически; найти позицию или N-е по условию.",
                   ("ege", "combinatorics"),
                   ("ege-string-search",)),
    9:  FamilyInfo("ege-xlsx-rows",          "xlsx_rows",          "Excel — строки с условиями",
                   "Файл xlsx со строками натуральных чисел; найти строки, удовлетворяющие набору условий.",
                   ("ege", "data-file"),
                   ("ege-file-tuples", "ege-file-sort")),
    11: FamilyInfo("ege-bit-encoding",       "bit_encoding",       "Битовое кодирование (серийные номера / логины)",
                   "Алфавит из N символов, M записей, ограничение по памяти; найти min длину / max количество / биты на символ.",
                   ("ege", "encoding"),
                   ("ege-encoding-volume",)),
    13: FamilyInfo("ege-network-mask",       "network_mask",       "Сети, маски, broadcast",
                   "Сеть задана IP-адресом и маской; найти наибольший/наименьший IP, broadcast, число узлов и т.д.",
                   ("ege", "networks"),
                   ()),
    14: FamilyInfo("ege-bases-poly",         "bases_poly",         "Системы счисления — многочлен в базе k",
                   "Выражение вида Σ aᵢ·kⁿⁱ ± const в базе k; считать нули/чётные цифры/сумму, искать x.",
                   ("ege", "bases"),
                   ("oge-number-systems",)),
    17: FamilyInfo("ege-file-tuples",        "file_tuples",        "Файл чисел — пары/тройки с условием",
                   "Текстовый файл из N чисел; найти пары/тройки по composable condition_builder.",
                   ("ege", "data-file"),
                   ("ege-xlsx-rows", "ege-file-sort", "ege-string-search")),
}


def _family_for(task_number: int) -> FamilyInfo:
    """Catalogue fallback for task numbers we haven't curated yet — keeps the script
    resilient if someone scrapes a new number before adding it here."""
    if task_number in _FAMILIES:
        return _FAMILIES[task_number]
    return FamilyInfo(
        family=f"ege-task-{task_number}",
        slug=f"task_{task_number}",
        title=f"Задание №{task_number}",
        summary="_(описание пока не зафиксировано в каталоге `_FAMILIES`)_",
        tags=("ege",),
    )


def _page_filename(task_number: int, info: FamilyInfo) -> str:
    return f"{task_number:02d}_{info.slug}.md"


# ── Render helpers ──────────────────────────────────────────────────────────

_KIND_LABEL = {
    "ipv4":       "IP-адреса",
    "ipv4_mask":  "Маски сети",
    "binary":     "Двоичные строки",
    "hex":        "16-ричные числа",
    "power":      "Степени",
    "big_int":    "Целые ≥ 100",
    "small_int":  "Целые 0..99",
}


def _bucket_line(bucket: dict, total: int) -> str:
    pct = bucket["fraction"] * 100
    return f"- `{bucket['value']}` — {bucket['dump_count']}/{total} ({pct:.1f}%)"


def _frontmatter(task_number: int, info: FamilyInfo, draft: dict, polish: dict) -> str:
    related_lines = "\n".join(
        f'  - "[[{n:02d}_{_FAMILIES[n].slug}]]"'
        for n in sorted(_FAMILIES)
        if _FAMILIES[n].family in info.related_families
    )
    related_block = f"related:\n{related_lines}\n" if related_lines else "related: []\n"
    tags = ", ".join(info.tags)
    return (
        "---\n"
        f"task_number: {task_number}\n"
        f"family: {info.family}\n"
        f"exam_track: ege\n"
        f"status: draft\n"
        f"corpus_size: {polish.get('corpus_size', draft.get('corpus_size', 0))}\n"
        f"tags: [{tags}]\n"
        f"{related_block}"
        "---\n"
    )


def _render_invariants(draft: dict) -> list[str]:
    invs = draft.get("invariant_paragraphs") or []
    if not invs:
        return [
            "## Инвариант (теоретическая часть)",
            "",
            "_В корпусе нет предложения, встречающегося в ≥40% вариантов. Авторы расходятся в формулировках —",
            "при ручной доводке шаблона объедини близкие редакции в один литерал._",
            "",
        ]
    lines = [
        "## Инвариант (теоретическая часть)",
        "",
        "Эти предложения встречаются в ≥40% корпуса — берём их в `stem_template` как литерал:",
        "",
    ]
    for s in invs:
        lines.append(f"> {s}")
        lines.append("")
    return lines


def _render_slot(slot: dict, corpus_size: int) -> list[str]:
    kind = slot["kind"]
    label = _KIND_LABEL.get(kind, kind)
    lines = [
        f"### `{kind}` — {label}",
        "",
        f"Различных значений: **{slot['distinct_values']}**, вхождений: **{slot['total_occurrences']}**.",
        "",
    ]
    if slot.get("numeric"):
        n = slot["numeric"]
        lines += [
            f"**Числовое распределение:** min={n['min']}, p10={n['p10']}, "
            f"median={n['median']}, p90={n['p90']}, max={n['max']} "
            f"(на {n['sample_count']} вхождений).",
            "",
        ]
    bmin, bmax = slot.get("boundary_min"), slot.get("boundary_max")
    if bmin and bmax:
        pct_min = bmin["fraction"] * 100
        pct_max = bmax["fraction"] * 100
        lines += [
            f"**Границы корпуса:** мин `{bmin['value']}` ({bmin['dump_count']}/{corpus_size}, "
            f"{pct_min:.1f}%), макс `{bmax['value']}` ({bmax['dump_count']}/{corpus_size}, "
            f"{pct_max:.1f}%).",
            "",
        ]
    if slot["frequent"]:
        lines += ["🟢 **Частые** (≥30% корпуса) — кандидаты в `default`:", ""]
        for b in slot["frequent"]:
            lines.append(_bucket_line(b, corpus_size))
        lines.append("")
    if slot["common"]:
        lines += ["🟡 **Обычные** (≥5% корпуса) — кандидаты в `options` enum:", ""]
        for b in slot["common"][:12]:
            lines.append(_bucket_line(b, corpus_size))
        if len(slot["common"]) > 12:
            lines.append(f"- _…ещё {len(slot['common']) - 12} значений в этом ведре_")
        lines.append("")
    if slot["long_tail_count"]:
        lines += [
            f"🔵 **Длинный хвост** — {slot['long_tail_count']} значений, каждое в 2+ вариантах:",
            "",
        ]
        for b in slot["long_tail_examples"]:
            lines.append(_bucket_line(b, corpus_size))
        lines.append("")
    if slot["singleton_count"]:
        lines += [
            f"⚠ **Одиночки** — {slot['singleton_count']} значений по одному вхождению. "
            "Скорее всего шум корпуса (опечатки авторов, литеральные «например, X»):",
            "",
        ]
        for b in slot["singleton_examples"]:
            lines.append(_bucket_line(b, corpus_size))
        lines.append("")
    return lines


def _render_clusters(label: str, clusters: list[dict], limit: int = 12) -> list[str]:
    if not clusters:
        return [f"## {label}", "", "_Не выделилось кластеров._", ""]
    lines = [f"## {label}", ""]
    for c in clusters[:limit]:
        lines.append(f"**[{c['size']} вариантов]** {c['example']}")
        lines.append("")
    if len(clusters) > limit:
        lines.append(f"_…ещё {len(clusters) - limit} кластеров отброшено для краткости._")
        lines.append("")
    return lines


def _render_related(info: FamilyInfo) -> list[str]:
    if not info.related_families:
        return []
    targets = []
    for n, family_info in _FAMILIES.items():
        if family_info.family in info.related_families:
            targets.append(f"- [[{_page_filename(n, family_info).removesuffix('.md')}]] — {family_info.title}")
    if not targets:
        return []
    return ["## Связанные семейства", "", *targets, ""]


def _render_placeholders() -> list[str]:
    return [
        "## Резолвер (ручная доводка)",
        "",
        "_Здесь руками опиши формулу/алгоритм, который из слотов считает `canonical_answer`. "
        "Псевдокод или ссылка на функцию в `template_engine.py`._",
        "",
        "## Открытые вопросы",
        "",
        "- [ ] Какие `question_kind` оставить, какие выкинуть как шум?",
        "- [ ] Какие `answer_format` enum-варианты нужны учителю?",
        "- [ ] Литералы (выбросы) — добавить guard, чтобы их не путать со слотами.",
        "",
    ]


def _render_page(task_number: int, draft: dict, polish: dict) -> str:
    info = _family_for(task_number)
    corpus = polish.get("corpus_size") or draft.get("corpus_size", 0)
    lines: list[str] = []
    lines.append(_frontmatter(task_number, info, draft, polish))
    lines += [
        f"# Задание №{task_number} — {info.title}",
        "",
        f"> {info.summary}",
        "",
        f"Семейство: `{info.family}` · Корпус: **{corpus}** вариантов с kompege.ru.",
        "",
        "См. также: [[00_INDEX]], [[../EGE_CONSTRUCTOR_PLAN]].",
        "",
    ]
    lines += _render_invariants(draft)
    lines += ["## Слоты — распределение значений", ""]
    for slot in polish.get("slots", []):
        lines += _render_slot(slot, corpus)
    lines += _render_clusters("Question kinds (что найти)", draft.get("question_clusters", []))
    lines += _render_clusters("Answer formats (как записать)", draft.get("answer_format_clusters", []))
    lines += _render_related(info)
    lines += _render_placeholders()
    return "\n".join(lines)


# ── Index ───────────────────────────────────────────────────────────────────

def _render_index(known: list[tuple[int, FamilyInfo, int]]) -> str:
    """known: list of (task_number, FamilyInfo, corpus_size)."""
    lines = [
        "---",
        "title: ЕГЭ — индекс семейств",
        "tags: [ege, index]",
        "---",
        "",
        "# ЕГЭ информатика — индекс семейств",
        "",
        "Каждая страница — одно задание (1..27) с инвариантным текстом, слотами учителя, кластерами",
        "формулировок и связями с другими номерами, которые делят builder / резолвер.",
        "",
        "См. также общий план: [[../EGE_CONSTRUCTOR_PLAN]].",
        "",
        "## Готовые страницы",
        "",
        "| # | Семейство | Корпус | Заголовок |",
        "|---|---|---:|---|",
    ]
    for task_number, info, corpus in known:
        page = _page_filename(task_number, info).removesuffix(".md")
        lines.append(f"| {task_number} | `{info.family}` | {corpus} | [[{page}]] — {info.title} |")
    lines += [
        "",
        "## Группы реюза (общий builder / резолвер)",
        "",
        "Эти кучки делят кода больше всего — когда дойдём до реализации, начинаем с самой большой:",
        "",
        "- **`executor_builder v2`** — будет открывать №5, №12, №16, №22, №23 одной волной.",
        "- **`condition_builder`** — net-new shared компонент: №3, №8, №9, №10, №17, №23, №25, №27.",
        "- **`GeneratePanel`** — режим генерации файла: №9, №10, №17, №24, №25, №26, №27.",
        "- **Фано-механика** — №2 ОГЭ и [[04_fano_unknown_code|№4 ЕГЭ]] делят `_is_fano` и `_parse_codes`.",
        "- **Граф-субстрат** — ОГЭ №4 / №9 и [[01_graph_shortest|КЕГЭ №1]] делят Дейкстру/DP по DAG.",
        "",
        "## Ещё не собрано",
        "",
        "Чтобы добавить новый номер: спарси корпус скриптом `scripts/scrape_kompege`, прогони",
        "`analyse_task_corpus` + `polish_corpus`, дополни таблицу `_FAMILIES` в",
        "`scripts/build_ege_docs.py` и перезапусти этот скрипт.",
        "",
    ]
    return "\n".join(lines)


# ── Orchestrator ────────────────────────────────────────────────────────────

def _load_json(path: Path) -> dict | None:
    if not path.exists():
        return None
    try:
        return json.loads(path.read_text("utf-8"))
    except (OSError, ValueError) as e:
        log.warning("skip %s: %s", path, e)
        return None


def build_page(task_number: int, *, data_dir: Path, out_dir: Path) -> Path | None:
    draft = _load_json(data_dir / f"task_{task_number}.draft.json")
    polish = _load_json(data_dir / f"task_{task_number}.polished.json")
    if not draft or not polish:
        log.error("[task %d] missing inputs (draft=%s, polish=%s)",
                  task_number, bool(draft), bool(polish))
        return None
    info = _family_for(task_number)
    out_dir.mkdir(parents=True, exist_ok=True)
    page_path = out_dir / _page_filename(task_number, info)
    page_path.write_text(_render_page(task_number, draft, polish), "utf-8")
    log.info("[task %d] → %s", task_number, page_path)
    return page_path


def discover_tasks(data_dir: Path) -> list[int]:
    nums = set()
    for path in data_dir.glob("task_*.polished.json"):
        try:
            nums.add(int(path.name.removeprefix("task_").removesuffix(".polished.json")))
        except ValueError:
            continue
    return sorted(nums)


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Build docs/ege/ from data/templates/")
    p.add_argument("--task", type=int, help="Single task")
    p.add_argument("--tasks", type=str, help="Comma-separated task numbers")
    p.add_argument("--data-dir", type=Path, default=DEFAULT_DATA_DIR)
    p.add_argument("--out", type=Path, default=DEFAULT_OUT_DIR)
    p.add_argument("--no-index", action="store_true", help="Skip 00_INDEX.md")
    args = p.parse_args(argv)

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")

    if args.tasks:
        nums = [int(n) for n in args.tasks.split(",") if n.strip()]
    elif args.task is not None:
        nums = [args.task]
    else:
        nums = discover_tasks(args.data_dir)
    if not nums:
        log.error("no inputs found in %s", args.data_dir)
        return 1

    built: list[tuple[int, FamilyInfo, int]] = []
    for n in sorted(nums):
        if build_page(n, data_dir=args.data_dir, out_dir=args.out):
            polish = _load_json(args.data_dir / f"task_{n}.polished.json") or {}
            built.append((n, _family_for(n), polish.get("corpus_size", 0)))

    if built and not args.no_index:
        index_path = args.out / "00_INDEX.md"
        index_path.write_text(_render_index(built), "utf-8")
        log.info("wrote %s (%d tasks indexed)", index_path, len(built))
    return 0


if __name__ == "__main__":
    sys.exit(main())
