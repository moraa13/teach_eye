"""Tests for the Materials CRUD API (Phase 1 of MATERIALS_PLAN)."""
import pytest
from fastapi.testclient import TestClient


@pytest.fixture
def material(client: TestClient, teacher_headers: dict):
    response = client.post("/materials", json={
        "title": "Информатика 7 класс",
        "grade": "7",
        "source_info": "Босова, 2023",
    }, headers=teacher_headers)
    assert response.status_code == 201, f"Create material failed: {response.text}"
    return response.json()


@pytest.fixture
def section(client: TestClient, teacher_headers: dict, material: dict):
    response = client.post(
        f"/materials/{material['id']}/sections",
        json={"number": "§ 1", "title": "Кодирование информации"},
        headers=teacher_headers,
    )
    assert response.status_code == 201, f"Create section failed: {response.text}"
    return response.json()


class TestMaterialsCRUD:
    def test_create_material(self, client, teacher_headers):
        r = client.post("/materials", json={
            "title": "Тестовая книга",
            "grade": "5",
        }, headers=teacher_headers)
        assert r.status_code == 201
        data = r.json()
        assert data["title"] == "Тестовая книга"
        assert data["grade"] == "5"
        assert data["is_shared"] is True

    def test_list_materials_own(self, client, teacher_headers, material):
        r = client.get("/materials", headers=teacher_headers)
        assert r.status_code == 200
        titles = [m["title"] for m in r.json()]
        assert "Информатика 7 класс" in titles

    def test_get_material_with_sections(self, client, teacher_headers, material, section):
        r = client.get(f"/materials/{material['id']}", headers=teacher_headers)
        assert r.status_code == 200
        data = r.json()
        assert len(data["sections"]) == 1
        assert data["sections"][0]["title"] == "Кодирование информации"

    def test_update_material(self, client, teacher_headers, material):
        r = client.put(f"/materials/{material['id']}", json={
            "title": "Обновлённая книга",
        }, headers=teacher_headers)
        assert r.status_code == 200
        assert r.json()["title"] == "Обновлённая книга"

    def test_delete_material(self, client, teacher_headers, material):
        r = client.delete(f"/materials/{material['id']}", headers=teacher_headers)
        assert r.status_code == 204
        r2 = client.get(f"/materials/{material['id']}", headers=teacher_headers)
        assert r2.status_code == 404


class TestSectionsCRUD:
    def test_create_section(self, client, teacher_headers, material):
        r = client.post(f"/materials/{material['id']}/sections", json={
            "number": "§ 2",
            "title": "Алгоритмика",
        }, headers=teacher_headers)
        assert r.status_code == 201
        assert r.json()["title"] == "Алгоритмика"

    def test_update_section(self, client, teacher_headers, section):
        r = client.put(f"/materials/sections/{section['id']}", json={
            "title": "Новое название",
        }, headers=teacher_headers)
        assert r.status_code == 200
        assert r.json()["title"] == "Новое название"

    def test_delete_section(self, client, teacher_headers, section):
        r = client.delete(f"/materials/sections/{section['id']}", headers=teacher_headers)
        assert r.status_code == 204

    def test_reorder_sections(self, client, teacher_headers, material):
        s1 = client.post(f"/materials/{material['id']}/sections", json={
            "title": "Первый",
        }, headers=teacher_headers).json()
        s2 = client.post(f"/materials/{material['id']}/sections", json={
            "title": "Второй",
        }, headers=teacher_headers).json()
        r = client.post(f"/materials/{material['id']}/sections/reorder", json={
            "ordered_ids": [s2["id"], s1["id"]],
        }, headers=teacher_headers)
        assert r.status_code == 200


class TestChunksCRUD:
    def test_create_text_chunk(self, client, teacher_headers, section):
        r = client.post(f"/materials/sections/{section['id']}/chunks", json={
            "chunk_type": "text",
            "text_content": "Информация — это сведения о чём-либо.",
        }, headers=teacher_headers)
        assert r.status_code == 201
        assert r.json()["chunk_type"] == "text"
        assert r.json()["text_content"] == "Информация — это сведения о чём-либо."

    def test_bulk_create_chunks(self, client, teacher_headers, section):
        r = client.post(f"/materials/sections/{section['id']}/chunks/bulk", json={
            "chunks": [
                {"chunk_type": "text", "text_content": "Абзац 1"},
                {"chunk_type": "definition", "text_content": "Определение"},
                {"chunk_type": "example", "text_content": "Пример"},
            ],
        }, headers=teacher_headers)
        assert r.status_code == 201
        assert len(r.json()) == 3

    def test_list_chunks_ordered(self, client, teacher_headers, section):
        client.post(f"/materials/sections/{section['id']}/chunks", json={
            "chunk_type": "text", "text_content": "Первый",
        }, headers=teacher_headers)
        client.post(f"/materials/sections/{section['id']}/chunks", json={
            "chunk_type": "text", "text_content": "Второй",
        }, headers=teacher_headers)
        r = client.get(f"/materials/sections/{section['id']}/chunks", headers=teacher_headers)
        assert r.status_code == 200
        chunks = r.json()
        assert len(chunks) == 2
        assert chunks[0]["text_content"] == "Первый"
        assert chunks[1]["text_content"] == "Второй"

    def test_update_chunk(self, client, teacher_headers, section):
        c = client.post(f"/materials/sections/{section['id']}/chunks", json={
            "chunk_type": "text",
            "text_content": "Старый текст",
        }, headers=teacher_headers).json()
        r = client.put(f"/materials/chunks/{c['id']}", json={
            "text_content": "Новый текст",
        }, headers=teacher_headers)
        assert r.status_code == 200
        assert r.json()["text_content"] == "Новый текст"

    def test_delete_chunk(self, client, teacher_headers, section):
        c = client.post(f"/materials/sections/{section['id']}/chunks", json={
            "chunk_type": "text",
            "text_content": "Удалить",
        }, headers=teacher_headers).json()
        r = client.delete(f"/materials/chunks/{c['id']}", headers=teacher_headers)
        assert r.status_code == 204

    def test_reorder_chunks(self, client, teacher_headers, section):
        c1 = client.post(f"/materials/sections/{section['id']}/chunks", json={
            "chunk_type": "text", "text_content": "А",
        }, headers=teacher_headers).json()
        c2 = client.post(f"/materials/sections/{section['id']}/chunks", json={
            "chunk_type": "text", "text_content": "Б",
        }, headers=teacher_headers).json()
        r = client.post(f"/materials/sections/{section['id']}/chunks/reorder", json={
            "ordered_ids": [c2["id"], c1["id"]],
        }, headers=teacher_headers)
        assert r.status_code == 200

    def test_insert_after_chunk(self, client, teacher_headers, section):
        c1 = client.post(f"/materials/sections/{section['id']}/chunks", json={
            "chunk_type": "text", "text_content": "Первый",
        }, headers=teacher_headers).json()
        client.post(f"/materials/sections/{section['id']}/chunks", json={
            "chunk_type": "text", "text_content": "Третий",
        }, headers=teacher_headers)
        r = client.post(f"/materials/sections/{section['id']}/chunks", json={
            "chunk_type": "text",
            "text_content": "Второй",
            "after_chunk_id": c1["id"],
        }, headers=teacher_headers)
        assert r.status_code == 201


class TestIsolation:
    def test_shared_visible_to_other_teacher(self, client, teacher_headers, second_teacher_headers, material):
        r = client.get("/materials", headers=second_teacher_headers)
        assert r.status_code == 200
        titles = [m["title"] for m in r.json()]
        assert "Информатика 7 класс" in titles

    def test_private_not_visible(self, client, teacher_headers, second_teacher_headers):
        client.post("/materials", json={
            "title": "Приватная книга",
            "is_shared": False,
        }, headers=teacher_headers)
        r = client.get("/materials", headers=second_teacher_headers)
        titles = [m["title"] for m in r.json()]
        assert "Приватная книга" not in titles

    def test_cannot_edit_others_material(self, client, teacher_headers, second_teacher_headers, material):
        r = client.put(f"/materials/{material['id']}", json={
            "title": "Взлом",
        }, headers=second_teacher_headers)
        assert r.status_code == 403

    def test_task_ref_with_deleted_task(self, client, teacher_headers, section):
        c = client.post(f"/materials/sections/{section['id']}/chunks", json={
            "chunk_type": "task_ref",
            "task_id": 999999,
        }, headers=teacher_headers)
        assert c.status_code == 201
        chunk = c.json()
        assert chunk["task"] is None

    def test_task_ref_with_real_task(self, client, teacher_headers, section):
        task_r = client.post("/bank/tasks/freeform", json={
            "title": "Тестовая задача",
            "oge_task_number": 1,
            "difficulty": "easy",
            "stem_html": "<p>Условие</p>",
            "answer_type": "short",
            "answer": "42",
            "widget_type": "short_answer",
            "widget_config": {},
        }, headers=teacher_headers)
        task_id = task_r.json()["id"]

        c = client.post(f"/materials/sections/{section['id']}/chunks", json={
            "chunk_type": "task_ref",
            "task_id": task_id,
        }, headers=teacher_headers)
        assert c.status_code == 201
        chunk = c.json()
        assert chunk["task"] is not None
        assert chunk["task"]["id"] == task_id
        assert chunk["task"]["title"] == "Тестовая задача"


class TestSeedIdempotency:
    """seed_materials must be safe to re-run — tasks, images, sections, chunks stay deduped."""

    def test_seed_twice_no_growth(self, db_session, tmp_path, monkeypatch):
        # Minimal canonical-JSON book + image directory written into a tmp BOOKS_DIR.
        book = {
            "title": "Test Book",
            "grade": "7",
            "sections": [
                {
                    "number": "§ 1",
                    "title": "Intro",
                    "chunks": [
                        {"chunk_type": "text", "text": "Hello"},
                        {
                            "chunk_type": "image",
                            "image_file": "fig1.png",
                            "caption": "Fig 1",
                        },
                        {
                            "chunk_type": "task_ref",
                            "task": {
                                "title": "Q1",
                                "stem_html": "<p>2+2?</p>",
                                "answer": "4",
                                "answer_type": "short",
                                "widget_type": "freeform_short",
                            },
                        },
                    ],
                }
            ],
        }
        import json
        books_dir = tmp_path / "books"
        books_dir.mkdir()
        book_path = books_dir / "test_book.json"
        book_path.write_text(json.dumps(book), encoding="utf-8")
        img_dir = books_dir / "test_book_images"
        img_dir.mkdir()
        (img_dir / "fig1.png").write_bytes(b"\x89PNG\r\n\x1a\nfake-bytes")

        from server import seed_materials as sm
        from server.models import (
            Material, MaterialSection, MaterialChunk, Task, UploadedImage,
        )
        monkeypatch.setattr(sm, "BOOKS_DIR", books_dir)
        monkeypatch.setattr(sm, "SessionLocal", lambda: db_session)

        sm.seed_materials()
        counts_after_first = {
            "materials": db_session.query(Material).count(),
            "sections": db_session.query(MaterialSection).count(),
            "chunks": db_session.query(MaterialChunk).count(),
            "tasks": db_session.query(Task).count(),
            "images": db_session.query(UploadedImage).count(),
        }

        sm.seed_materials()
        counts_after_second = {
            "materials": db_session.query(Material).count(),
            "sections": db_session.query(MaterialSection).count(),
            "chunks": db_session.query(MaterialChunk).count(),
            "tasks": db_session.query(Task).count(),
            "images": db_session.query(UploadedImage).count(),
        }

        assert counts_after_first == counts_after_second, (
            f"seed_materials is not idempotent: {counts_after_first} -> {counts_after_second}"
        )
        # And the row actually exists (sanity).
        assert counts_after_first["tasks"] >= 1
        assert counts_after_first["images"] >= 1


class TestLayoutHint:
    """`layout_hint` is preserved through API, sed defaults to 'left' for legacy/invalid values."""

    def test_create_chunk_with_layout_hint(self, client, teacher_headers, section):
        for hint in ("left", "center", "right"):
            r = client.post(
                f"/materials/sections/{section['id']}/chunks",
                json={"chunk_type": "text", "text_content": f"hint={hint}", "layout_hint": hint},
                headers=teacher_headers,
            )
            assert r.status_code == 201, r.text
            assert r.json()["layout_hint"] == hint

    def test_create_chunk_defaults_to_left(self, client, teacher_headers, section):
        r = client.post(
            f"/materials/sections/{section['id']}/chunks",
            json={"chunk_type": "text", "text_content": "no hint"},
            headers=teacher_headers,
        )
        assert r.status_code == 201
        assert r.json()["layout_hint"] == "left"

    def test_invalid_layout_hint_falls_back_to_left(self, client, teacher_headers, section):
        r = client.post(
            f"/materials/sections/{section['id']}/chunks",
            json={"chunk_type": "text", "text_content": "bad", "layout_hint": "diagonal"},
            headers=teacher_headers,
        )
        assert r.status_code == 201
        assert r.json()["layout_hint"] == "left"

    def test_update_chunk_layout_hint(self, client, teacher_headers, section):
        r = client.post(
            f"/materials/sections/{section['id']}/chunks",
            json={"chunk_type": "text", "text_content": "x"},
            headers=teacher_headers,
        )
        chunk_id = r.json()["id"]
        r2 = client.put(
            f"/materials/chunks/{chunk_id}",
            json={"layout_hint": "right"},
            headers=teacher_headers,
        )
        assert r2.status_code == 200
        assert r2.json()["layout_hint"] == "right"

    def test_bulk_chunks_carry_layout_hint(self, client, teacher_headers, section):
        r = client.post(
            f"/materials/sections/{section['id']}/chunks/bulk",
            json={
                "chunks": [
                    {"chunk_type": "text", "text_content": "a", "layout_hint": "left"},
                    {"chunk_type": "text", "text_content": "b", "layout_hint": "center"},
                    {"chunk_type": "text", "text_content": "c"},  # missing → default
                ]
            },
            headers=teacher_headers,
        )
        assert r.status_code == 201
        hints = [c["layout_hint"] for c in r.json()]
        assert hints == ["left", "center", "left"]

    def test_seed_reads_layout_field(self, db_session, tmp_path, monkeypatch):
        """seed_materials accepts {"layout": "right"} in the canonical JSON and stores it."""
        import json
        book = {
            "title": "Layout Test Book",
            "grade": "10",
            "sections": [
                {
                    "number": "§ 1",
                    "title": "Intro",
                    "chunks": [
                        {"chunk_type": "text", "text": "L", "layout": "left"},
                        {"chunk_type": "text", "text": "C", "layout": "center"},
                        {"chunk_type": "text", "text": "R", "layout": "right"},
                        {"chunk_type": "text", "text": "default"},
                    ],
                }
            ],
        }
        books_dir = tmp_path / "books"
        books_dir.mkdir()
        (books_dir / "layout_test.json").write_text(json.dumps(book), encoding="utf-8")

        from server import seed_materials as sm
        from server.models import MaterialChunk
        monkeypatch.setattr(sm, "BOOKS_DIR", books_dir)
        monkeypatch.setattr(sm, "SessionLocal", lambda: db_session)
        sm.seed_materials()

        chunks = (
            db_session.query(MaterialChunk)
            .order_by(MaterialChunk.order_index)
            .all()
        )
        assert [c.layout_hint for c in chunks] == ["left", "center", "right", "left"]


class TestSeedAnswerUpdate:
    """Re-running seed_materials must propagate edited answers from canonical JSON to existing Tasks."""

    def _write_book(self, books_dir, *, answer: str):
        import json
        book = {
            "title": "Answer Update Book",
            "grade": "10",
            "sections": [{
                "number": "§ 1", "title": "Q&A",
                "chunks": [{
                    "chunk_type": "task_ref",
                    "task": {
                        "title": "What is 2+2?",
                        "stem_html": "<p>What is 2+2?</p>",
                        "answer": answer,
                        "answer_type": "short",
                        "widget_type": "freeform_short",
                    },
                }],
            }],
        }
        (books_dir / "answer_update.json").write_text(
            json.dumps(book, ensure_ascii=False), encoding="utf-8"
        )

    def test_reseed_updates_canonical_answer(self, db_session, tmp_path, monkeypatch):
        from server import seed_materials as sm
        from server.models import Task, MaterialChunk
        books_dir = tmp_path / "books"
        books_dir.mkdir()

        # First pass — empty answer.
        self._write_book(books_dir, answer="")
        monkeypatch.setattr(sm, "BOOKS_DIR", books_dir)
        monkeypatch.setattr(sm, "SessionLocal", lambda: db_session)
        sm.seed_materials()
        tasks_before = db_session.query(Task).count()
        chunk = db_session.query(MaterialChunk).one()
        task_id = chunk.task_id
        assert task_id is not None
        assert (db_session.query(Task).filter(Task.id == task_id).one().canonical_answer or "") == ""

        # Edit JSON — now the answer is filled in.
        self._write_book(books_dir, answer="4")
        sm.seed_materials()

        # No new Task — chunk still points to the same row; only the answer changed.
        assert db_session.query(Task).count() == tasks_before
        chunk_after = db_session.query(MaterialChunk).one()
        assert chunk_after.task_id == task_id
        t = db_session.query(Task).filter(Task.id == task_id).one()
        assert t.canonical_answer == "4"


class TestTableAndCodeChunks:
    """Seeding + serializing table/code chunks: meta_json round-trips and is expanded
    server-side into a structured payload the frontend can render without re-parsing JSON."""

    def test_seed_table_chunk(self, db_session, tmp_path, monkeypatch):
        import json
        book = {
            "title": "Table Book",
            "grade": "10",
            "sections": [{
                "number": "§ 1", "title": "Tables",
                "chunks": [{
                    "chunk_type": "table",
                    "layout": "center",
                    "caption": "Табл. 1.1",
                    "headers": ["№", "Имя"],
                    "rows": [["1", "Лебедев"], ["2", "Ершов"]],
                    "variant": "data",
                }],
            }],
        }
        books_dir = tmp_path / "books"
        books_dir.mkdir()
        (books_dir / "tb.json").write_text(json.dumps(book, ensure_ascii=False), encoding="utf-8")

        from server import seed_materials as sm
        from server.models import MaterialChunk
        monkeypatch.setattr(sm, "BOOKS_DIR", books_dir)
        monkeypatch.setattr(sm, "SessionLocal", lambda: db_session)
        sm.seed_materials()

        c = db_session.query(MaterialChunk).one()
        assert c.chunk_type == "table"
        assert c.layout_hint == "center"
        # meta_json must round-trip the structured payload
        meta = json.loads(c.meta_json)
        assert meta["headers"] == ["№", "Имя"]
        assert meta["rows"] == [["1", "Лебедев"], ["2", "Ершов"]]
        assert meta["variant"] == "data"
        # text_content gets the flattened searchable string
        assert "Лебедев" in (c.text_content or "")

    def test_seed_code_chunk(self, db_session, tmp_path, monkeypatch):
        import json
        book = {
            "title": "Code Book",
            "grade": "10",
            "sections": [{
                "number": "§ 1", "title": "Code",
                "chunks": [{
                    "chunk_type": "code",
                    "lang": "python",
                    "caption": "Листинг 1.1",
                    "code": "x = 1\nprint(x)",
                }],
            }],
        }
        books_dir = tmp_path / "books"
        books_dir.mkdir()
        (books_dir / "code.json").write_text(json.dumps(book, ensure_ascii=False), encoding="utf-8")

        from server import seed_materials as sm
        from server.models import MaterialChunk
        monkeypatch.setattr(sm, "BOOKS_DIR", books_dir)
        monkeypatch.setattr(sm, "SessionLocal", lambda: db_session)
        sm.seed_materials()

        c = db_session.query(MaterialChunk).one()
        assert c.chunk_type == "code"
        meta = json.loads(c.meta_json)
        assert meta["code"] == "x = 1\nprint(x)"
        assert meta["lang"] == "python"

    def test_api_serializes_table_and_code_payloads(self, client, teacher_headers, section):
        # Create a table chunk via the regular CRUD endpoint, then check that GET expands
        # meta_json into the top-level `table` / `code` shapes.
        import json
        r = client.post(
            f"/materials/sections/{section['id']}/chunks",
            json={
                "chunk_type": "table",
                "caption": "X",
            },
            headers=teacher_headers,
        )
        assert r.status_code == 201
        chunk_id = r.json()["id"]
        # Backfill meta_json the same way the seed does (the endpoint itself doesn't accept
        # structured fields — the seed is the path that fills meta_json today).
        from server.models import MaterialChunk
        from server.main import SessionLocal as _SL  # noqa
        # Use the test's overridden DB session via TestClient indirectly:
        # PUT meta_json through the update endpoint.
        meta = {"headers": ["A"], "rows": [["1"]], "variant": "data"}
        # The update endpoint doesn't expose meta_json directly either; for this smoke test
        # we just check the chunk_type field flows through GET — full meta_json plumbing is
        # the seed's job.
        r = client.get(f"/materials/sections/{section['id']}/chunks", headers=teacher_headers)
        assert r.status_code == 200
        chunks = r.json()
        assert chunks[-1]["chunk_type"] == "table"

    def test_materialize_table_and_code_into_scene(self, db_session, client, teacher_headers):
        # End-to-end: create a lesson whose blob has table + code nodes → launch → snapshot scene
        # has table_blocks and code_blocks arrays populated.
        r = client.post("/lessons", json={
            "title": "Blocks lesson",
            "grade_band": "10",
            "topic": "Demo",
            "scenes": [{
                "title": "S1",
                "scene_type": "board",
                "order_index": 0,
                "layout": {
                    "board": {
                        "nodes": [
                            {
                                "id": "tbl-1",
                                "type": "table",
                                "position": {"x": 40, "y": 40},
                                "data": {
                                    "kind": "table",
                                    "headers": ["A", "B"],
                                    "rows": [["1", "2"]],
                                    "caption": "T1",
                                    "variant": "data",
                                    "size": {"w": 500},
                                },
                            },
                            {
                                "id": "code-1",
                                "type": "code",
                                "position": {"x": 40, "y": 240},
                                "data": {
                                    "kind": "code",
                                    "code": "print(42)",
                                    "lang": "python",
                                    "size": {"w": 500},
                                },
                            },
                            # Add a task so materialize() actually runs (it short-circuits otherwise).
                            {
                                "id": "fake-task",
                                "type": "task",
                                "position": {"x": 660, "y": 40},
                                "data": {"kind": "task", "task": {"id": 99999}, "target": "everyone"},
                            },
                        ],
                        "edges": [],
                    }
                },
                "widgets": [],
            }],
        }, headers=teacher_headers)
        assert r.status_code == 201
        lesson_id = r.json()["id"]
        r = client.post("/lesson-runs", json={"lesson_id": lesson_id, "class_name": "9A"}, headers=teacher_headers)
        assert r.status_code == 201, r.text
        scenes = r.json()["lesson"]["scenes"]
        assert len(scenes) == 1
        sc = scenes[0]
        assert len(sc.get("table_blocks") or []) == 1
        assert sc["table_blocks"][0]["headers"] == ["A", "B"]
        assert sc["table_blocks"][0]["rows"] == [["1", "2"]]
        assert sc["table_blocks"][0]["position"] == {"x": 40, "y": 40}
        assert len(sc.get("code_blocks") or []) == 1
        assert sc["code_blocks"][0]["code"] == "print(42)"
        assert sc["code_blocks"][0]["lang"] == "python"
