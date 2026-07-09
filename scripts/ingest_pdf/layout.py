"""Geometry-only layout hints. Shared by every adapter — no publisher knowledge here."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

LayoutHint = Literal["left", "center", "right"]


@dataclass(frozen=True)
class BoxOnPage:
    """Bounding box on a page, in PDF points (origin top-left)."""

    x0: float
    y0: float
    x1: float
    y1: float
    page_w: float
    page_h: float

    @property
    def cx(self) -> float:
        return (self.x0 + self.x1) / 2

    @property
    def width(self) -> float:
        return self.x1 - self.x0


def layout_hint_for(box: BoxOnPage) -> LayoutHint:
    """Maps a box's position on the page to "left" | "center" | "right".

    Rules (single-column pages — the heuristic still works on two-column when the box
    sits squarely inside one of the columns):
    - block wider than 70% of the page → "center" (full-width figure, table, listing);
    - centroid in the left third → "left";
    - centroid in the right third → "right";
    - otherwise (centroid in the middle third) → "center".
    """
    if box.width / box.page_w > 0.70:
        return "center"
    cx_frac = box.cx / box.page_w
    if cx_frac < 1 / 3:
        return "left"
    if cx_frac > 2 / 3:
        return "right"
    return "center"
