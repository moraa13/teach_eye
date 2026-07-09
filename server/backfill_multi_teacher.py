"""Backfill script for multi-teacher migration.

Creates a default teacher account and assigns all existing students/lessons to it.
Run this after applying migration 020.

Usage: py -m server.backfill_multi_teacher
"""
import hashlib
import secrets
from datetime import datetime

from server.models import (
    Base,
    Lesson,
    Student,
    Teacher,
    engine,
    SessionLocal,
)


def hash_password(password: str, salt: str | None = None) -> tuple[str, str]:
    """Hash a password with PBKDF2-SHA256. Returns (hash, salt)."""
    if salt is None:
        salt = secrets.token_hex(16)
    hash_val = hashlib.pbkdf2_hmac("sha256", password.encode(), salt.encode(), 200_000).hex()
    return hash_val, salt


def backfill():
    """Create default teacher and assign all existing data to it."""
    db = SessionLocal()

    try:
        # Check if default teacher already exists
        existing = db.query(Teacher).filter(Teacher.email == "admin@school.local").first()
        if existing:
            print(f"Default teacher already exists (id={existing.id})")
            default_teacher = existing
        else:
            # Create default teacher
            password = "teacher123"
            password_hash, password_salt = hash_password(password)

            default_teacher = Teacher(
                name="Учитель",
                email="admin@school.local",
                password_hash=password_hash,
                password_salt=password_salt,
                is_admin=False,
                created_at=datetime.utcnow(),
            )
            db.add(default_teacher)
            db.flush()
            print(f"Created default teacher (id={default_teacher.id})")

        # Create admin teacher
        admin_exists = db.query(Teacher).filter(Teacher.email == "director@school.local").first()
        if not admin_exists:
            password = "admin123"
            password_hash, password_salt = hash_password(password)

            admin = Teacher(
                name="Директор",
                email="director@school.local",
                password_hash=password_hash,
                password_salt=password_salt,
                is_admin=True,
                created_at=datetime.utcnow(),
            )
            db.add(admin)
            db.flush()
            print(f"Created admin teacher (id={admin.id})")

        # Backfill students
        students_without_teacher = db.query(Student).filter(Student.teacher_id.is_(None)).all()
        if students_without_teacher:
            for student in students_without_teacher:
                student.teacher_id = default_teacher.id
            print(f"Assigned {len(students_without_teacher)} students to default teacher")

        # Backfill lessons
        lessons_without_teacher = db.query(Lesson).filter(Lesson.teacher_id.is_(None)).all()
        if lessons_without_teacher:
            for lesson in lessons_without_teacher:
                lesson.teacher_id = default_teacher.id
            print(f"Assigned {len(lessons_without_teacher)} lessons to default teacher")

        db.commit()
        print("Backfill complete!")

    except Exception as e:
        db.rollback()
        print(f"Error: {e}")
        raise
    finally:
        db.close()


if __name__ == "__main__":
    backfill()
