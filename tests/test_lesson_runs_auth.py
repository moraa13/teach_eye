"""Tests for lesson-runs authorization (Phase A.2 security fixes)."""
import pytest
from fastapi.testclient import TestClient


def test_create_run_anonymous_forbidden(client: TestClient, lesson: dict):
    """Anonymous POST /lesson-runs returns 401."""
    response = client.post("/lesson-runs", json={
        "lesson_id": lesson["id"],
        "class_name": "9A",
    })
    assert response.status_code == 401


def test_create_run_other_teacher_forbidden(
    client: TestClient, lesson: dict, second_teacher_headers: dict,
):
    """Teacher B cannot start a lesson run from Teacher A's lesson."""
    response = client.post("/lesson-runs", json={
        "lesson_id": lesson["id"],
        "class_name": "9A",
    }, headers=second_teacher_headers)
    assert response.status_code == 404


def test_create_run_own_lesson_ok(
    client: TestClient, lesson: dict, teacher_headers: dict,
):
    """Teacher can start a run from their own lesson."""
    response = client.post("/lesson-runs", json={
        "lesson_id": lesson["id"],
        "class_name": "9A",
    }, headers=teacher_headers)
    assert response.status_code == 201


def test_list_runs_anonymous_forbidden(client: TestClient):
    """Anonymous GET /lesson-runs returns 401."""
    response = client.get("/lesson-runs")
    assert response.status_code == 401


def test_list_runs_teacher_isolation(
    client: TestClient, teacher_headers: dict, second_teacher_headers: dict, lesson: dict,
):
    """Teacher A does not see Teacher B's runs."""
    client.post("/lesson-runs", json={
        "lesson_id": lesson["id"],
        "class_name": "9A",
    }, headers=teacher_headers)

    runs_a = client.get("/lesson-runs", headers=teacher_headers).json()
    runs_b = client.get("/lesson-runs", headers=second_teacher_headers).json()

    assert len(runs_a) >= 1
    assert len(runs_b) == 0


def test_advance_anonymous_forbidden(
    client: TestClient, lesson_run: dict,
):
    """Anonymous POST /lesson-runs/{id}/advance returns 401."""
    run_id = lesson_run["run"]["id"]
    response = client.post(f"/lesson-runs/{run_id}/advance", json={})
    assert response.status_code == 401


def test_inject_widget_anonymous_forbidden(
    client: TestClient, lesson_run: dict,
):
    """Anonymous widget injection returns 401."""
    run_id = lesson_run["run"]["id"]
    response = client.post(
        f"/lesson-runs/{run_id}/scenes/0/widgets",
        json={"task_id": 1},
    )
    assert response.status_code == 401


def test_award_stars_anonymous_forbidden(
    client: TestClient, lesson_run: dict,
):
    """Anonymous star award returns 401."""
    run_id = lesson_run["run"]["id"]
    response = client.post(
        f"/lesson-runs/{run_id}/participants/1/stars",
        json={"delta_tenths": 1, "reason": "test"},
    )
    assert response.status_code == 401


def test_join_legacy_session_id_rejected(client: TestClient, lesson_run: dict):
    """Anonymous join cannot attach to an existing session by id."""
    run_id = lesson_run["run"]["id"]
    response = client.post(f"/lesson-runs/{run_id}/join", json={"session_id": 1})
    assert response.status_code == 400
    assert "student_name" in response.json()["detail"]


def test_join_guest_name_class_still_ok(client: TestClient, lesson_run: dict):
    """Anonymous guest join still works for classroom demos."""
    run_id = lesson_run["run"]["id"]
    response = client.post(
        f"/lesson-runs/{run_id}/join",
        json={"student_name": "Guest Student", "class_name": "9A"},
    )
    assert response.status_code == 201
    assert response.json()["session_id"] > 0


class TestRunLaunchFromAssembledLesson:
    """Regression: POST /lesson-runs must materialize scenes whose blob contains task nodes
    that point at real bank tasks (i.e. lessons built via AssembleLessonModal). Previously
    `materialize_scenes_from_board` referenced an undefined `node_positions`, blowing up
    with NameError → 500 the moment a teacher pressed «Запустить»."""

    def test_run_lesson_with_task_node_in_blob(self, client, teacher_headers):
        # 1. Create a freeform task (acts as the «bank» task that an assembled lesson points to).
        r = client.post("/bank/tasks/freeform", json={
            "title": "Q",
            "stem_html": "<p>Q?</p>",
            "answer_type": "short",
            "answer": "A",
            "widget_type": "freeform_short",
            "widget_config": {},
        }, headers=teacher_headers)
        assert r.status_code == 201
        task_id = r.json()["id"]

        # 2. Create a lesson whose scene blob has a task node — this mirrors what
        # lessonAssembly.buildSceneBlob produces.
        r = client.post("/lessons", json={
            "title": "Assembly Smoke",
            "grade_band": "10",
            "topic": "Smoke",
            "scenes": [{
                "title": "Scene 1",
                "scene_type": "board",
                "order_index": 0,
                "layout": {
                    "board": {
                        "nodes": [
                            {
                                "id": "chunk-1",
                                "type": "text",
                                "position": {"x": 40, "y": 40},
                                "data": {"kind": "text", "text": "Hi", "variant": "heading", "size": {"w": 560}},
                            },
                            {
                                "id": "chunk-2",
                                "type": "task",
                                "position": {"x": 660, "y": 40},
                                "data": {
                                    "kind": "task",
                                    "task": {"id": task_id, "title": "Q"},
                                    "target": "everyone",
                                    "order_in_scene": 0,
                                },
                            },
                        ],
                        "edges": [],
                    }
                },
                "widgets": [],
            }],
        }, headers=teacher_headers)
        assert r.status_code == 201, r.text
        lesson_id = r.json()["id"]

        # 3. Launch — must succeed (used to crash with NameError: node_positions).
        r = client.post(
            "/lesson-runs",
            json={"lesson_id": lesson_id, "class_name": "9A"},
            headers=teacher_headers,
        )
        assert r.status_code == 201, r.text
        body = r.json()
        scenes = body["lesson"]["scenes"]
        assert len(scenes) == 1
        # The materialized scene must carry the widget that came from the task node.
        widgets = scenes[0].get("widgets") or []
        assert len(widgets) == 1
        assert widgets[0].get("position") == {"x": 660, "y": 40}
