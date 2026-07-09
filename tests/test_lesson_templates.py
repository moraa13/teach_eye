"""Tests for lesson gallery templates (Part A of LESSON_TEMPLATES_PLAN)."""
import json


def _create_template(client, headers, title="Template"):
    payload = {
        "title": title,
        "grade_band": "8-9",
        "topic": "Template topic",
        "scenes": [
            {
                "title": "Scene 1",
                "scene_type": "board",
                "widgets": [],
                "layout": {
                    "board": {
                        "nodes": [
                            {
                                "id": "text-1",
                                "type": "text",
                                "position": {"x": 40, "y": 40},
                                "data": {
                                    "kind": "text",
                                    "text": "Hello",
                                    "variant": "heading",
                                    "style": "info",
                                    "fontSize": "lg",
                                    "size": {"w": 500},
                                },
                            }
                        ],
                        "edges": [],
                    }
                },
            },
            {
                "title": "Scene 2",
                "scene_type": "board",
                "widgets": [],
            },
        ],
    }
    resp = client.post("/lessons", json=payload, headers=headers)
    assert resp.status_code == 201, resp.text
    return resp.json()


def _mark_as_gallery(db_session, lesson_id):
    from server.models import Lesson
    lesson = db_session.query(Lesson).filter(Lesson.id == lesson_id).first()
    lesson.is_gallery_template = True
    db_session.commit()


def test_gallery_templates_visible_to_all(client, teacher_headers, second_teacher_headers, db_session):
    template = _create_template(client, teacher_headers, title="Gallery Template")
    _mark_as_gallery(db_session, template["id"])

    resp = client.get("/lesson-templates", headers=second_teacher_headers)
    assert resp.status_code == 200
    data = resp.json()
    titles = [t["title"] for t in data]
    assert "Gallery Template" in titles


def test_gallery_templates_have_scene_titles(client, teacher_headers, db_session):
    template = _create_template(client, teacher_headers, title="Template With Scenes")
    _mark_as_gallery(db_session, template["id"])

    resp = client.get("/lesson-templates", headers=teacher_headers)
    assert resp.status_code == 200
    data = resp.json()
    found = [t for t in data if t["title"] == "Template With Scenes"][0]
    assert found["scene_count"] == 2
    assert found["scene_titles"] == ["Scene 1", "Scene 2"]


def test_gallery_templates_hidden_from_normal_list(client, teacher_headers, second_teacher_headers, db_session):
    template = _create_template(client, teacher_headers, title="Hidden Template")
    _mark_as_gallery(db_session, template["id"])

    resp = client.get("/lessons", headers=second_teacher_headers)
    assert resp.status_code == 200
    titles = [l["title"] for l in resp.json()]
    assert "Hidden Template" not in titles


def test_normal_lessons_not_in_templates(client, teacher_headers):
    client.post("/lessons", json={
        "title": "My Lesson",
        "grade_band": "8-9",
        "scenes": [{"title": "S1", "scene_type": "board", "widgets": []}],
    }, headers=teacher_headers)

    resp = client.get("/lesson-templates", headers=teacher_headers)
    assert resp.status_code == 200
    titles = [t["title"] for t in resp.json()]
    assert "My Lesson" not in titles


def test_clone_creates_own_lesson(client, teacher_headers, second_teacher_headers, db_session):
    template = _create_template(client, teacher_headers, title="Clonable Template")
    _mark_as_gallery(db_session, template["id"])

    resp = client.post(f"/lesson-templates/{template['id']}/clone", headers=second_teacher_headers)
    assert resp.status_code == 201
    cloned = resp.json()
    assert cloned["title"] == "Clonable Template"
    assert cloned["status"] == "draft"

    lessons_resp = client.get("/lessons", headers=second_teacher_headers)
    my_titles = [l["title"] for l in lessons_resp.json()]
    assert "Clonable Template" in my_titles


def test_clone_copies_scenes_and_widgets(client, teacher_headers, second_teacher_headers, db_session):
    template = _create_template(client, teacher_headers, title="Template With Content")
    _mark_as_gallery(db_session, template["id"])

    resp = client.post(f"/lesson-templates/{template['id']}/clone", headers=second_teacher_headers)
    assert resp.status_code == 201
    cloned = resp.json()
    assert len(cloned["scenes"]) == 2
    assert cloned["scenes"][0]["title"] == "Scene 1"
    assert cloned["scenes"][1]["title"] == "Scene 2"


def test_clone_nonexistent_template_returns_404(client, teacher_headers):
    resp = client.post("/lesson-templates/99999/clone", headers=teacher_headers)
    assert resp.status_code == 404


def test_clone_non_gallery_returns_404(client, teacher_headers):
    lesson = _create_template(client, teacher_headers, title="Not A Template")
    resp = client.post(f"/lesson-templates/{lesson['id']}/clone", headers=teacher_headers)
    assert resp.status_code == 404


def test_serialize_scene_includes_size_style_fontsize(client, teacher_headers):
    payload = {
        "title": "Style Test",
        "grade_band": "8-9",
        "scenes": [
            {
                "title": "S1",
                "scene_type": "board",
                "widgets": [],
                "layout": {
                    "board": {
                        "nodes": [
                            {
                                "id": "text-styled",
                                "type": "text",
                                "position": {"x": 40, "y": 40},
                                "data": {
                                    "kind": "text",
                                    "text": "Styled block",
                                    "variant": "heading",
                                    "style": "info",
                                    "fontSize": "lg",
                                    "size": {"w": 600},
                                },
                            }
                        ],
                        "edges": [],
                    }
                },
            }
        ],
    }
    resp = client.post("/lessons", json=payload, headers=teacher_headers)
    assert resp.status_code == 201
    lesson = resp.json()

    resp2 = client.get(f"/lessons/{lesson['id']}?include_scenes=true", headers=teacher_headers)
    assert resp2.status_code == 200
    scenes = resp2.json()["scenes"]
    assert len(scenes) == 1
    text_blocks = scenes[0].get("text_blocks", [])
    assert len(text_blocks) == 1
    tb = text_blocks[0]
    assert tb.get("style") == "info"
    assert tb.get("fontSize") == "lg"
    assert tb.get("size") == {"w": 600}


def test_run_snapshot_layout_is_empty(client, teacher_headers):
    payload = {
        "title": "Snapshot Test",
        "grade_band": "8-9",
        "scenes": [
            {
                "title": "S1",
                "scene_type": "board",
                "widgets": [],
                "layout": {
                    "board": {
                        "nodes": [
                            {
                                "id": "comment-1",
                                "type": "comment",
                                "position": {"x": 40, "y": 40},
                                "data": {"kind": "comment", "text": "Secret comment"},
                            },
                            {
                                "id": "text-1",
                                "type": "text",
                                "position": {"x": 200, "y": 40},
                                "data": {"kind": "text", "text": "Visible", "variant": "paragraph"},
                            },
                        ],
                        "edges": [],
                    }
                },
            }
        ],
    }
    resp = client.post("/lessons", json=payload, headers=teacher_headers)
    assert resp.status_code == 201
    lesson = resp.json()

    run_resp = client.post("/lesson-runs", json={
        "lesson_id": lesson["id"],
        "class_name": "9A",
    }, headers=teacher_headers)
    assert run_resp.status_code == 201
    run_data = run_resp.json()
    run_lesson = run_data.get("lesson", {})
    for scene in run_lesson.get("scenes", []):
        assert scene.get("layout") == {}
