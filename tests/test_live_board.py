"""Tests for the Live Board API endpoints."""
import pytest
from fastapi.testclient import TestClient


def _run_id(lesson_run: dict) -> int:
    return lesson_run["run"]["id"]


class TestBoardEvents:
    def test_post_events_returns_last_seq(self, client: TestClient, teacher_headers: dict, lesson_run: dict):
        run_id = _run_id(lesson_run)
        events = [
            {"event_type": "stroke", "page_index": 0, "payload": {"id": "st-1", "gid": "st-1", "color": "#000", "width": 4, "points": [[0, 0], [10, 10]]}},
            {"event_type": "stroke", "page_index": 0, "payload": {"id": "st-2", "gid": "st-2", "color": "#f00", "width": 2, "points": [[5, 5], [20, 20]]}},
        ]
        r = client.post(f"/lesson-runs/{run_id}/board/events", json={"events": events}, headers=teacher_headers)
        assert r.status_code == 200
        data = r.json()
        assert data["last_seq"] > 0

    def test_post_events_seq_grows(self, client: TestClient, teacher_headers: dict, lesson_run: dict):
        run_id = _run_id(lesson_run)
        events1 = [{"event_type": "stroke", "page_index": 0, "payload": {"id": "st-a", "gid": "st-a", "color": "#000", "width": 4, "points": [[0, 0], [10, 10]]}}]
        r1 = client.post(f"/lesson-runs/{run_id}/board/events", json={"events": events1}, headers=teacher_headers)
        assert r1.status_code == 200
        seq1 = r1.json()["last_seq"]

        events2 = [{"event_type": "stroke", "page_index": 0, "payload": {"id": "st-b", "gid": "st-b", "color": "#f00", "width": 2, "points": [[1, 1], [2, 2]]}}]
        r2 = client.post(f"/lesson-runs/{run_id}/board/events", json={"events": events2}, headers=teacher_headers)
        assert r2.status_code == 200
        assert r2.json()["last_seq"] > seq1

    def test_get_since_incremental(self, client: TestClient, teacher_headers: dict, lesson_run: dict):
        run_id = _run_id(lesson_run)

        r0 = client.get(f"/lesson-runs/{run_id}/board?since=0")
        baseline_seq = r0.json()["last_seq"]

        events = [{"event_type": "stroke", "page_index": 0, "payload": {"id": "st-inc", "gid": "st-inc", "color": "#000", "width": 4, "points": [[0, 0], [10, 10]]}}]
        r1 = client.post(f"/lesson-runs/{run_id}/board/events", json={"events": events}, headers=teacher_headers)
        assert r1.status_code == 200
        new_seq = r1.json()["last_seq"]

        r2 = client.get(f"/lesson-runs/{run_id}/board?since={baseline_seq}")
        assert r2.status_code == 200
        data = r2.json()
        assert len(data["events"]) >= 1
        assert all(e["seq"] > baseline_seq for e in data["events"])

        r3 = client.get(f"/lesson-runs/{run_id}/board?since={new_seq}")
        assert r3.status_code == 200
        assert len(r3.json()["events"]) == 0

    def test_get_board_no_auth_required(self, client: TestClient, lesson_run: dict):
        run_id = _run_id(lesson_run)
        r = client.get(f"/lesson-runs/{run_id}/board?since=0")
        assert r.status_code == 200

    def test_post_events_requires_teacher(self, client: TestClient, lesson_run: dict):
        run_id = _run_id(lesson_run)
        events = [{"event_type": "stroke", "page_index": 0, "payload": {"id": "st-x", "gid": "st-x", "color": "#000", "width": 4, "points": [[0, 0], [1, 1]]}}]
        r = client.post(f"/lesson-runs/{run_id}/board/events", json={"events": events})
        assert r.status_code == 401

    def test_post_events_unknown_type(self, client: TestClient, teacher_headers: dict, lesson_run: dict):
        run_id = _run_id(lesson_run)
        events = [{"event_type": "bogus", "page_index": 0, "payload": {}}]
        r = client.post(f"/lesson-runs/{run_id}/board/events", json={"events": events}, headers=teacher_headers)
        assert r.status_code == 400

    def test_post_events_too_many_points(self, client: TestClient, teacher_headers: dict, lesson_run: dict):
        run_id = _run_id(lesson_run)
        points = [[i, i] for i in range(2001)]
        events = [{"event_type": "stroke", "page_index": 0, "payload": {"id": "st-big", "gid": "st-big", "color": "#000", "width": 4, "points": points}}]
        r = client.post(f"/lesson-runs/{run_id}/board/events", json={"events": events}, headers=teacher_headers)
        assert r.status_code == 400

    def test_post_events_other_teacher_forbidden(
        self, client: TestClient, second_teacher_headers: dict, lesson_run: dict
    ):
        """A different teacher cannot inject events into someone else's lesson run."""
        run_id = _run_id(lesson_run)
        events = [{"event_type": "stroke", "page_index": 0, "payload": {"id": "st-z", "gid": "st-z", "color": "#000", "width": 4, "points": [[0, 0], [1, 1]]}}]
        r = client.post(f"/lesson-runs/{run_id}/board/events", json={"events": events}, headers=second_teacher_headers)
        assert r.status_code == 403


class TestBoardState:
    def test_patch_state_active(self, client: TestClient, teacher_headers: dict, lesson_run: dict):
        run_id = _run_id(lesson_run)
        r = client.post(f"/lesson-runs/{run_id}/board/state", json={"active": True}, headers=teacher_headers)
        assert r.status_code == 200, f"body: {r.text}"
        data = r.json()
        assert data["teacher_state"]["board_active"] is True

    def test_patch_state_page(self, client: TestClient, teacher_headers: dict, lesson_run: dict):
        run_id = _run_id(lesson_run)
        r = client.post(f"/lesson-runs/{run_id}/board/state", json={"page": 1}, headers=teacher_headers)
        assert r.status_code == 200, f"body: {r.text}"
        assert r.json()["teacher_state"]["board_page"] == 1

    def test_add_page_increments(self, client: TestClient, teacher_headers: dict, lesson_run: dict):
        run_id = _run_id(lesson_run)
        r0 = client.get(f"/lesson-runs/{run_id}/board?since=0")
        before_pages = r0.json()["pages"]

        r = client.post(f"/lesson-runs/{run_id}/board/state", json={"add_page": True}, headers=teacher_headers)
        assert r.status_code == 200, f"body: {r.text}"
        assert r.json()["teacher_state"]["board_pages"] == before_pages + 1

    def test_state_requires_teacher(self, client: TestClient, lesson_run: dict):
        run_id = _run_id(lesson_run)
        r = client.post(f"/lesson-runs/{run_id}/board/state", json={"active": True})
        assert r.status_code == 401

    def test_state_other_teacher_forbidden(
        self, client: TestClient, second_teacher_headers: dict, lesson_run: dict
    ):
        """A different teacher cannot flip another teacher's board state."""
        run_id = _run_id(lesson_run)
        r = client.post(f"/lesson-runs/{run_id}/board/state", json={"active": True}, headers=second_teacher_headers)
        assert r.status_code == 403

    def test_board_state_in_get_board(self, client: TestClient, teacher_headers: dict, lesson_run: dict):
        run_id = _run_id(lesson_run)
        client.post(f"/lesson-runs/{run_id}/board/state", json={"active": True}, headers=teacher_headers)
        r = client.get(f"/lesson-runs/{run_id}/board?since=0")
        assert r.status_code == 200
        data = r.json()
        assert data["active"] is True


class TestBoardEndedRun:
    def test_post_events_ended_run_409(self, client: TestClient, teacher_headers: dict, lesson_run: dict):
        run_id = _run_id(lesson_run)
        r_end = client.post(f"/lesson-runs/{run_id}/end", headers=teacher_headers)
        assert r_end.status_code == 200, f"end failed: {r_end.text}"

        events = [{"event_type": "stroke", "page_index": 0, "payload": {"id": "st-e", "gid": "st-e", "color": "#000", "width": 4, "points": [[0, 0], [1, 1]]}}]
        r = client.post(f"/lesson-runs/{run_id}/board/events", json={"events": events}, headers=teacher_headers)
        assert r.status_code == 409

    def test_post_state_ended_run_409(self, client: TestClient, teacher_headers: dict, lesson_run: dict):
        run_id = _run_id(lesson_run)
        r_end = client.post(f"/lesson-runs/{run_id}/end", headers=teacher_headers)
        assert r_end.status_code == 200, f"end failed: {r_end.text}"

        r = client.post(f"/lesson-runs/{run_id}/board/state", json={"active": True}, headers=teacher_headers)
        assert r.status_code == 409