"""Tests for task bank and grading."""
import pytest
from fastapi.testclient import TestClient


class TestTaskBank:
    """Task bank CRUD tests."""

    def test_list_tasks(self, client: TestClient, teacher_headers: dict):
        """Can list tasks from the bank."""
        response = client.get("/bank/tasks", headers=teacher_headers)
        assert response.status_code == 200
        assert isinstance(response.json(), list)

    def test_create_freeform_task(self, client: TestClient, teacher_headers: dict):
        """Teacher can create a freeform task."""
        response = client.post("/bank/tasks/freeform", json={
            "title": "My Custom Task",
            "oge_task_number": 1,
            "difficulty": "easy",
            "stem_html": "<p>What is 2+2?</p>",
            "answer_type": "short",
            "answer": "4",
            "widget_type": "freeform_short",
            "widget_config": {"prompt": "What is 2+2?"},
        }, headers=teacher_headers)
        assert response.status_code == 201
        data = response.json()
        assert data["title"] == "My Custom Task"
        assert data["oge_task_number"] == 1
        assert data["difficulty"] == "easy"

    def test_create_freeform_task_requires_auth(self, client: TestClient):
        """Creating a freeform task requires authentication."""
        response = client.post("/bank/tasks/freeform", json={
            "title": "Unauthorized Task",
            "stem_html": "<p>Test</p>",
            "answer_type": "short",
            "answer": "test",
            "widget_type": "freeform_short",
            "widget_config": {},
        })
        assert response.status_code == 401

    def test_delete_task(self, client: TestClient, teacher_headers: dict):
        """Teacher can delete (archive) a task."""
        # Create a task
        response = client.post("/bank/tasks/freeform", json={
            "title": "To Delete",
            "stem_html": "<p>Delete me</p>",
            "answer_type": "short",
            "answer": "x",
            "widget_type": "freeform_short",
            "widget_config": {},
        }, headers=teacher_headers)
        task_id = response.json()["id"]

        # Delete it
        response = client.delete(f"/bank/tasks/{task_id}", headers=teacher_headers)
        assert response.status_code == 204


class TestGrading:
    """Task grading tests."""

    def test_grade_correct_answer(self, client: TestClient, student_headers: dict, teacher_headers: dict):
        """Grading a correct answer returns correct=True."""
        # Create a task first (freeform is teacher-authored).
        response = client.post("/bank/tasks/freeform", json={
            "title": "Math Task",
            "stem_html": "<p>What is 2+2?</p>",
            "answer_type": "short",
            "answer": "4",
            "widget_type": "freeform_short",
            "widget_config": {},
        }, headers=teacher_headers)
        task_id = response.json()["id"]

        # Grade correct answer
        response = client.post(f"/bank/tasks/{task_id}/grade", json={
            "answer": "4",
        }, headers=student_headers)
        assert response.status_code == 200
        data = response.json()
        assert data["correct"] is True
        assert isinstance(data.get("voice_line"), str) and data["voice_line"]

    def test_grade_incorrect_answer(self, client: TestClient, student_headers: dict, teacher_headers: dict):
        """Grading an incorrect answer returns correct=False."""
        # Create a task (freeform is teacher-authored).
        response = client.post("/bank/tasks/freeform", json={
            "title": "Math Task",
            "stem_html": "<p>What is 2+2?</p>",
            "answer_type": "short",
            "answer": "4",
            "widget_type": "freeform_short",
            "widget_config": {},
        }, headers=teacher_headers)
        task_id = response.json()["id"]

        # Grade incorrect answer
        response = client.post(f"/bank/tasks/{task_id}/grade", json={
            "answer": "5",
        }, headers=student_headers)
        assert response.status_code == 200
        data = response.json()
        assert data["correct"] is False
        assert isinstance(data.get("voice_line"), str) and data["voice_line"]

    def test_grade_requires_student_auth(self, client: TestClient, teacher_headers: dict):
        """Grading requires student authentication."""
        response = client.post("/bank/tasks/1/grade", json={
            "answer": "4",
        }, headers=teacher_headers)
        assert response.status_code == 403


class TestTaskVerify:
    """Task verification (shared/task_verify.py) tests."""

    def test_exact_match(self):
        """Exact match verification."""
        from shared.task_verify import check_answer
        assert check_answer("hello", "hello", "exact") is True
        assert check_answer("Hello", "hello", "exact", {"casefold": True}) is True
        assert check_answer("world", "hello", "exact") is False

    def test_numeric_match(self):
        """Numeric match with tolerance."""
        from shared.task_verify import check_answer
        assert check_answer("42", "42", "numeric") is True
        assert check_answer("42.0", "42", "numeric") is True
        assert check_answer("42.01", "42", "numeric", {"tolerance": 0.1}) is True
        assert check_answer("43", "42", "numeric") is False

    def test_set_match(self):
        """Set match (unordered)."""
        from shared.task_verify import check_answer
        assert check_answer("a,b,c", "a,b,c", "set") is True
        assert check_answer("c,b,a", "a,b,c", "set") is True
        assert check_answer("a,b", "a,b,c", "set") is False

    def test_regex_match(self):
        """Regex pattern match."""
        from shared.task_verify import check_answer
        assert check_answer("abc123", None, "regex", {"pattern": r"^[a-z]+\d+$"}) is True
        assert check_answer("123abc", None, "regex", {"pattern": r"^[a-z]+\d+$"}) is False


class TestAutoGradedFlag:
    """task_to_widget config must signal whether the student widget should hit /grade or
    fall back to a self-check UX. Book-imported open-ended tasks (verify_kind='none') must
    set auto_graded=False so the widget doesn't render every answer as wrong."""

    def _make_task(self, db_session, *, verify_kind: str):
        from server.models import Task
        from server.lesson_mode import dump_json
        t = Task(
            title="Open-ended Q",
            task_type="freeform",
            answer_format="long",
            canonical_answer="reference answer",
            verify_kind=verify_kind,
            bank_status="published",
            task_spec_json=dump_json({"stem_html": "<p>Why?</p>", "answer_type": "long"}),
        )
        db_session.add(t)
        db_session.commit()
        return t

    def test_none_verify_kind_sets_auto_graded_false(self, db_session):
        from server import task_bank
        t = self._make_task(db_session, verify_kind="none")
        spec = task_bank.task_to_widget(t)
        assert spec["config"]["auto_graded"] is False
        assert spec["config"]["server_graded"] is False

    def test_exact_verify_kind_sets_auto_graded_true(self, db_session):
        from server import task_bank
        t = self._make_task(db_session, verify_kind="exact")
        spec = task_bank.task_to_widget(t)
        assert spec["config"]["auto_graded"] is True
        assert spec["config"]["server_graded"] is True
