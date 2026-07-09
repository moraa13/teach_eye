from __future__ import annotations

from datetime import datetime
import shutil
import subprocess
from pathlib import Path
from typing import Any
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field
from sqlalchemy import or_
from sqlalchemy.orm import Session as DBSession, joinedload

from server.auth import Identity, require_teacher
from server.lesson_mode import create_lesson_from_blueprint, dump_json, load_json, serialize_lesson
from server.main import get_db
from server.models import (
    Material,
    MaterialChunk,
    MaterialSection,
    Task,
    Teacher,
    UploadedImage,
)
from server.parsed_books import _manifest as _parsed_manifest
from server.parsed_books import _read_json as _read_parsed_json

router = APIRouter()


def _as_list(value: Any) -> list:
    return value if isinstance(value, list) else []


def _as_text(value: Any) -> str:
    if value is None:
        return ""
    if isinstance(value, (str, int, float)):
        return str(value)
    if isinstance(value, dict):
        pieces = [
            value.get("title"),
            value.get("term"),
            value.get("definition"),
            value.get("question"),
            value.get("text"),
            value.get("prompt"),
        ]
        text = " - ".join(str(piece) for piece in pieces if piece)
        return text or dump_json(value)
    return str(value)


def _page_label(pages: list[int]) -> str:
    if not pages:
        return "Фрагмент"
    if len(pages) == 1:
        return f"Страница {pages[0]}"
    return f"Страницы {pages[0]}-{pages[-1]}"


def _asset_url(asset: dict[str, Any]) -> str | None:
    path = asset.get("path")
    if not path:
        return None
    return f"/api/parsed-books/asset?path={quote(str(path), safe='')}"


def _project_root() -> Path:
    return Path(__file__).resolve().parents[1]


def _safe_book_id(book_id: str) -> str:
    cleaned = "".join(ch if ch.isalnum() or ch in {"-", "_"} else "_" for ch in book_id.strip())
    return cleaned or "uploaded-book"


def _book_pdf_path(book_id: str) -> Path:
    return _project_root() / "work" / "books" / f"{_safe_book_id(book_id)}.pdf"


def _pdftoppm_exe() -> str | None:
    found = shutil.which("pdftoppm")
    if found:
        return found
    bundled = Path.home() / ".cache" / "codex-runtimes" / "codex-primary-runtime" / "dependencies" / "native" / "poppler" / "Library" / "bin" / "pdftoppm.exe"
    return str(bundled) if bundled.exists() else None


def _pdf_page_count(path: Path) -> int:
    if not path.exists():
        return 0
    try:
        from pypdf import PdfReader

        return len(PdfReader(str(path)).pages)
    except Exception:
        return 0


def _uploaded_page_url(book_id: str, page: int) -> str:
    return f"/api/materials/demo/primary/pdf-page/{quote(_safe_book_id(book_id), safe='')}/{page}.png"


def _render_uploaded_page(book_id: str, page: int) -> Path | None:
    pdf = _book_pdf_path(book_id)
    page_count = _pdf_page_count(pdf)
    if page < 1 or not pdf.exists() or (page_count and page > page_count):
        return None
    out_dir = _project_root() / "work" / "book_pages"
    out_dir.mkdir(parents=True, exist_ok=True)
    target = out_dir / f"{_safe_book_id(book_id)}-page-{page}.png"
    if target.exists():
        return target
    exe = _pdftoppm_exe()
    if not exe:
        return None
    prefix = out_dir / f"{_safe_book_id(book_id)}-page-{page}"
    try:
        subprocess.run(
            [exe, "-f", str(page), "-l", str(page), "-png", "-r", "144", str(pdf), str(prefix)],
            check=True,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
    except (OSError, subprocess.CalledProcessError):
        return None
    rendered = sorted(out_dir.glob(f"{_safe_book_id(book_id)}-page-{page}-*.png"))
    if not rendered:
        return None
    rendered[0].replace(target)
    return target


def _block_text(block: dict[str, Any]) -> str:
    return (
        block.get("prompt")
        or block.get("text")
        or block.get("content")
        or block.get("title")
        or ""
    )


def _block_assets(block: dict[str, Any]) -> list[dict[str, Any]]:
    assets = list(_as_list(block.get("assets")))
    asset = block.get("asset")
    if isinstance(asset, dict):
        assets.append(asset)
    return [item for item in assets if isinstance(item, dict) and item.get("path")]


def _parsed_block_to_items(block: dict[str, Any]) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    text = _block_text(block).strip()
    if text:
        items.append({"type": "text", "text": text})

    for asset in _block_assets(block):
        url = _asset_url(asset)
        item = {"type": "image", "assetId": str(asset.get("id") or asset.get("path") or "")}
        if url:
            item["url"] = url
        items.append(item)

    structured_items = _as_list(block.get("items")) or _as_list(block.get("subitems"))
    if structured_items:
        items.append({"type": "note", "text": "\n".join(_as_text(item) for item in structured_items[:12])})

    if block.get("interaction") or structured_items:
        options = [
            {"id": str(index), "label": _as_text(item)[:140]}
            for index, item in enumerate(structured_items[:8])
            if _as_text(item)
        ]
        items.append(
            {
                "type": "task",
                "interaction": {
                    "type": str(block.get("interaction") or block.get("type") or "parsed_task"),
                    "prompt": text or str(block.get("title") or "Задание"),
                    "items": options,
                },
            }
        )

    if block.get("needsTeacherReview"):
        items.append({"type": "note", "text": "Нужна проверка учителя перед уроком."})

    return items


def _parsed_lesson_to_material_chunk(
    book_id: str,
    lesson_summary: dict[str, Any],
    lesson: dict[str, Any],
    index: int,
) -> dict[str, Any]:
    lesson_meta = lesson.get("lesson") if isinstance(lesson.get("lesson"), dict) else {}
    pages = _as_list(lesson_meta.get("pageRange")) or _as_list(lesson_summary.get("pageRange"))
    pages = [int(page) for page in pages if isinstance(page, int)]
    blocks = [block for block in _as_list(lesson.get("blocks")) if isinstance(block, dict)]
    items = [item for block in blocks for item in _parsed_block_to_items(block)]
    if not items and lesson.get("rawText"):
        items.append({"type": "text", "text": str(lesson["rawText"])[:4000]})
    if not items:
        items.append({"type": "note", "text": "Фрагмент найден, но парсер пока не выделил чистые блоки."})

    page_urls = [
        url
        for asset in _as_list(lesson.get("assets"))
        if isinstance(asset, dict) and asset.get("kind") == "page_image"
        for url in [_asset_url(asset)]
        if url
    ]
    title = (
        lesson_meta.get("title")
        or lesson_summary.get("section")
        or _page_label(pages)
        or lesson_summary.get("id")
        or f"Фрагмент {index + 1}"
    )
    return {
        "id": str(lesson_summary.get("path") or f"{book_id}:lesson:{index}"),
        "title": str(title),
        "pages": pages,
        "pageImageUrls": page_urls,
        "taskNumber": None,
        "itemCount": len(items),
        "items": items,
    }


def _parsed_materials_payload() -> dict[str, Any]:
    manifest = _parsed_manifest()
    books = []
    warnings: list[str] = []

    for book_summary in _as_list(manifest.get("books")):
        if not isinstance(book_summary, dict):
            continue
        book_id = str(book_summary.get("id") or book_summary.get("path") or f"book-{len(books) + 1}")
        try:
            parsed_book = _read_parsed_json(str(book_summary.get("path") or ""))
        except HTTPException:
            continue

        sections = []
        page_urls_by_page: dict[int, str] = {}
        for index, lesson_summary in enumerate(_as_list(parsed_book.get("lessons"))):
            if not isinstance(lesson_summary, dict):
                continue
            try:
                lesson = _read_parsed_json(str(lesson_summary.get("path") or ""))
            except HTTPException:
                lesson = {}
            chunk = _parsed_lesson_to_material_chunk(book_id, lesson_summary, lesson, index)
            pages = chunk["pages"]
            page_urls = chunk.get("pageImageUrls") or []
            for page, url in zip(pages, page_urls):
                page_urls_by_page.setdefault(page, url)
            section_title = (
                lesson_summary.get("section")
                or (lesson.get("lesson") or {}).get("section")
                or _page_label(pages)
            )
            sections.append(
                {
                    "id": f"{book_id}:section:{index}",
                    "title": str(section_title),
                    "pages": pages,
                    "pageImageUrl": page_urls[0] if page_urls else None,
                    "pageImageUrls": page_urls,
                    "chunks": [chunk],
                }
            )
            warnings.extend(str(item) for item in _as_list(lesson.get("parserWarnings")))

        page_numbers = sorted({page for section in sections for page in section["pages"]})
        uploaded_pdf = _book_pdf_path(book_id)
        uploaded_page_count = _pdf_page_count(uploaded_pdf)
        total_pages = max([uploaded_page_count, *page_numbers, 0])
        has_uploaded_pdf = uploaded_pdf.exists()
        books.append(
            {
                "id": book_id,
                "title": str(book_summary.get("title") or parsed_book.get("title") or book_id),
                "gradeBand": str(parsed_book.get("grade") or book_summary.get("profile") or ""),
                "topic": str(parsed_book.get("profile") or book_summary.get("profile") or "Учебник"),
                "shared": True,
                "pageCount": total_pages,
                "pages": [
                    {
                        "page": page,
                        "url": page_urls_by_page.get(page) or (_uploaded_page_url(book_id, page) if has_uploaded_pdf else None),
                        "hasScan": bool(page_urls_by_page.get(page) or has_uploaded_pdf),
                        "sectionIds": [section["id"] for section in sections if page in section["pages"]],
                        "chunkIds": [chunk["id"] for section in sections if page in section["pages"] for chunk in section["chunks"]],
                    }
                    for page in range(1, total_pages + 1)
                ],
                "scanStatus": {
                    "pdfFound": bool(has_uploaded_pdf or page_urls_by_page),
                    "totalPages": total_pages,
                    "sourceFile": uploaded_pdf.name if has_uploaded_pdf else str(book_summary.get("sourceFile") or book_summary.get("path") or ""),
                    "missingPdfHint": "work/books",
                },
                "sections": sections,
            }
        )

    return {
        "books": books,
        "parserWarnings": list(dict.fromkeys(warnings))[:12],
    }


def _materials_lesson_blueprint(chunk_ids: list[str]) -> dict[str, Any]:
    selected = set(chunk_ids)
    scenes = []
    first_book_title = "Книжная витрина"

    for book in _parsed_materials_payload()["books"]:
        first_book_title = book["title"]
        for section in book["sections"]:
            for chunk in section["chunks"]:
                if selected and chunk["id"] not in selected:
                    continue
                text_items = [item.get("text", "") for item in chunk["items"] if item.get("type") in {"text", "note"} and item.get("text")]
                image_items = [item for item in chunk["items"] if item.get("type") == "image" and item.get("url")]
                scenes.append(
                    {
                        "title": chunk["title"],
                        "scene_type": "book_fragment",
                        "order_index": len(scenes),
                        "layout": {
                            "source": {
                                "bookTitle": book["title"],
                                "pages": chunk.get("pages", []),
                                "images": [item["url"] for item in image_items],
                            },
                            "board": {"nodes": [], "edges": []},
                        },
                        "notes_text": "\n\n".join(text_items)[:6000],
                        "widgets": [],
                    }
                )

    if not scenes:
        raise HTTPException(status_code=400, detail="No parsed fragments selected")

    return {
        "title": f"Урок из учебника: {first_book_title[:80]}",
        "grade_band": "",
        "topic": "Материалы из книжной витрины",
        "level": "parsed_textbook",
        "author_name": "Метод548",
        "summary": "Черновик урока, собранный из parsed-фрагментов учебника.",
        "tags": ["textbook", "parsed", "materials"],
        "status": "draft",
        "is_template": True,
        "scenes": scenes,
    }


def _get_teacher_id(identity: Identity) -> int:
    if identity.subject_type != "teacher" or identity.teacher_id is None:
        raise HTTPException(status_code=403, detail="Teacher required")
    return identity.teacher_id


def _is_admin(db: DBSession, teacher_id: int) -> bool:
    t = db.get(Teacher, teacher_id)
    return bool(t and t.is_admin)


def _check_edit_permission(material: Material, teacher_id: int, db: DBSession) -> None:
    if material.teacher_id != teacher_id and not _is_admin(db, teacher_id):
        raise HTTPException(status_code=403, detail="Not the owner")


def _serialize_task_summary(task: Task | None) -> dict | None:
    if task is None:
        return None
    return {
        "id": task.id,
        "title": task.title,
        "oge_task_number": task.oge_task_number,
        "difficulty": task.difficulty,
        "answer_format": task.answer_format,
        # The actual canonical answer is NEVER sent to the client (could leak to a student via
        # network sniff). But the materials UI needs to badge book-imported tasks that the teacher
        # hasn't filled in yet — so we expose just the presence bit, not the value.
        "has_answer": bool((task.canonical_answer or "").strip()),
    }


_LAYOUT_HINTS = {"left", "center", "right"}


def _normalize_layout_hint(value: str | None) -> str:
    """Falls back to 'left' for missing/unknown values so the UX always has a column to drop into."""
    if value and value in _LAYOUT_HINTS:
        return value
    return "left"


def _serialize_chunk(c: MaterialChunk) -> dict:
    base = {
        "id": c.id,
        "section_id": c.section_id,
        "order_index": c.order_index,
        "chunk_type": c.chunk_type,
        "text_content": c.text_content,
        "image_id": c.image_id,
        "task_id": c.task_id,
        "caption": c.caption,
        "meta_json": c.meta_json,
        "layout_hint": _normalize_layout_hint(c.layout_hint),
        "task": _serialize_task_summary(c.task) if c.task_id else None,
    }
    # Expand structured payloads from meta_json into top-level fields the frontend can use
    # without re-parsing JSON in every component. The raw `meta_json` stays for editors that
    # want to round-trip unknown fields.
    if c.chunk_type in {"table", "code"} and c.meta_json:
        try:
            meta = load_json(c.meta_json, {}) or {}
        except Exception:
            meta = {}
        if c.chunk_type == "table":
            base["table"] = {
                "headers": meta.get("headers") or [],
                "rows": meta.get("rows") or [],
                "variant": meta.get("variant") or "data",
            }
        elif c.chunk_type == "code":
            base["code"] = {
                "code": meta.get("code") or "",
                "lang": meta.get("lang") or "",
            }
    return base


def _serialize_section(s: MaterialSection, include_chunks: bool = False) -> dict:
    d: dict[str, Any] = {
        "id": s.id,
        "material_id": s.material_id,
        "parent_id": s.parent_id,
        "number": s.number,
        "title": s.title,
        "order_index": s.order_index,
        "created_at": s.created_at.isoformat() if s.created_at else None,
    }
    if include_chunks:
        d["chunks"] = [_serialize_chunk(c) for c in s.chunks]
        d["chunk_count"] = len(s.chunks)
    else:
        d["chunk_count"] = len(s.chunks)
    return d


def _serialize_material(m: Material, sections: list[MaterialSection] | None = None) -> dict:
    d: dict[str, Any] = {
        "id": m.id,
        "title": m.title,
        "grade": m.grade,
        "description": m.description,
        "source_info": m.source_info,
        "subject_id": m.subject_id,
        "teacher_id": m.teacher_id,
        "is_shared": m.is_shared,
        "created_at": m.created_at.isoformat() if m.created_at else None,
        "updated_at": m.updated_at.isoformat() if m.updated_at else None,
    }
    if sections is not None:
        d["sections"] = [_serialize_section(s) for s in sections]
    return d


# ── Materials CRUD ──────────────────────────────────────────────────────────────


class MaterialCreate(BaseModel):
    title: str
    grade: str | None = None
    description: str | None = None
    source_info: str | None = None
    is_shared: bool = True


class MaterialUpdate(BaseModel):
    title: str | None = None
    grade: str | None = None
    description: str | None = None
    source_info: str | None = None
    is_shared: bool | None = None


class PrimaryDirectorRequest(BaseModel):
    chunk_ids: list[str] = Field(default_factory=list)


@router.get("/materials")
def list_materials(
    q: str = "",
    grade: str = "",
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    teacher_id = _get_teacher_id(teacher)
    query = db.query(Material).filter(
        or_(Material.teacher_id == teacher_id, Material.is_shared == True)
    )
    if q:
        query = query.filter(Material.title.ilike(f"%{q}%"))
    if grade:
        query = query.filter(Material.grade == grade)
    materials = query.order_by(Material.updated_at.desc()).all()
    return [_serialize_material(m) for m in materials]


@router.get("/materials/demo/primary")
def get_primary_demo_materials(_teacher: Identity = Depends(require_teacher)):
    return _parsed_materials_payload()


@router.post("/materials/demo/primary/pdf")
def upload_primary_demo_pdf(
    file: UploadFile = File(...),
    book_id: str = Form(""),
    _teacher: Identity = Depends(require_teacher),
):
    data = file.file.read()
    if not (file.filename or "").lower().endswith(".pdf") or not data.startswith(b"%PDF"):
        raise HTTPException(status_code=400, detail="Нужен PDF-файл")
    target = _book_pdf_path(book_id)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(data)
    for page in (_project_root() / "work" / "book_pages").glob(f"{_safe_book_id(book_id)}-page-*.png"):
        page.unlink(missing_ok=True)
    return _parsed_materials_payload()


@router.get("/materials/demo/primary/pdf-page/{book_id}/{page}.png")
def get_primary_demo_pdf_page(book_id: str, page: int, _teacher: Identity = Depends(require_teacher)):
    page_path = _render_uploaded_page(book_id, page)
    if not page_path:
        raise HTTPException(status_code=404, detail="Book page scan not found")
    return FileResponse(page_path, media_type="image/png")


@router.post("/lessons/demo/primary-director", status_code=201)
def create_primary_director_demo_lesson(
    payload: PrimaryDirectorRequest,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    blueprint = _materials_lesson_blueprint(payload.chunk_ids)
    blueprint["teacher_id"] = teacher.teacher_id
    lesson = create_lesson_from_blueprint(db, blueprint)
    db.commit()
    db.refresh(lesson)
    return serialize_lesson(lesson)


@router.post("/materials", status_code=201)
def create_material(
    payload: MaterialCreate,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    teacher_id = _get_teacher_id(teacher)
    m = Material(
        title=payload.title,
        grade=payload.grade,
        description=payload.description,
        source_info=payload.source_info,
        teacher_id=teacher_id,
        is_shared=payload.is_shared,
    )
    db.add(m)
    db.commit()
    db.refresh(m)
    return _serialize_material(m)


@router.get("/materials/{material_id}")
def get_material(
    material_id: int,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    teacher_id = _get_teacher_id(teacher)
    m = db.get(Material, material_id)
    if not m:
        raise HTTPException(status_code=404, detail="Material not found")
    if m.teacher_id != teacher_id and not m.is_shared:
        raise HTTPException(status_code=403, detail="Not accessible")
    sections = (
        db.query(MaterialSection)
        .filter(MaterialSection.material_id == m.id)
        .order_by(MaterialSection.order_index)
        .all()
    )
    return _serialize_material(m, sections)


@router.put("/materials/{material_id}")
def update_material(
    material_id: int,
    payload: MaterialUpdate,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    teacher_id = _get_teacher_id(teacher)
    m = db.get(Material, material_id)
    if not m:
        raise HTTPException(status_code=404, detail="Material not found")
    _check_edit_permission(m, teacher_id, db)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(m, field, value)
    m.updated_at = datetime.utcnow()
    db.commit()
    db.refresh(m)
    return _serialize_material(m)


@router.delete("/materials/{material_id}", status_code=204)
def delete_material(
    material_id: int,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    teacher_id = _get_teacher_id(teacher)
    m = db.get(Material, material_id)
    if not m:
        raise HTTPException(status_code=404, detail="Material not found")
    _check_edit_permission(m, teacher_id, db)
    db.delete(m)
    db.commit()


# ── Sections ────────────────────────────────────────────────────────────────────


class SectionCreate(BaseModel):
    parent_id: int | None = None
    number: str | None = None
    title: str


class SectionUpdate(BaseModel):
    parent_id: int | None = None
    number: str | None = None
    title: str | None = None


class ReorderRequest(BaseModel):
    ordered_ids: list[int]


@router.post("/materials/{material_id}/sections", status_code=201)
def create_section(
    material_id: int,
    payload: SectionCreate,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    teacher_id = _get_teacher_id(teacher)
    m = db.get(Material, material_id)
    if not m:
        raise HTTPException(status_code=404, detail="Material not found")
    _check_edit_permission(m, teacher_id, db)
    max_order = (
        db.query(MaterialSection)
        .filter(MaterialSection.material_id == material_id)
        .count()
    )
    s = MaterialSection(
        material_id=material_id,
        parent_id=payload.parent_id,
        number=payload.number,
        title=payload.title,
        order_index=max_order,
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return _serialize_section(s)


@router.put("/materials/sections/{section_id}")
def update_section(
    section_id: int,
    payload: SectionUpdate,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    teacher_id = _get_teacher_id(teacher)
    s = db.get(MaterialSection, section_id)
    if not s:
        raise HTTPException(status_code=404, detail="Section not found")
    _check_edit_permission(s.material, teacher_id, db)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(s, field, value)
    db.commit()
    db.refresh(s)
    return _serialize_section(s)


@router.delete("/materials/sections/{section_id}", status_code=204)
def delete_section(
    section_id: int,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    teacher_id = _get_teacher_id(teacher)
    s = db.get(MaterialSection, section_id)
    if not s:
        raise HTTPException(status_code=404, detail="Section not found")
    _check_edit_permission(s.material, teacher_id, db)
    db.delete(s)
    db.commit()


@router.post("/materials/{material_id}/sections/reorder")
def reorder_sections(
    material_id: int,
    payload: ReorderRequest,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    teacher_id = _get_teacher_id(teacher)
    m = db.get(Material, material_id)
    if not m:
        raise HTTPException(status_code=404, detail="Material not found")
    _check_edit_permission(m, teacher_id, db)
    for idx, sid in enumerate(payload.ordered_ids):
        s = db.get(MaterialSection, sid)
        if s and s.material_id == material_id:
            s.order_index = idx
    db.commit()
    return {"ok": True}


# ── Chunks ──────────────────────────────────────────────────────────────────────


class ChunkCreate(BaseModel):
    chunk_type: str
    text_content: str | None = None
    image_id: int | None = None
    task_id: int | None = None
    caption: str | None = None
    layout_hint: str = "left"
    after_chunk_id: int | None = None


class ChunkUpdate(BaseModel):
    chunk_type: str | None = None
    text_content: str | None = None
    image_id: int | None = None
    task_id: int | None = None
    caption: str | None = None
    layout_hint: str | None = None


class BulkChunkCreate(BaseModel):
    chunks: list[dict]


@router.get("/materials/sections/{section_id}/chunks")
def list_chunks(
    section_id: int,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    s = db.get(MaterialSection, section_id)
    if not s:
        raise HTTPException(status_code=404, detail="Section not found")
    # Eager-load the bank Task so _serialize_chunk doesn't issue one extra SELECT per task_ref
    # chunk (this list is shown on every section view, so N+1 here scales with section size).
    chunks = (
        db.query(MaterialChunk)
        .options(joinedload(MaterialChunk.task))
        .filter(MaterialChunk.section_id == section_id)
        .order_by(MaterialChunk.order_index)
        .all()
    )
    return [_serialize_chunk(c) for c in chunks]


@router.post("/materials/sections/{section_id}/chunks", status_code=201)
def create_chunk(
    section_id: int,
    payload: ChunkCreate,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    teacher_id = _get_teacher_id(teacher)
    s = db.get(MaterialSection, section_id)
    if not s:
        raise HTTPException(status_code=404, detail="Section not found")
    _check_edit_permission(s.material, teacher_id, db)

    if payload.after_chunk_id is not None:
        after = db.get(MaterialChunk, payload.after_chunk_id)
        if not after or after.section_id != section_id:
            raise HTTPException(status_code=404, detail="after_chunk_id not found in section")
        order = after.order_index + 1
        db.query(MaterialChunk).filter(
            MaterialChunk.section_id == section_id,
            MaterialChunk.order_index >= order,
        ).update({"order_index": MaterialChunk.order_index + 1}, synchronize_session="fetch")
    else:
        max_order = (
            db.query(MaterialChunk)
            .filter(MaterialChunk.section_id == section_id)
            .count()
        )
        order = max_order

    c = MaterialChunk(
        section_id=section_id,
        order_index=order,
        chunk_type=payload.chunk_type,
        text_content=payload.text_content,
        image_id=payload.image_id,
        task_id=payload.task_id,
        caption=payload.caption,
        layout_hint=_normalize_layout_hint(payload.layout_hint),
    )
    db.add(c)
    db.commit()
    db.refresh(c)
    return _serialize_chunk(c)


@router.post("/materials/sections/{section_id}/chunks/bulk", status_code=201)
def bulk_create_chunks(
    section_id: int,
    payload: BulkChunkCreate,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    teacher_id = _get_teacher_id(teacher)
    s = db.get(MaterialSection, section_id)
    if not s:
        raise HTTPException(status_code=404, detail="Section not found")
    _check_edit_permission(s.material, teacher_id, db)

    base_order = (
        db.query(MaterialChunk)
        .filter(MaterialChunk.section_id == section_id)
        .count()
    )
    created = []
    for i, chunk_data in enumerate(payload.chunks):
        c = MaterialChunk(
            section_id=section_id,
            order_index=base_order + i,
            chunk_type=chunk_data.get("chunk_type", "text"),
            text_content=chunk_data.get("text_content"),
            image_id=chunk_data.get("image_id"),
            task_id=chunk_data.get("task_id"),
            caption=chunk_data.get("caption"),
            layout_hint=_normalize_layout_hint(chunk_data.get("layout_hint")),
        )
        db.add(c)
        created.append(c)
    db.commit()
    for c in created:
        db.refresh(c)
    return [_serialize_chunk(c) for c in created]


@router.put("/materials/chunks/{chunk_id}")
def update_chunk(
    chunk_id: int,
    payload: ChunkUpdate,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    teacher_id = _get_teacher_id(teacher)
    c = db.get(MaterialChunk, chunk_id)
    if not c:
        raise HTTPException(status_code=404, detail="Chunk not found")
    _check_edit_permission(c.section.material, teacher_id, db)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(c, field, value)
    db.commit()
    db.refresh(c)
    return _serialize_chunk(c)


@router.delete("/materials/chunks/{chunk_id}", status_code=204)
def delete_chunk(
    chunk_id: int,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    teacher_id = _get_teacher_id(teacher)
    c = db.get(MaterialChunk, chunk_id)
    if not c:
        raise HTTPException(status_code=404, detail="Chunk not found")
    _check_edit_permission(c.section.material, teacher_id, db)
    db.delete(c)
    db.commit()


@router.post("/materials/sections/{section_id}/chunks/reorder")
def reorder_chunks(
    section_id: int,
    payload: ReorderRequest,
    teacher: Identity = Depends(require_teacher),
    db: DBSession = Depends(get_db),
):
    teacher_id = _get_teacher_id(teacher)
    s = db.get(MaterialSection, section_id)
    if not s:
        raise HTTPException(status_code=404, detail="Section not found")
    _check_edit_permission(s.material, teacher_id, db)
    for idx, cid in enumerate(payload.ordered_ids):
        c = db.get(MaterialChunk, cid)
        if c and c.section_id == section_id:
            c.order_index = idx
    db.commit()
    return {"ok": True}
