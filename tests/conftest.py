"""Pytest fixtures for TeachEye backend tests."""
import os
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

# Set test mode to skip Alembic migrations
os.environ["TEACHEYE_TEST_MODE"] = "1"

# Import models first to ensure all tables are registered with Base
from server.models import Base

# Import main module to get app and get_db
from server.main import app, get_db


@pytest.fixture(scope="function")
def db_engine():
    """Create in-memory SQLite for tests with shared connection."""
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    # Import all models to ensure they're registered with Base
    from server.models import (
        Teacher, Student, Task, Session, Submission,
        Lesson, LessonScene, LessonWidget, LessonRun, LessonParticipantState,
        CodeRun, LessonStarEvent, TaskTopic, TaskTopicLink, TaskTemplate,
        TaskDraft, AuthToken, TaskAttempt, LessonScoreConfig, UiLabel,
        UploadedImage, Message, LessonShare,
        Material, MaterialSection, MaterialChunk,
    )

    Base.metadata.create_all(engine)
    yield engine
    Base.metadata.drop_all(engine)


@pytest.fixture(scope="function")
def db_session(db_engine):
    """Create a new database session for each test."""
    TestingSessionLocal = sessionmaker(bind=db_engine, expire_on_commit=False)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture(scope="function")
def client(db_session):
    """Create FastAPI test client with overridden DB dependency."""
    import server.auth
    import server.models

    original_session_local = server.models.SessionLocal

    def override_get_db():
        try:
            yield db_session
        finally:
            pass

    testing_session_local = sessionmaker(bind=db_session.bind, expire_on_commit=False)
    server.models.SessionLocal = testing_session_local
    server.auth.SessionLocal = testing_session_local

    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app, raise_server_exceptions=False) as c:
        yield c

    app.dependency_overrides.clear()
    server.models.SessionLocal = original_session_local
    server.auth.SessionLocal = original_session_local


@pytest.fixture
def teacher_token(client: TestClient):
    """Register a teacher and return their auth token."""
    response = client.post("/auth/teacher/register", json={
        "name": "Test Teacher",
        "password": "testpass123",
    })
    assert response.status_code == 201, f"Registration failed: {response.text}"
    return response.json()["token"]


@pytest.fixture
def teacher_headers(teacher_token: str):
    """Return headers dict with teacher's auth token."""
    return {"Authorization": f"Bearer {teacher_token}"}


@pytest.fixture
def second_teacher_token(client: TestClient):
    """Register a second teacher (for isolation tests)."""
    response = client.post("/auth/teacher/register", json={
        "name": "Second Teacher",
        "password": "testpass456",
    })
    assert response.status_code == 201
    return response.json()["token"]


@pytest.fixture
def second_teacher_headers(second_teacher_token: str):
    """Return headers dict with second teacher's auth token."""
    return {"Authorization": f"Bearer {second_teacher_token}"}


@pytest.fixture
def student_with_pin(client: TestClient, teacher_headers: dict):
    """Create a student and issue PIN."""
    # Create student
    response = client.post("/teacher/students", json={
        "name": "Test Student",
        "class_name": "9A",
    }, headers=teacher_headers)
    assert response.status_code == 201, f"Create student failed: {response.text}"
    student_id = response.json()["id"]

    # Issue PIN
    response = client.post(f"/teacher/students/{student_id}/pin", headers=teacher_headers)
    assert response.status_code == 201, f"Issue PIN failed: {response.text}"
    pin = response.json()["pin"]

    return {"id": student_id, "pin": pin, "name": "Test Student", "class_name": "9A"}


@pytest.fixture
def student_token(client: TestClient, student_with_pin: dict):
    """Login as student and return auth token."""
    response = client.post("/auth/student/login", json={
        "student_id": student_with_pin["id"],
        "pin": student_with_pin["pin"],
    })
    assert response.status_code == 201, f"Student login failed: {response.text}"
    return response.json()["token"]


@pytest.fixture
def student_headers(student_token: str):
    """Return headers dict with student's auth token."""
    return {"Authorization": f"Bearer {student_token}"}


@pytest.fixture
def lesson(client: TestClient, teacher_headers: dict):
    """Create a lesson for the teacher."""
    response = client.post("/lessons", json={
        "title": "Test Lesson",
        "grade_band": "8-9",
        "topic": "Test Topic",
        "scenes": [
            {
                "title": "Scene 1",
                "scene_type": "board",
                "widgets": [],
            }
        ],
    }, headers=teacher_headers)
    assert response.status_code == 201, f"Create lesson failed: {response.text}"
    return response.json()


@pytest.fixture
def lesson_run(client: TestClient, teacher_headers: dict, lesson: dict):
    """Create a lesson run (start a lesson)."""
    response = client.post("/lesson-runs", json={
        "lesson_id": lesson["id"],
        "class_name": "9A",
    }, headers=teacher_headers)
    assert response.status_code == 201, f"Create lesson run failed: {response.text}"
    return response.json()
