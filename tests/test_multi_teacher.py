"""Tests for multi-teacher data isolation."""
import pytest
from fastapi.testclient import TestClient


class TestLessonIsolation:
    """Teachers can only see/edit their own lessons."""

    def test_teacher_sees_only_own_lessons(
        self, client: TestClient, teacher_headers: dict, second_teacher_headers: dict
    ):
        """Teacher A cannot see Teacher B's lessons."""
        # Teacher A creates a lesson
        response = client.post("/lessons", json={
            "title": "Teacher A Lesson",
            "scenes": [{"title": "Scene 1", "widgets": []}],
        }, headers=teacher_headers)
        assert response.status_code == 201
        lesson_a_id = response.json()["id"]

        # Teacher B creates a lesson
        response = client.post("/lessons", json={
            "title": "Teacher B Lesson",
            "scenes": [{"title": "Scene 1", "widgets": []}],
        }, headers=second_teacher_headers)
        assert response.status_code == 201
        lesson_b_id = response.json()["id"]

        # Teacher A sees only their lesson
        response = client.get("/lessons", headers=teacher_headers)
        assert response.status_code == 200
        lessons = response.json()
        assert len(lessons) == 1
        assert lessons[0]["id"] == lesson_a_id
        assert lessons[0]["title"] == "Teacher A Lesson"

        # Teacher B sees only their lesson
        response = client.get("/lessons", headers=second_teacher_headers)
        assert response.status_code == 200
        lessons = response.json()
        assert len(lessons) == 1
        assert lessons[0]["id"] == lesson_b_id
        assert lessons[0]["title"] == "Teacher B Lesson"

    def test_teacher_cannot_get_others_lesson(
        self, client: TestClient, teacher_headers: dict, second_teacher_headers: dict
    ):
        """Teacher A cannot GET Teacher B's lesson by ID."""
        # Teacher B creates a lesson
        response = client.post("/lessons", json={
            "title": "Teacher B Lesson",
            "scenes": [{"title": "Scene 1", "widgets": []}],
        }, headers=second_teacher_headers)
        lesson_b_id = response.json()["id"]

        # Teacher A tries to get it
        response = client.get(f"/lessons/{lesson_b_id}", headers=teacher_headers)
        assert response.status_code == 404

    def test_teacher_cannot_update_others_lesson(
        self, client: TestClient, teacher_headers: dict, second_teacher_headers: dict
    ):
        """Teacher A cannot UPDATE Teacher B's lesson."""
        # Teacher B creates a lesson
        response = client.post("/lessons", json={
            "title": "Teacher B Lesson",
            "scenes": [{"title": "Scene 1", "widgets": []}],
        }, headers=second_teacher_headers)
        lesson_b_id = response.json()["id"]

        # Teacher A tries to update it
        response = client.put(f"/lessons/{lesson_b_id}", json={
            "title": "Hacked Title",
            "scenes": [{"title": "Scene 1", "widgets": []}],
        }, headers=teacher_headers)
        assert response.status_code == 404

    def test_teacher_cannot_delete_others_lesson(
        self, client: TestClient, teacher_headers: dict, second_teacher_headers: dict
    ):
        """Teacher A cannot DELETE Teacher B's lesson."""
        # Teacher B creates a lesson
        response = client.post("/lessons", json={
            "title": "Teacher B Lesson",
            "scenes": [{"title": "Scene 1", "widgets": []}],
        }, headers=second_teacher_headers)
        lesson_b_id = response.json()["id"]

        # Teacher A tries to delete it
        response = client.delete(f"/lessons/{lesson_b_id}", headers=teacher_headers)
        assert response.status_code == 404

    def test_teacher_cannot_assign_author_to_others_lesson(
        self, client: TestClient, teacher_headers: dict, second_teacher_headers: dict
    ):
        """Teacher A cannot change author on Teacher B's lesson."""
        # Teacher B creates a lesson
        response = client.post("/lessons", json={
            "title": "Teacher B Lesson",
            "scenes": [{"title": "Scene 1", "widgets": []}],
        }, headers=second_teacher_headers)
        lesson_b_id = response.json()["id"]

        # Teacher A tries to assign author
        response = client.patch(f"/lessons/{lesson_b_id}/author", json={
            "author_name": "Hacker",
        }, headers=teacher_headers)
        assert response.status_code == 404


class TestStudentIsolation:
    """Teachers can only see their own students."""

    def test_teacher_sees_only_own_students(
        self, client: TestClient, teacher_headers: dict, second_teacher_headers: dict
    ):
        """Teacher A cannot see Teacher B's students."""
        # Teacher A creates a student
        response = client.post("/teacher/students", json={
            "name": "Student A",
            "class_name": "9A",
        }, headers=teacher_headers)
        assert response.status_code == 201

        # Teacher B creates a student
        response = client.post("/teacher/students", json={
            "name": "Student B",
            "class_name": "9A",
        }, headers=second_teacher_headers)
        assert response.status_code == 201

        # Teacher A sees only their student
        response = client.get("/teacher/students", headers=teacher_headers)
        assert response.status_code == 200
        students = response.json()
        assert len(students) == 1
        assert students[0]["name"] == "Student A"

        # Teacher B sees only their student
        response = client.get("/teacher/students", headers=second_teacher_headers)
        assert response.status_code == 200
        students = response.json()
        assert len(students) == 1
        assert students[0]["name"] == "Student B"

    def test_teacher_cannot_patch_other_teachers_student(
        self, client: TestClient, teacher_headers: dict, second_teacher_headers: dict
    ):
        """Teacher A modifying teacher B's student returns 404 (treated as not-found, not authz leak)."""
        r = client.post(
            "/teacher/students",
            json={"name": "Owned", "class_name": "9A"},
            headers=teacher_headers,
        )
        assert r.status_code == 201
        student_id = r.json()["id"]

        r2 = client.patch(
            f"/teacher/students/{student_id}",
            json={"name": "Hacked"},
            headers=second_teacher_headers,
        )
        assert r2.status_code == 404

        r3 = client.delete(
            f"/teacher/students/{student_id}", headers=second_teacher_headers
        )
        assert r3.status_code == 404
