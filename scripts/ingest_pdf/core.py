"""Stream of text blocks and image crops from a PDF, page by page.

The core never decides what a block *means* — that's the adapter's job. It only
turns a PDF into a normalised stream of `TextBlock` (paragraph-grouped lines with
bbox) and `ImageCrop` (rendered PNG bytes of each figure on the page).
"""
from __future__ import annotations

from dataclasses import dataclass, field
from io import BytesIO
from typing import Iterator

import pdfplumber
import pypdfium2 as pdfium

from .layout import BoxOnPage


@dataclass
class TextBlock:
    """A run of lines that look like a single paragraph (same line spacing, no big gap)."""

    page: int
    text: str
    box: BoxOnPage
    # Cheap proxy for "this looks like a heading" — adapters use it to detect § headers.
    avg_font_size: float
    lines: list[str] = field(default_factory=list)


@dataclass
class ImageCrop:
    """A figure cropped from the page as PNG bytes."""

    page: int
    box: BoxOnPage
    png_bytes: bytes
    # Suggested filename — adapter usually overrides with a stable book-relative name.
    suggested_name: str
    # "embedded" — pdfplumber `page.images` (raster XObject); "drawn" — vector diagram detected
    # via `extract_drawings()` and rasterised by us. The adapter can treat them differently
    # (portraits are always "embedded", schematics are usually "drawn").
    source: str = "embedded"


@dataclass
class TableCrop:
    """A pdfplumber-extracted table with bounding box for layout hint computation."""

    page: int
    box: BoxOnPage
    rows: list[list[str]]  # rows[0] is the header row by pdfplumber's heuristic; adapter decides


@dataclass
class CodeCrop:
    """A monospaced block of text — likely a code listing.

    Heuristic-only: built from `chars` with a tight font-name match, then merged into
    contiguous blocks.
    """

    page: int
    box: BoxOnPage
    code: str


def _group_lines_into_paragraphs(lines: list[dict]) -> list[list[dict]]:
    """Splits lines into paragraphs by line-spacing: a gap >1.7× the median line height starts a new para."""
    if not lines:
        return []
    lines = sorted(lines, key=lambda l: l["top"])
    # median line height
    heights = sorted(l["bottom"] - l["top"] for l in lines)
    median_h = heights[len(heights) // 2] if heights else 12.0
    threshold = median_h * 1.7
    groups: list[list[dict]] = [[lines[0]]]
    for prev, cur in zip(lines, lines[1:]):
        gap = cur["top"] - prev["bottom"]
        if gap > threshold or cur["top"] - prev["top"] > median_h * 2.2:
            groups.append([cur])
        else:
            groups[-1].append(cur)
    return groups


def _extract_text_blocks(page: pdfplumber.page.Page, page_idx: int) -> list[TextBlock]:
    """Returns paragraph-grouped TextBlocks for a single pdfplumber Page (1-based page_idx)."""
    page_w = float(page.width)
    page_h = float(page.height)
    chars = page.chars or []
    if not chars:
        return []
    # Group chars into lines by their y0 (top), tolerating 2pt drift.
    lines_dict: dict[int, list[dict]] = {}
    for ch in chars:
        key = round(ch["top"] / 2) * 2
        lines_dict.setdefault(key, []).append(ch)
    lines = []
    for key, chs in lines_dict.items():
        chs.sort(key=lambda c: c["x0"])
        text = "".join(c["text"] for c in chs).strip()
        if not text:
            continue
        x0 = min(c["x0"] for c in chs)
        x1 = max(c["x1"] for c in chs)
        top = min(c["top"] for c in chs)
        bottom = max(c["bottom"] for c in chs)
        avg_size = sum(c.get("size", 10) for c in chs) / max(1, len(chs))
        lines.append({
            "text": text,
            "x0": x0, "x1": x1, "top": top, "bottom": bottom,
            "size": avg_size,
        })
    blocks: list[TextBlock] = []
    for group in _group_lines_into_paragraphs(lines):
        text = " ".join(l["text"] for l in group)
        x0 = min(l["x0"] for l in group)
        x1 = max(l["x1"] for l in group)
        top = min(l["top"] for l in group)
        bottom = max(l["bottom"] for l in group)
        avg_size = sum(l["size"] for l in group) / len(group)
        blocks.append(TextBlock(
            page=page_idx,
            text=text,
            lines=[l["text"] for l in group],
            box=BoxOnPage(x0, top, x1, bottom, page_w, page_h),
            avg_font_size=avg_size,
        ))
    return blocks


def _render_image_crop(pdf_doc: pdfium.PdfDocument, page_idx: int, box: BoxOnPage,
                       scale: float = 3.0, pad: float = 2.0) -> bytes:
    """Renders the page at `scale` and crops to `box` (with a small padding) → PNG bytes."""
    page = pdf_doc[page_idx - 1]
    pil = page.render(scale=scale).to_pil()
    px_w = pil.size[0] / box.page_w
    px_h = pil.size[1] / box.page_h
    crop = pil.crop((
        int((box.x0 - pad) * px_w),
        int((box.y0 - pad) * px_h),
        int((box.x1 + pad) * px_w),
        int((box.y1 + pad) * px_h),
    ))
    buf = BytesIO()
    crop.save(buf, "PNG", optimize=True)
    return buf.getvalue()


def _detect_vector_diagrams(page: pdfplumber.page.Page) -> list[BoxOnPage]:
    """Cluster pdfplumber's vector drawings into diagram-sized rectangles.

    A textbook diagram (the von-Neumann schematic, a directed graph, a Venn diagram)
    is dozens or hundreds of `lines` / `curves` / `rects` packed in one region. We group
    drawings by spatial proximity and report any cluster ≥120 pt wide and ≥80 pt tall.
    """
    page_w = float(page.width)
    page_h = float(page.height)
    items: list[tuple[float, float, float, float]] = []
    for shape in (page.lines or []) + (page.curves or []) + (page.rects or []):
        x0 = float(shape.get("x0", 0))
        x1 = float(shape.get("x1", 0))
        y0 = float(shape.get("top", shape.get("y0", 0)))
        y1 = float(shape.get("bottom", shape.get("y1", 0)))
        # Skip degenerate / page-margin frames.
        if y0 < 20 or y1 > page_h - 20:
            continue
        if (x1 - x0) > page_w * 0.95 and (y1 - y0) < 4:
            continue  # full-width horizontal separator
        items.append((x0, y0, x1, y1))
    if not items:
        return []
    # Greedy union: merge any two boxes that are within 18 pt of each other.
    boxes = [list(b) for b in items]
    GAP = 18.0
    merged = True
    while merged:
        merged = False
        for i in range(len(boxes)):
            if boxes[i] is None:
                continue
            for j in range(i + 1, len(boxes)):
                if boxes[j] is None:
                    continue
                a, b = boxes[i], boxes[j]
                if (a[0] - GAP <= b[2] and b[0] - GAP <= a[2]
                        and a[1] - GAP <= b[3] and b[1] - GAP <= a[3]):
                    boxes[i] = [min(a[0], b[0]), min(a[1], b[1]),
                                max(a[2], b[2]), max(a[3], b[3])]
                    boxes[j] = None
                    merged = True
        boxes = [b for b in boxes if b is not None]
    result = []
    for b in boxes:
        w = b[2] - b[0]
        h = b[3] - b[1]
        if w >= 120 and h >= 80:
            result.append(BoxOnPage(b[0], b[1], b[2], b[3], page_w, page_h))
    return result


def _detect_code_blocks(page: pdfplumber.page.Page, page_idx: int) -> list[CodeCrop]:
    """Returns CodeCrops for monospaced regions on the page (Python listings)."""
    page_w = float(page.width)
    page_h = float(page.height)
    chars = page.chars or []
    mono_chars = [c for c in chars if "mono" in (c.get("fontname", "") or "").lower()
                  or "courier" in (c.get("fontname", "") or "").lower()
                  or "freeset" in (c.get("fontname", "") or "").lower() and False]
    if not mono_chars:
        return []
    # Group by line (y-rounded to 2pt).
    by_line: dict[int, list[dict]] = {}
    for c in mono_chars:
        by_line.setdefault(round(c["top"] / 2) * 2, []).append(c)
    lines = []
    for key, chs in by_line.items():
        chs.sort(key=lambda c: c["x0"])
        lines.append({
            "text": "".join(c["text"] for c in chs),
            "x0": min(c["x0"] for c in chs),
            "x1": max(c["x1"] for c in chs),
            "top": min(c["top"] for c in chs),
            "bottom": max(c["bottom"] for c in chs),
        })
    lines.sort(key=lambda l: l["top"])
    # Group lines into contiguous blocks: gap > 1.7 × line height starts a new block.
    if not lines:
        return []
    blocks_lines: list[list[dict]] = [[lines[0]]]
    for prev, cur in zip(lines, lines[1:]):
        median_h = max(1, cur["bottom"] - cur["top"])
        if cur["top"] - prev["bottom"] > median_h * 1.7:
            blocks_lines.append([cur])
        else:
            blocks_lines[-1].append(cur)
    crops: list[CodeCrop] = []
    for grp in blocks_lines:
        if len(grp) < 2:
            continue  # single-line monospace inside prose — not a listing
        x0 = min(l["x0"] for l in grp)
        x1 = max(l["x1"] for l in grp)
        top = min(l["top"] for l in grp)
        bottom = max(l["bottom"] for l in grp)
        crops.append(CodeCrop(
            page=page_idx,
            box=BoxOnPage(x0, top, x1, bottom, page_w, page_h),
            code="\n".join(l["text"] for l in grp),
        ))
    return crops


def iter_pages(pdf_path: str) -> Iterator[tuple[int, list[TextBlock], list[ImageCrop], list[TableCrop], list[CodeCrop]]]:
    """Yields (page_idx, text_blocks, image_crops, table_crops, code_crops) for every page.

    `image_crops` includes BOTH embedded raster images and rasterised vector diagrams.
    `table_crops` comes from `pdfplumber.extract_tables()`; the adapter decides which to
    keep (some pages have spurious 1×1 «tables» that are really aligned text).
    `code_crops` is a heuristic monospaced-text detector — best-effort, can miss listings
    rendered in serif-with-tabular-numbers.
    """
    pdf_doc = pdfium.PdfDocument(pdf_path)
    try:
        with pdfplumber.open(pdf_path) as pl:
            for i, page in enumerate(pl.pages):
                page_idx = i + 1
                page_w = float(page.width)
                page_h = float(page.height)
                blocks = _extract_text_blocks(page, page_idx)
                image_crops: list[ImageCrop] = []
                # 1. Embedded raster images (pdfplumber.page.images).
                for j, im in enumerate(page.images or []):
                    box = BoxOnPage(
                        x0=float(im["x0"]),
                        y0=float(im["top"]),
                        x1=float(im["x1"]),
                        y1=float(im["bottom"]),
                        page_w=page_w,
                        page_h=page_h,
                    )
                    if box.width < 30 or (box.y1 - box.y0) < 30:
                        continue
                    png = _render_image_crop(pdf_doc, page_idx, box)
                    image_crops.append(ImageCrop(
                        page=page_idx, box=box, png_bytes=png,
                        suggested_name=f"p{page_idx:03d}_img{j+1}.png",
                        source="embedded",
                    ))
                # 2. Vector diagrams (clustered drawings).
                for k, dbox in enumerate(_detect_vector_diagrams(page)):
                    # Skip if it overlaps a raster image we already captured.
                    if any(
                        not (dbox.x1 < c.box.x0 or c.box.x1 < dbox.x0
                             or dbox.y1 < c.box.y0 or c.box.y1 < dbox.y0)
                        for c in image_crops
                    ):
                        continue
                    png = _render_image_crop(pdf_doc, page_idx, dbox, pad=4.0)
                    image_crops.append(ImageCrop(
                        page=page_idx, box=dbox, png_bytes=png,
                        suggested_name=f"p{page_idx:03d}_diagram{k+1}.png",
                        source="drawn",
                    ))
                # 3. Tables.
                table_crops: list[TableCrop] = []
                try:
                    found = page.find_tables() or []
                except Exception:
                    found = []
                for tb in found:
                    rows = tb.extract() or []
                    # Drop trivial detections (1 row or 1 col — usually a single-cell aligned line).
                    if len(rows) < 2 or (rows and len(rows[0]) < 2):
                        continue
                    # Drop tables whose cells are all None / empty.
                    if not any(any(cell and cell.strip() for cell in (r or [])) for r in rows):
                        continue
                    bbox = tb.bbox
                    table_crops.append(TableCrop(
                        page=page_idx,
                        box=BoxOnPage(float(bbox[0]), float(bbox[1]),
                                      float(bbox[2]), float(bbox[3]),
                                      page_w, page_h),
                        rows=[[(cell or "").strip() for cell in (r or [])] for r in rows],
                    ))
                # 4. Code listings.
                code_crops = _detect_code_blocks(page, page_idx)
                yield page_idx, blocks, image_crops, table_crops, code_crops
    finally:
        pdf_doc.close()
