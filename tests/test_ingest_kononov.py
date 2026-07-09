"""Unit tests for the Kononov PDF adapter.

The CLI is dev-only; we don't run it against the real PDF in CI. These tests pin the
pure-function behaviour of the adapter — task splitting, section dedup, layout hint —
so future tweaks don't silently regress.
"""
from __future__ import annotations

from scripts.ingest_pdf.adapters.kononov import KononovAdapter
from scripts.ingest_pdf.core import TextBlock
from scripts.ingest_pdf.layout import BoxOnPage, layout_hint_for


def _box(x0=40, y0=100, x1=560, y1=140, page_w=613, page_h=795) -> BoxOnPage:
    return BoxOnPage(x0, y0, x1, y1, page_w, page_h)


def _block(text: str, x0=40, y0=100, x1=560, y1=140, size=10.0) -> TextBlock:
    return TextBlock(page=1, text=text, box=_box(x0, y0, x1, y1), avg_font_size=size)


def _pages(blocks, images=None):
    yield 1, blocks, images or []


def test_section_header_starts_a_section():
    a = KononovAdapter()
    secs = a.parse(_pages([
        _block("§ 1. Концепция технологического развития"),
        _block("В мае 2023 ..."),
    ]))
    assert len(secs) == 1
    assert secs[0].number == "§ 1"
    assert "Концепция" in secs[0].title


def test_section_header_echo_does_not_open_new_section():
    """Page-top echoes of the same § header must be suppressed."""
    a = KononovAdapter()
    secs = a.parse(_pages([
        _block("§ 1. Concept"),
        _block("Body line 1"),
        _block("§ 1. Concept"),  # echo on the next page
        _block("Body line 2"),
    ]))
    assert len(secs) == 1
    # Two body chunks (one per real paragraph), no extra section.
    body_chunks = [c for c in secs[0].chunks if c.chunk_type == "text"]
    assert any("Body line 1" in (c.text or "") for c in body_chunks)
    assert any("Body line 2" in (c.text or "") for c in body_chunks)


def test_questions_marker_splits_into_tasks():
    """«ВОпРОсы И зАДАНИя 1. … 2. …» (small-caps drift, glued tail) becomes N task_ref chunks."""
    a = KononovAdapter()
    glued = (
        "ВОпРОсы И зАДАНИя 1. Какой документ определяет развитие? "
        "2. Какие технологии называются сквозными? 3. Что такое инновационная продукция?"
    )
    secs = a.parse(_pages([
        _block("§ 1. Concept"),
        _block(glued),
    ]))
    tasks = [c for c in secs[0].chunks if c.chunk_type == "task_ref"]
    assert len(tasks) == 3
    assert tasks[0].task is not None
    assert "Какой документ" in tasks[0].task["title"]
    assert tasks[0].task["answer"] == ""  # parser never invents answers
    assert tasks[0].task["answer_type"] == "long"


def test_definition_recognised_with_em_dash():
    a = KononovAdapter()
    secs = a.parse(_pages([
        _block("§ 1. X"),
        _block(
            "Сквозные технологии — перспективные технологии межотраслевого значения, "
            "определяющие будущий облик экономики."
        ),
    ]))
    by_type = {c.chunk_type for c in secs[0].chunks}
    assert "definition" in by_type


def test_page_noise_dropped():
    a = KononovAdapter()
    secs = a.parse(_pages([
        _block("§ 1. X"),
        _block("8"),  # page number
        _block("2025_09_11_Информатика 10 класс_апробация.indd 8 11.09.2025"),
        _block("Body."),
    ]))
    texts = [c.text for c in secs[0].chunks if c.chunk_type == "text"]
    assert "Body." in texts
    assert "8" not in texts
    assert not any((t or "").startswith("2025_") for t in texts)


def test_layout_hint_left_center_right():
    """Geometry-only mapping — exercised independently of any adapter."""
    page_w = 613.0
    page_h = 795.0
    left = BoxOnPage(40, 100, 200, 140, page_w, page_h)
    center = BoxOnPage(150, 100, 460, 140, page_w, page_h)
    right = BoxOnPage(420, 100, 560, 140, page_w, page_h)
    wide = BoxOnPage(40, 100, 580, 140, page_w, page_h)  # 88 % wide → center

    assert layout_hint_for(left) == "left"
    assert layout_hint_for(center) == "center"
    assert layout_hint_for(right) == "right"
    assert layout_hint_for(wide) == "center"
