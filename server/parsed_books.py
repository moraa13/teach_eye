from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse

from server.auth import Identity, require_teacher
from server.lesson_mode import load_json


router = APIRouter(prefix="/parsed-books", tags=["parsed-books"])


def _data_root() -> Path:
    configured = os.environ.get("PARSED_LESSON_DATA_DIR")
    if configured:
        return Path(configured).resolve()
    return (
        Path.home()
        / "Documents"
        / "Codex"
        / "2026-07-08"
        / "new-chat-3"
        / "outputs"
        / "parsed_lesson_data"
    ).resolve()


def _safe_path(relative_path: str) -> Path:
    if not relative_path:
        raise HTTPException(status_code=400, detail="Path is required")
    root = _data_root()
    candidate = (root / relative_path.replace("\\", os.sep)).resolve()
    try:
        candidate.relative_to(root)
    except ValueError:
        raise HTTPException(status_code=400, detail="Path is outside parsed data")
    if not candidate.exists():
        raise HTTPException(status_code=404, detail="Parsed file not found")
    return candidate


def _read_json(relative_path: str) -> Any:
    path = _safe_path(relative_path)
    if path.suffix.lower() != ".json":
        raise HTTPException(status_code=400, detail="Only JSON files are accepted here")
    return load_json(path.read_text(encoding="utf-8"), {})


def _manifest() -> dict:
    root = _data_root()
    if not root.exists():
        raise HTTPException(status_code=404, detail="Parsed lesson data directory not found")
    data = _read_json("manifest.json")
    if not isinstance(data, dict):
        raise HTTPException(status_code=500, detail="Invalid parsed data manifest")
    return data


@router.get("/manifest")
def get_parsed_manifest(_teacher: Identity = Depends(require_teacher)):
    return _manifest()


@router.get("/books/{book_id}")
def get_parsed_book(book_id: str, _teacher: Identity = Depends(require_teacher)):
    manifest = _manifest()
    for book in manifest.get("books", []):
        if book.get("id") == book_id:
            return _read_json(book.get("path", ""))
    raise HTTPException(status_code=404, detail="Parsed book not found")


@router.get("/lesson")
def get_parsed_lesson(path: str, _teacher: Identity = Depends(require_teacher)):
    return _read_json(path)


@router.get("/asset")
def get_parsed_asset(path: str, _teacher: Identity = Depends(require_teacher)):
    asset_path = _safe_path(path)
    if asset_path.suffix.lower() not in {".jpg", ".jpeg", ".png", ".webp"}:
        raise HTTPException(status_code=400, detail="Unsupported asset type")
    return FileResponse(asset_path)
