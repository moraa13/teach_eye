"""Tests for authentication endpoints."""
import pytest
from fastapi.testclient import TestClient

import server.main as main_module


@pytest.fixture(autouse=True)
def clear_student_login_failures():
    main_module._student_login_failures.clear()
    yield
    main_module._student_login_failures.clear()


def test_register_teacher(client: TestClient):
    """Teacher can register with name and password."""
    response = client.post("/auth/teacher/register", json={
        "name": "New Teacher",
        "password": "securepass",
    })
    assert response.status_code == 201
    data = response.json()
    assert "token" in data
    assert "profile" in data
    assert data["profile"]["name"] == "New Teacher"


def test_login_teacher(client: TestClient):
    """Teacher can login after registration."""
    # Register first
    reg_response = client.post("/auth/teacher/register", json={
        "name": "Login Teacher",
        "password": "testpass",
    })
    assert reg_response.status_code == 201

    # Login
    response = client.post("/auth/teacher/login", json={
        "name": "Login Teacher",
        "password": "testpass",
    })
    assert response.status_code == 201  # Login also returns 201 in current implementation
    assert "token" in response.json()


def test_login_wrong_password(client: TestClient):
    """Login fails with wrong password."""
    client.post("/auth/teacher/register", json={
        "name": "Wrong Pass Teacher",
        "password": "correctpass",
    })

    response = client.post("/auth/teacher/login", json={
        "name": "Wrong Pass Teacher",
        "password": "wrongpass",
    })
    assert response.status_code == 401


def test_protected_endpoint_no_token(client: TestClient):
    """Protected endpoint returns 401 without token."""
    response = client.get("/lessons")
    assert response.status_code == 401


def test_protected_endpoint_invalid_token(client: TestClient):
    """Protected endpoint returns 401 with invalid token."""
    response = client.get("/lessons", headers={
        "Authorization": "Bearer invalid_token"
    })
    assert response.status_code == 401


def test_student_login_wrong_student_and_pin_share_error(
    client: TestClient, student_with_pin: dict,
):
    """Student login should not reveal whether the student id exists."""
    missing = client.post("/auth/student/login", json={
        "student_id": 999999,
        "pin": "0000",
    })
    wrong_pin = client.post("/auth/student/login", json={
        "student_id": student_with_pin["id"],
        "pin": "0000",
    })

    assert missing.status_code == 401
    assert wrong_pin.status_code == 401
    assert missing.json()["detail"] == wrong_pin.json()["detail"]


def test_student_login_rate_limited_after_wrong_pins(
    client: TestClient, student_with_pin: dict,
):
    """Repeated wrong PINs block further attempts for this student/client key."""
    payload = {"student_id": student_with_pin["id"], "pin": "0000"}
    for _ in range(main_module._STUDENT_LOGIN_MAX_ATTEMPTS - 1):
        response = client.post("/auth/student/login", json=payload)
        assert response.status_code == 401

    blocked = client.post("/auth/student/login", json=payload)
    assert blocked.status_code == 429

    still_blocked = client.post("/auth/student/login", json={
        "student_id": student_with_pin["id"],
        "pin": student_with_pin["pin"],
    })
    assert still_blocked.status_code == 429


def test_student_login_success_resets_failed_counter(
    client: TestClient, student_with_pin: dict,
):
    """A valid PIN clears earlier failed attempts for the same key."""
    wrong = client.post("/auth/student/login", json={
        "student_id": student_with_pin["id"],
        "pin": "0000",
    })
    assert wrong.status_code == 401
    assert main_module._student_login_failures

    ok = client.post("/auth/student/login", json={
        "student_id": student_with_pin["id"],
        "pin": student_with_pin["pin"],
    })
    assert ok.status_code == 201
    assert not main_module._student_login_failures
