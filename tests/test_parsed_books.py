import json


def _write_parsed_dataset(root):
    lessons_dir = root / "books" / "demo_book" / "lessons"
    pages_dir = root / "books" / "demo_book" / "pages"
    lessons_dir.mkdir(parents=True)
    pages_dir.mkdir(parents=True)

    (root / "manifest.json").write_text(json.dumps({
        "schemaVersion": 1,
        "generatedBy": "test",
        "books": [{
            "id": "demo_book",
            "title": "Demo Book",
            "profile": "textbook_pdf",
            "path": "books/demo_book/book.json",
            "pages": 1,
            "stats": {"lessonCount": 1},
        }],
    }), encoding="utf-8")

    (root / "books" / "demo_book" / "book.json").write_text(json.dumps({
        "id": "demo_book",
        "title": "Demo Book",
        "profile": "textbook_pdf",
        "pages": 1,
        "lessons": [{
            "id": "demo_lesson",
            "section": "Intro",
            "pageRange": [1],
            "path": "books/demo_book/lessons/page-001.json",
            "blockCount": 1,
            "taskCount": 1,
        }],
        "stats": {"lessonCount": 1},
    }), encoding="utf-8")

    (lessons_dir / "page-001.json").write_text(json.dumps({
        "id": "demo_lesson",
        "lesson": {"title": "Intro", "pageRange": [1]},
        "blocks": [{"id": "b1", "type": "task", "prompt": "Read"}],
        "assets": [{"id": "page-001", "kind": "page_image", "path": "books/demo_book/pages/page-001.jpg"}],
    }), encoding="utf-8")

    (pages_dir / "page-001.jpg").write_bytes(b"\xff\xd8\xff\xd9")


def test_parsed_manifest_requires_teacher(client, tmp_path, monkeypatch):
    _write_parsed_dataset(tmp_path)
    monkeypatch.setenv("PARSED_LESSON_DATA_DIR", str(tmp_path))

    response = client.get("/parsed-books/manifest")

    assert response.status_code == 401


def test_reads_manifest_book_and_lesson(client, teacher_headers, tmp_path, monkeypatch):
    _write_parsed_dataset(tmp_path)
    monkeypatch.setenv("PARSED_LESSON_DATA_DIR", str(tmp_path))

    manifest = client.get("/parsed-books/manifest", headers=teacher_headers)
    assert manifest.status_code == 200
    assert manifest.json()["books"][0]["id"] == "demo_book"

    book = client.get("/parsed-books/books/demo_book", headers=teacher_headers)
    assert book.status_code == 200
    assert book.json()["lessons"][0]["id"] == "demo_lesson"

    lesson = client.get(
        "/parsed-books/lesson",
        params={"path": "books/demo_book/lessons/page-001.json"},
        headers=teacher_headers,
    )
    assert lesson.status_code == 200
    assert lesson.json()["blocks"][0]["prompt"] == "Read"


def test_reads_asset_with_teacher_token(client, teacher_headers, tmp_path, monkeypatch):
    _write_parsed_dataset(tmp_path)
    monkeypatch.setenv("PARSED_LESSON_DATA_DIR", str(tmp_path))

    response = client.get(
        "/parsed-books/asset",
        params={"path": "books/demo_book/pages/page-001.jpg"},
        headers=teacher_headers,
    )

    assert response.status_code == 200
    assert response.content == b"\xff\xd8\xff\xd9"


def test_parsed_path_traversal_is_blocked(client, teacher_headers, tmp_path, monkeypatch):
    _write_parsed_dataset(tmp_path)
    monkeypatch.setenv("PARSED_LESSON_DATA_DIR", str(tmp_path))

    response = client.get(
        "/parsed-books/lesson",
        params={"path": "../manifest.json"},
        headers=teacher_headers,
    )

    assert response.status_code == 400
