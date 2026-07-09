"""CLI: turn a PDF into canonical book JSON + images on disk.

    python -m scripts.ingest_pdf.cli "C:/path/to/book.pdf" --adapter kononov \
        --out shared/data/books/

Produces:
    shared/data/books/<slug>.json
    shared/data/books/<slug>_images/*.png

Slug = the adapter's `publisher` field (so re-running overwrites in place).
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .adapters import ADAPTERS
from .core import iter_pages


def main(argv: list[str] | None = None) -> int:
    p = argparse.ArgumentParser(description="Offline textbook PDF → canonical JSON")
    p.add_argument("pdf", help="Path to the textbook PDF")
    p.add_argument("--adapter", required=True, choices=sorted(ADAPTERS.keys()),
                   help="Publisher adapter (one per textbook)")
    p.add_argument("--out", default="shared/data/books",
                   help="Output directory (default: shared/data/books)")
    p.add_argument("--slug", default=None,
                   help="Override the output slug; defaults to <adapter>_<grade>")
    args = p.parse_args(argv)

    pdf_path = Path(args.pdf)
    if not pdf_path.is_file():
        print(f"PDF not found: {pdf_path}", file=sys.stderr)
        return 2

    adapter = ADAPTERS[args.adapter]()
    slug = args.slug or f"{adapter.publisher}_{adapter.grade}"
    out_dir = Path(args.out)
    out_dir.mkdir(parents=True, exist_ok=True)
    images_dir = out_dir / f"{slug}_images"
    images_dir.mkdir(parents=True, exist_ok=True)

    print(f"[ingest] {pdf_path.name} → {slug} (adapter={args.adapter})")
    sections = adapter.parse(iter_pages(str(pdf_path)))
    print(f"[ingest] {len(sections)} sections")

    # Persist images that any chunk references.
    image_lookup: dict[str, bytes] = {}
    used_names: set[str] = set()
    for sec in sections:
        for crop in sec.images:
            image_lookup[crop.suggested_name] = crop.png_bytes
        for ch in sec.chunks:
            if ch.chunk_type == "image" and ch.image_file:
                used_names.add(ch.image_file)
    saved = 0
    for name in used_names:
        png = image_lookup.get(name)
        if png is None:
            continue
        (images_dir / name).write_bytes(png)
        saved += 1
    print(f"[ingest] {saved} images saved to {images_dir}")

    book = {
        "title": adapter.title,
        "grade": adapter.grade,
        "source_info": adapter.source_info,
        "publisher": adapter.publisher,
        "sections": [
            {
                "number": sec.number,
                "title": sec.title,
                "chunks": [_chunk_to_dict(ch) for ch in sec.chunks],
            }
            for sec in sections
        ],
    }
    json_path = out_dir / f"{slug}.json"
    json_path.write_text(json.dumps(book, ensure_ascii=False, indent=2), encoding="utf-8")
    print(f"[ingest] {json_path} ({json_path.stat().st_size} bytes)")

    total_chunks = sum(len(s["chunks"]) for s in book["sections"])
    n_tasks = sum(1 for s in book["sections"] for c in s["chunks"] if c["chunk_type"] == "task_ref")
    print(f"[ingest] total: {len(sections)} sections, {total_chunks} chunks ({n_tasks} tasks)")
    print("[ingest] review the JSON before running `python -m server.seed_materials`.")
    return 0


def _chunk_to_dict(ch) -> dict:
    out: dict = {"chunk_type": ch.chunk_type, "layout": ch.layout}
    if ch.text is not None:
        out["text"] = ch.text
    if ch.image_file is not None:
        out["image_file"] = ch.image_file
    if ch.caption is not None:
        out["caption"] = ch.caption
    if ch.task is not None:
        out["task"] = ch.task
    if ch.headers is not None:
        out["headers"] = ch.headers
    if ch.rows is not None:
        out["rows"] = ch.rows
    if ch.code is not None:
        out["code"] = ch.code
    if ch.lang is not None:
        out["lang"] = ch.lang
    return out


if __name__ == "__main__":
    sys.exit(main())
