"""Adapter for «Информатика. Углублённый уровень. 10 класс» (Д. Ю. Кононов, МФТИ-Физтех, 2025).

Layout cues this textbook gives us:
- Pages are single-column, 613×795 pt.
- A paragraph starts with `§ N. Title` on its own line near the top of the page.
- Inside each paragraph: a short «Ключевые термины:» block, then prose with embedded
  definitions written as «Термин — определение.» (em-dash). Sometimes an inline
  biographical card with a portrait, signalled by «ФИО (года–жизни)».
- The paragraph ends with «ВОПРОСЫ И ЗАДАНИЯ» (case actually drifts a lot in the PDF's
  small-caps font, so we match permissively) followed by a numbered list «1. … 2. …».
- Page headers («§ N. Title», «1 ГЛАВА …») repeat on every page — we strip them.
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Iterable

from ..core import TextBlock, ImageCrop, TableCrop, CodeCrop
from ..layout import layout_hint_for
from .base import Adapter, Chunk, Section


SECTION_HEADER_RE = re.compile(r"^[§§][\s ]*(\d+)\.\s*(.+?)$")
# The «ВОПРОСЫ И ЗАДАНИЯ» heading uses small-caps; the PDF extracts it with weird
# alternating case («ВОпРОсы И зАДАНИя»). Match the canonical form by uppercasing.
QUESTIONS_MARKER = "ВОПРОСЫ И ЗАДАНИЯ"
# Other markers the author actually uses besides the standard one (audit of all 33 §):
# «УПРАЖНЕНИЯ», «ВОПРОСЫ ДЛЯ РАЗМЫШЛЕНИЯ», «КЛЮЧЕВЫЕ ВОПРОСЫ», «ПРАКТИЧЕСКИЕ ЗАДАНИЯ».
QUESTIONS_MARKER_VARIANTS = (
    "ВОПРОСЫ И ЗАДАНИЯ",
    "ВОПРОСЫ ДЛЯ РАЗМЫШЛЕНИЯ",
    "КЛЮЧЕВЫЕ ВОПРОСЫ",
    "ПРАКТИЧЕСКИЕ ЗАДАНИЯ",
    "УПРАЖНЕНИЯ",
)
KEY_TERMS_RE = re.compile(r"^ключевые\s+термины\s*:", re.IGNORECASE)
# Split a string with numbered items «1. … 2. … 3. …» into a list of (num, text).
# We do this AFTER the questions marker is detected, so it never fires on body prose.
TASK_SPLIT_RE = re.compile(r"(?:^|\s)(\d{1,2})[.)]\s+")
# Page-footer noise lines: «2025_09_11_Информатика…», bare page numbers, etc.
PAGE_NOISE_RE = re.compile(r"^(2025_\d+_\d+_|\d+\s*$)")
# Definition: «Термин — определение…» where «—» is em-dash and the term is a short
# noun phrase (≤ 5 words) starting with a capital letter.
DEFINITION_RE = re.compile(r"^([А-ЯЁ][А-Яа-яёЁ\s]{2,80}?)\s+—\s+(.+)$")
# Biography card opening line: «Сергей Алексеевич Лебедев (1902–1974)».
BIO_HEADER_RE = re.compile(r"^([А-ЯЁ][а-яё]+(?:\s+[А-ЯЁ][а-яё]+){1,3})\s*\((\d{4})[-–](\d{4})\)\s*$")


@dataclass
class KononovAdapter:
    publisher: str = "kononov"
    title: str = "Информатика. Углублённый уровень. 10 класс"
    grade: str = "10"
    source_info: str = "Кононов Д. Ю., МФТИ — Физтех, 2025"
    # Filled per-section; we rotate the buffer as soon as we see the next § header.
    _current: Section | None = field(default=None, init=False, repr=False)

    def parse(
        self,
        pages: Iterable[tuple[int, list[TextBlock], list[ImageCrop], list[TableCrop], list[CodeCrop]]],
    ) -> list[Section]:
        sections: list[Section] = []
        in_questions = False
        seen_section_nums: set[int] = set()  # dedupe §-header echoes that repeat at every page top

        for page_tup in pages:
            # Backwards compat — older iter_pages yielded 3-tuples.
            if len(page_tup) == 3:
                page_idx, blocks, images = page_tup
                tables: list[TableCrop] = []
                codes: list[CodeCrop] = []
            else:
                page_idx, blocks, images, tables, codes = page_tup

            # Track which embedded images have been consumed (by portraits or biographies).
            # Anything left over gets emitted as a standalone `image` chunk after the
            # page's text blocks — this is how the figures of глав 4 (топологии сетей),
            # 13 (диаграммы Эйлера), 23-25 (массивы, сортировки) reach the lesson.
            used_image_ids: set[int] = set()
            # Pre-extract portraits on this page so we can attach them when we see the
            # neighbouring biography text block.
            page_portraits: list[ImageCrop] = [
                im for im in images
                if im.box.width < im.box.page_w * 0.35
                and (im.box.y1 - im.box.y0) > 60
                and im.box.cx < im.box.page_w * 0.5    # left-of-centre column
            ]
            # Pair each portrait with the text block that sits next to it (same Y band,
            # starts to the right of the portrait). That block is the biography card; the
            # main loop will skip it because we render it now and add its id to `skip_block_ids`.
            skip_block_ids: set[int] = set()
            for crop in page_portraits:
                bio_block = None
                for b in blocks:
                    if id(b) in skip_block_ids:
                        continue
                    # vertical overlap, text starts to the right of portrait
                    if b.box.x0 > crop.box.x1 - 5 and abs(b.box.y0 - crop.box.y0) < 80:
                        bio_block = b
                        break
                if not bio_block or self._current is None:
                    continue
                skip_block_ids.add(id(bio_block))
                # Pull the «ФИО (года)» prefix off the front of the text for a stable filename.
                m_inline = re.match(
                    r"^([А-Яа-яёЁ\-]+(?:\s+[А-Яа-яёЁ\-]+){1,3})\s*\((\d{4})[-–](\d{4})\)",
                    bio_block.text,
                )
                slug = _slugify_name(m_inline.group(1)) if m_inline else f"fig_p{crop.page}"
                crop.suggested_name = f"p{crop.page:03d}_{slug}.png"
                self._current.chunks.append(Chunk(
                    chunk_type="image",
                    layout=layout_hint_for(crop.box),
                    image_file=crop.suggested_name,
                    caption=bio_block.text[:80].strip(),
                ))
                self._current.chunks.append(Chunk(
                    chunk_type="example",
                    layout=layout_hint_for(bio_block.box),
                    text=bio_block.text.strip(),
                ))
                used_image_ids.add(id(crop))
            if self._current is not None:
                self._current.images.extend(images)

            # Interleave tables and code crops by their Y position so they appear in
            # roughly book order with the text blocks. We don't try to deduplicate the
            # paragraph text those table/code crops contain — pdfplumber's text extractor
            # already pulled the same characters into `blocks`, but having them rendered
            # as a structured TableBlock/CodeBlock on top is a strict UX improvement;
            # the lone duplicate text chunk just renders as a paragraph next to its
            # structured counterpart.
            structured: list[tuple[float, str, object]] = []
            for tc in tables:
                structured.append((tc.box.y0, "table", tc))
            for cc in codes:
                structured.append((cc.box.y0, "code", cc))
            structured.sort(key=lambda t: t[0])

            for block in blocks:
                if id(block) in skip_block_ids:
                    continue
                # Drain structured crops that sit above the current block.
                while structured and structured[0][0] < block.box.y0 and self._current is not None:
                    _, kind, item = structured.pop(0)
                    self._append_structured(kind, item)
                raw = block.text.strip()
                if not raw or PAGE_NOISE_RE.match(raw):
                    continue

                # Strip running chapter title that appears at the top of every chapter page.
                if re.match(r"^\d\s+ГЛАВА\s+", raw, re.IGNORECASE):
                    continue

                # Section header? It's a §-marker either at the start of the line or as the
                # only thing in this block; allow trailing extra text glued by the line grouper
                # (e.g. «§ 1. Концепция технологического развития Ключевые термины: ...»).
                m = SECTION_HEADER_RE.match(raw)
                if m:
                    num = int(m.group(1))
                    if num in seen_section_nums:
                        # Echo on a continuation page. But the body of the echo line may carry
                        # genuine new text after the §-prefix — fall through and treat the
                        # remainder as a normal paragraph.
                        tail = m.group(2).strip()
                        # Drop the running title that matches the section we already opened.
                        if (
                            self._current
                            and tail.lower().startswith(self._current.title.lower())
                        ):
                            tail = tail[len(self._current.title):].strip()
                        if tail and self._current is not None:
                            self._handle_body_line(tail, block, page_portraits)
                        continue
                    seen_section_nums.add(num)
                    if self._current is not None:
                        sections.append(self._current)
                    title = m.group(2).strip()
                    # If the line glued the «Ключевые термины:» strip onto the title, split.
                    key_idx = title.lower().find("ключевые термины")
                    section_title = title
                    tail_after_title: str | None = None
                    if key_idx > 0:
                        section_title = title[:key_idx].strip().rstrip("•·,-—.")
                        tail_after_title = title[key_idx:].strip()
                    self._current = Section(number=f"§ {num}", title=section_title)
                    in_questions = False
                    if tail_after_title:
                        self._current.chunks.append(Chunk(
                            chunk_type="text",
                            layout="left",
                            text=tail_after_title,
                        ))
                    continue

                if self._current is None:
                    continue  # pre-paragraph matter, skip

                # Detect the questions section header. pdfplumber glues the last sentence of
                # body text, the marker and the first numbered question into ONE TextBlock
                # («…ответственность. ВОПРОСЫ И ЗАДАНИЯ Назовите виды… 1. 2. Какие…»), so we
                # search the marker anywhere in the block but only treat the tail as tasks
                # if it actually looks like a numbered list. Anything before the marker
                # stays as body text in its own chunk.
                upper = raw.upper()
                marker_hit = None
                for mk in QUESTIONS_MARKER_VARIANTS:
                    idx = upper.find(mk)
                    if idx != -1:
                        marker_hit = (mk, idx)
                        break
                if marker_hit:
                    mk, idx = marker_hit
                    head = raw[:idx].strip().rstrip(".,;:—-")
                    tail = raw[idx + len(mk):].strip()
                    if head and not _looks_like_task_list(head):
                        self._current.chunks.append(Chunk(
                            chunk_type="text",
                            layout=layout_hint_for(block.box),
                            text=head,
                        ))
                    in_questions = True
                    if tail and _looks_like_task_list(tail):
                        self._emit_tasks(tail, block)
                    continue

                if in_questions:
                    # Inside the tail of the paragraph, blocks come in two flavours:
                    # - real numbered questions «1. … 2. …» → task_refs;
                    # - body prose continuation (running heading echo, an example listing
                    #   numbered as «1. init …») → keep as text.
                    if _looks_like_task_list(raw):
                        self._emit_tasks(raw, block)
                    else:
                        self._current.chunks.append(Chunk(
                            chunk_type="text",
                            layout=layout_hint_for(block.box),
                            text=raw,
                        ))
                    continue

                # Key terms: «Ключевые термины: • a, • b, …»
                if KEY_TERMS_RE.match(raw):
                    self._current.chunks.append(Chunk(
                        chunk_type="text",
                        layout=layout_hint_for(block.box),
                        text=raw,
                    ))
                    continue

                self._handle_body_line(raw, block, page_portraits)

            # Drain any structured items that sat below the last text block on the page.
            while structured and self._current is not None:
                _, kind, item = structured.pop(0)
                self._append_structured(kind, item)

            # Any image that didn't get paired with a biography gets emitted as a
            # standalone figure with auto-generated caption. We skip tiny sliver crops
            # (decorative bullets, small icons) and crops that overlap large amounts of
            # whitespace (background scans).
            if self._current is not None:
                figure_n = sum(
                    1 for c in self._current.chunks if c.chunk_type == "image"
                ) + 1
                for crop in images:
                    if id(crop) in used_image_ids:
                        continue
                    w = crop.box.width
                    h = crop.box.y1 - crop.box.y0
                    if w < 50 or h < 50:
                        continue  # decorative bullet / small icon
                    if w / crop.box.page_w > 0.95 and h / crop.box.page_h > 0.95:
                        continue  # full-page scan background
                    name = f"p{crop.page:03d}_fig{figure_n}.png"
                    crop.suggested_name = name
                    self._current.chunks.append(Chunk(
                        chunk_type="image",
                        layout=layout_hint_for(crop.box),
                        image_file=name,
                        caption=f"Рис. {self._current.number.replace('§ ', '')}.{figure_n}",
                    ))
                    figure_n += 1

        if self._current is not None:
            sections.append(self._current)
            self._current = None
        return sections

    # ── helpers ──────────────────────────────────────────────────────────────

    def _append_structured(self, kind: str, item: object) -> None:
        """Render a TableCrop / CodeCrop as the appropriate Chunk on the current section.

        Strict quality filters live here, not in core: the core can keep being permissive
        and individual adapters decide what to accept.
        """
        if self._current is None:
            return
        if kind == "table":
            tc: TableCrop = item   # type: ignore[assignment]
            rows = tc.rows
            if not rows:
                return
            # Require ≥ 50 % of cells to be non-empty AND at least 2 rows with content —
            # filters out aligned-text pseudo-tables that pdfplumber happily detects.
            total = sum(len(r) for r in rows)
            filled = sum(1 for r in rows for c in r if (c or "").strip())
            if total == 0 or filled / total < 0.5:
                return
            non_empty_rows = sum(1 for r in rows if any((c or "").strip() for c in r))
            if non_empty_rows < 2:
                return
            headers = rows[0] if any((c or "").strip() for c in rows[0]) else []
            body = rows[1:] if headers else rows
            if not body:
                return
            self._current.chunks.append(Chunk(
                chunk_type="table",
                layout=layout_hint_for(tc.box),
                headers=headers or None,
                rows=body,
            ))
        elif kind == "code":
            cc: CodeCrop = item    # type: ignore[assignment]
            code = cc.code.strip()
            # Need a meaningful body — pdfplumber's «monospace» detector fires on bit
            # strings («1010\n0011») inside number-system explanations; those aren't
            # really code listings, so demand at least 3 lines and 40 characters.
            if code.count("\n") < 2 or len(code) < 40:
                return
            self._current.chunks.append(Chunk(
                chunk_type="code",
                layout=layout_hint_for(cc.box),
                code=code,
                lang="python",
            ))

    def _emit_tasks(self, text: str, block: TextBlock) -> None:
        """Split a numbered-list string into separate task_ref chunks on the current section."""
        if not self._current:
            return
        parts = TASK_SPLIT_RE.split(text.strip())
        # `re.split` on a capturing group returns: [pre, num1, body1, num2, body2, ...]
        # `pre` is the text before the first numeric marker — in §3 / §6 / §9 the
        # author writes the first question without a number («Назовите виды …»),
        # so when `pre` looks like a question on its own, emit it as task #0.
        pre = parts[0].strip() if parts else ""
        if pre:
            low_head = pre[:30].lower()
            if (
                "?" in pre
                or any(low_head.startswith(opener) for opener in _QUESTION_OPENERS)
            ):
                hdr = SECTION_HEADER_RE.search(pre)
                if hdr:
                    pre = pre[:hdr.start()].strip().rstrip(".,;:—-")
                if pre:
                    self._current.chunks.append(_task_chunk(pre, block))
        i = 1
        while i + 1 < len(parts):
            body = parts[i + 1].strip()
            if body:
                # Stop at the next section header if it accidentally got glued onto the tail.
                hdr = SECTION_HEADER_RE.search(body)
                if hdr:
                    body = body[:hdr.start()].strip().rstrip(".,;:—-")
                if body:
                    self._current.chunks.append(_task_chunk(body, block))
            i += 2

    def _handle_body_line(
        self,
        raw: str,
        block: TextBlock,
        page_portraits: list[ImageCrop],
    ) -> None:
        """Classify a body line: biography card / definition / plain paragraph."""
        assert self._current is not None
        # Biography card opening?
        bio = BIO_HEADER_RE.match(raw)
        if bio:
            if page_portraits:
                crop = page_portraits.pop(0)
                slug = _slugify_name(bio.group(1))
                crop.suggested_name = f"p{crop.page:03d}_{slug}.png"
                self._current.chunks.append(Chunk(
                    chunk_type="image",
                    layout=layout_hint_for(crop.box),
                    image_file=crop.suggested_name,
                    caption=raw,
                ))
            self._current.chunks.append(Chunk(
                chunk_type="example",
                layout=layout_hint_for(block.box),
                text=raw,
            ))
            return

        # Definition («Термин — пояснение»). Heuristic guard: bigram term, em-dash, ≥ 60 chars.
        dm = DEFINITION_RE.match(raw)
        if dm and len(dm.group(1).split()) <= 5 and len(raw) > 60:
            self._current.chunks.append(Chunk(
                chunk_type="definition",
                layout=layout_hint_for(block.box),
                text=raw,
            ))
            return

        # Continuation of an `example` biography card opened by the previous block.
        if (
            self._current.chunks
            and self._current.chunks[-1].chunk_type == "example"
            and BIO_HEADER_RE.match(self._current.chunks[-1].text or "")
        ):
            self._current.chunks[-1].text = (
                (self._current.chunks[-1].text or "") + " " + raw
            ).strip()
            return

        self._current.chunks.append(Chunk(
            chunk_type="text",
            layout=layout_hint_for(block.box),
            text=raw,
        ))


_QUESTION_OPENERS = (
    "что ", "какой ", "какая ", "какое ", "какие ", "почему ", "зачем ",
    "когда ", "где ", "как ",
    "назовит", "опишит", "объясни", "приведит", "перечисли", "сравни",
    "укажит", "подгот", "найди", "вычислит", "построй", "выполни",
    "докажи", "решит", "напиши", "составь",
)
_IMPERATIVE_CUES = ("?", "выполни", "докажи", "решите", "решит", "напиши",
                    "составь", "приведит", "объясни", "укажит", "подгот",
                    "опредeлит", "найди", "вычислит", "построй", "сравни")


def _looks_like_task_list(text: str) -> bool:
    """A block in the «Вопросы и задания» tail is a real task list iff:

    - it starts with «1. » or «1) » (or any single-digit «N.»), OR
    - it starts with a Russian question opener («Что», «Какие», «Назовите»…) —
      Кононов sometimes prints the first question without a leading number and
      glues the numeric markers in front of the remaining ones.

    In either case the body must contain a «?» or an imperative cue so example
    numbered listings («1. инициализация…») don't slip through.
    """
    s = text.lstrip()
    if not s:
        return False
    low_full = text.lower()
    has_imperative = any(m in low_full for m in _IMPERATIVE_CUES)
    if not has_imperative:
        return False

    if s[0].isdigit():
        head = s[:10]
        if any(d in head for d in (". ", ") ", ".\t", ")\t")):
            return True

    low_head = s[:30].lower()
    if any(low_head.startswith(opener) for opener in _QUESTION_OPENERS):
        return True
    return False


def _task_chunk(question: str, block: TextBlock) -> Chunk:
    """Build a task_ref chunk; answer is left empty (auto_graded=False on the server)."""
    return Chunk(
        chunk_type="task_ref",
        layout=layout_hint_for(block.box),
        task={
            "title": question,
            "stem_html": f"<p>{question}</p>",
            "answer": "",
            "answer_type": "long",
            "widget_type": "freeform_short",
        },
    )


_TRANSLIT = str.maketrans({
    "А": "A", "Б": "B", "В": "V", "Г": "G", "Д": "D", "Е": "E", "Ё": "E",
    "Ж": "Zh", "З": "Z", "И": "I", "Й": "Y", "К": "K", "Л": "L", "М": "M",
    "Н": "N", "О": "O", "П": "P", "Р": "R", "С": "S", "Т": "T", "У": "U",
    "Ф": "F", "Х": "Kh", "Ц": "Ts", "Ч": "Ch", "Ш": "Sh", "Щ": "Sch",
    "Ъ": "", "Ы": "Y", "Ь": "", "Э": "E", "Ю": "Yu", "Я": "Ya",
    "а": "a", "б": "b", "в": "v", "г": "g", "д": "d", "е": "e", "ё": "e",
    "ж": "zh", "з": "z", "и": "i", "й": "y", "к": "k", "л": "l", "м": "m",
    "н": "n", "о": "o", "п": "p", "р": "r", "с": "s", "т": "t", "у": "u",
    "ф": "f", "х": "kh", "ц": "ts", "ч": "ch", "ш": "sh", "щ": "sch",
    "ъ": "", "ы": "y", "ь": "", "э": "e", "ю": "yu", "я": "ya",
    " ": "_",
})


def _slugify_name(fullname: str) -> str:
    """«Сергей Алексеевич Лебедев» → «lebedev» (last token, ASCII)."""
    parts = fullname.strip().split()
    last = parts[-1] if parts else "person"
    return last.translate(_TRANSLIT).lower()
