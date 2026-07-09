"""Seed materials from canonical JSON files in shared/data/books/.

Usage:
    python -m server.seed_materials

Idempotent — keyed by (material.title, section.number, chunk order).
Images are deduplicated by content hash.
"""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

from server.ingestion.pipeline import compute_content_hash
from server.lesson_mode import dump_json
from server.models import (
    Material,
    MaterialChunk,
    MaterialSection,
    SessionLocal,
    Task,
    UploadedImage,
    Teacher,
)
from server.task_bank import create_freeform_task


BOOKS_DIR = Path(__file__).resolve().parent.parent / "shared" / "data" / "books"


def _get_or_create_teacher(db) -> int:
    teacher = db.query(Teacher).filter(Teacher.name == "system").first()
    if not teacher:
        from server.auth import hash_secret
        password_hash, password_salt = hash_secret("system")
        teacher = Teacher(
            name="system",
            password_hash=password_hash,
            password_salt=password_salt,
            is_admin=True,
        )
        db.add(teacher)
        db.flush()
    return teacher.id


def _seed_task(db, task_data: dict) -> int:
    """Idempotent task creation for material seeds: dedups via content_hash inside the helper."""
    task = create_freeform_task(
        db,
        title=task_data.get("title", "Task"),
        stem_html=task_data.get("stem_html", ""),
        answer=task_data.get("answer", ""),
        answer_type=task_data.get("answer_type", "short"),
        widget_type=task_data.get("widget_type", "freeform_short"),
        widget_config=task_data.get("widget_config", {}),
        oge_task_number=task_data.get("oge_task_number"),
        difficulty=task_data.get("difficulty", "easy"),
        task_source="seed_materials",
    )
    return task.id


def _update_existing_task_ref(db, existing_chunk: MaterialChunk, task_data: dict) -> None:
    """Re-runs of seed_materials must propagate edits to the canonical JSON (e.g. filling in
    answers that were empty before). Chunks themselves are append-only by (section, order),
    so when we hit an existing task_ref chunk we update its linked Task in place rather than
    create a parallel row that the chunk doesn't point to.
    """
    if not existing_chunk.task_id:
        return
    task = db.get(Task, existing_chunk.task_id)
    if task is None:
        return
    new_answer = (task_data.get("answer") or "").strip()
    new_answer_type = task_data.get("answer_type", "short")
    new_verify = (task_data.get("verify_kind")
                  or ("exact" if (new_answer and new_answer_type == "short") else "none"))
    new_title = task_data.get("title") or task.title
    dirty = False
    if task.canonical_answer != new_answer:
        task.canonical_answer = new_answer
        dirty = True
    if task.verify_kind != new_verify:
        task.verify_kind = new_verify
        dirty = True
    if task.answer_format != new_answer_type:
        task.answer_format = new_answer_type
        dirty = True
    if task.title != new_title:
        task.title = new_title
        dirty = True
    if dirty:
        # Recompute content_hash so the dedupe key inside create_freeform_task stays consistent.
        task.content_hash = compute_content_hash(
            task_data.get("stem_html", ""), new_answer
        )


def _image_content_hash(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def _seed_book(db, book_path: Path, teacher_id: int) -> None:
    with open(book_path, encoding="utf-8") as f:
        book = json.load(f)

    title = book["title"]
    material = db.query(Material).filter(
        Material.title == title,
        Material.teacher_id == teacher_id,
    ).first()

    if not material:
        material = Material(
            title=title,
            grade=book.get("grade"),
            description=book.get("description"),
            source_info=book.get("source_info"),
            teacher_id=teacher_id,
            is_shared=True,
        )
        db.add(material)
        db.flush()

    images_dir = book_path.parent / f"{book_path.stem}_images"

    for sec_idx, sec_data in enumerate(book.get("sections", [])):
        section = db.query(MaterialSection).filter(
            MaterialSection.material_id == material.id,
            MaterialSection.number == sec_data.get("number", ""),
            MaterialSection.order_index == sec_idx,
        ).first()

        if not section:
            section = MaterialSection(
                material_id=material.id,
                number=sec_data.get("number"),
                title=sec_data.get("title", ""),
                order_index=sec_idx,
            )
            db.add(section)
            db.flush()

        for chunk_idx, chunk_data in enumerate(sec_data.get("chunks", [])):
            existing = db.query(MaterialChunk).filter(
                MaterialChunk.section_id == section.id,
                MaterialChunk.order_index == chunk_idx,
            ).first()
            if existing:
                # Chunk already there → only push through task_ref answer/title updates so the
                # canonical JSON stays the source of truth. Other fields (text body, image) are
                # intentionally locked; remove the chunk first if you want to rewrite them.
                if existing.chunk_type == "task_ref" and chunk_data.get("chunk_type") == "task_ref":
                    _update_existing_task_ref(db, existing, chunk_data.get("task") or {})
                continue

            chunk_type = chunk_data.get("chunk_type", "text")
            image_id = None
            task_id = None
            # Tables and code listings have no FK target — we keep their structured payload in
            # `meta_json` so the canonical JSON stays the source of truth and `materials.py` /
            # the renderer parse it on demand. `text_content` is left for grep-style search
            # (table caption + cells joined; first ~200 chars of code).
            meta_json_str: str | None = None
            extra_text_content: str | None = None

            if chunk_type == "image" and chunk_data.get("image_file"):
                img_path = images_dir / chunk_data["image_file"]
                if img_path.exists():
                    img_data = img_path.read_bytes()
                    # Dedup by SHA-256 of the bytes — filename collisions across books are real,
                    # and re-running the seed must not bloat the uploads table.
                    content_hash = _image_content_hash(img_data)
                    existing_img = db.query(UploadedImage).filter(
                        UploadedImage.content_hash == content_hash
                    ).first()
                    if not existing_img:
                        img = UploadedImage(
                            filename=chunk_data["image_file"],
                            content_type="image/png",
                            data=img_data,
                            content_hash=content_hash,
                        )
                        db.add(img)
                        db.flush()
                        image_id = img.id
                    else:
                        image_id = existing_img.id

            if chunk_type == "task_ref" and chunk_data.get("task"):
                task_id = _seed_task(db, chunk_data["task"])

            if chunk_type == "table":
                table_payload = {
                    "headers": chunk_data.get("headers") or [],
                    "rows": chunk_data.get("rows") or [],
                    "variant": chunk_data.get("variant") or "data",
                }
                meta_json_str = dump_json(table_payload)
                # Searchable plaintext: header row + every cell joined by spaces.
                flat = " ".join(table_payload["headers"]) + " " + " ".join(
                    " ".join(r) for r in table_payload["rows"]
                )
                extra_text_content = flat.strip() or None

            if chunk_type == "code":
                code = chunk_data.get("code") or ""
                meta_json_str = dump_json({
                    "code": code,
                    "lang": chunk_data.get("lang") or "",
                })
                # Store first chunk of the code in text_content for materials-search; full source
                # stays in meta_json.code so editing keeps formatting.
                extra_text_content = code[:240] or None

            # `layout` in the canonical JSON ("left" | "center" | "right") is the book-page
            # column hint; the model column is `layout_hint`. Unknown values fall back to "left".
            raw_layout = chunk_data.get("layout") or chunk_data.get("layout_hint")
            layout_hint = raw_layout if raw_layout in {"left", "center", "right"} else "left"
            chunk = MaterialChunk(
                section_id=section.id,
                order_index=chunk_idx,
                chunk_type=chunk_type,
                text_content=chunk_data.get("text") or extra_text_content,
                image_id=image_id,
                task_id=task_id,
                caption=chunk_data.get("caption"),
                meta_json=meta_json_str,
                layout_hint=layout_hint,
            )
            db.add(chunk)

    db.commit()
    print(f"[seed_materials] Seeded: {title}")


def seed_materials() -> None:
    db = SessionLocal()
    try:
        teacher_id = _get_or_create_teacher(db)
        book_files = sorted(BOOKS_DIR.glob("*.json"))
        if not book_files:
            print("[seed_materials] No books found in shared/data/books/")
            return
        for bf in book_files:
            try:
                _seed_book(db, bf, teacher_id)
            except Exception as e:
                print(f"[seed_materials] Error seeding {bf.name}: {e}")
                db.rollback()
        print(f"[seed_materials] Done. {len(book_files)} books processed.")
    finally:
        db.close()


if __name__ == "__main__":
    seed_materials()
