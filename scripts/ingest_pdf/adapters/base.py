"""The contract every adapter implements. Lives here so adding a new textbook is
a matter of writing one file under `adapters/<slug>.py` and registering it in `__init__.py`."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Iterable, Protocol, runtime_checkable

from ..core import TextBlock, ImageCrop, TableCrop, CodeCrop
from ..layout import LayoutHint


@dataclass
class Chunk:
    chunk_type: str          # text | definition | example | image | task_ref | table | code
    layout: LayoutHint
    text: str | None = None
    image_file: str | None = None
    caption: str | None = None
    task: dict | None = None
    headers: list[str] | None = None
    rows: list[list[str]] | None = None
    code: str | None = None
    lang: str | None = None


@dataclass
class Section:
    number: str              # "§ 1"
    title: str
    chunks: list[Chunk] = field(default_factory=list)
    images: list[ImageCrop] = field(default_factory=list)


@runtime_checkable
class Adapter(Protocol):
    """Identify, split, classify. The core hands the adapter a page stream and gets
    back structured `Section`s ready for canonical-JSON serialization."""

    publisher: str
    title: str
    grade: str
    source_info: str

    def parse(
        self,
        pages: Iterable[tuple[int, list[TextBlock], list[ImageCrop], list[TableCrop], list[CodeCrop]]],
    ) -> list[Section]:
        ...
