"""Offline PDF → canonical-JSON pipeline for textbook ingestion.

Layout: a publisher-agnostic core (`core.py`, `layout.py`) feeds publisher-specific
adapters (`adapters/<slug>.py`). The CLI (`cli.py`) glues them. No piece of this
package is imported by the runtime backend — it lives in `scripts/` and runs on a
maintainer machine only.

Usage:
    python -m scripts.ingest_pdf.cli "C:/path/to/book.pdf" --adapter kononov \
        --out shared/data/books/
"""
