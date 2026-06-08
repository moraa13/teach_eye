# [VIBE-CONTEXT]
# Role: Authentication core for the role-aware web cabinets — secret hashing, opaque bearer
#       tokens, and the FastAPI dependencies (require_teacher / require_student) that gate routes.
# State: Session 20 — roster + PIN model. Teacher logs in with the shared admin password; students
#        are pre-created by the teacher and log in by picking themselves + a salted PIN.
# Why: DB-backed opaque tokens (not JWT) mirror the project's existing session-row pattern, make
#      logout / kicking a student a one-row delete, and need no secret-key management. Hashing is
#      stdlib pbkdf2 (no new dependency); the raw PIN/password is never stored.

from __future__ import annotations

import hashlib
import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta

from fastapi import Header, HTTPException

from server.models import AuthToken, SessionLocal, Student, Teacher

# pbkdf2 cost — high enough to make a 4-digit PIN brute force unpleasant, cheap enough for login.
_PBKDF2_ALGO = "sha256"
_PBKDF2_ITERATIONS = 200_000
# Tokens are long-lived for classroom convenience; revoke on logout removes the row outright.
_TOKEN_TTL = timedelta(days=30)


# ---------------------------------------------------------------------------
# Secret hashing (PIN, and any future password upgrade)
# ---------------------------------------------------------------------------

def hash_secret(raw: str, salt: str | None = None) -> tuple[str, str]:
    """Returns (hex_hash, hex_salt) for a raw secret. A fresh random salt is minted if none given."""
    salt = salt or secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac(_PBKDF2_ALGO, raw.encode("utf-8"), bytes.fromhex(salt), _PBKDF2_ITERATIONS)
    return dk.hex(), salt


def verify_secret(raw: str, expected_hash: str | None, salt: str | None) -> bool:
    """Constant-time check of a raw secret against a stored (hash, salt). False if either is missing."""
    if not expected_hash or not salt:
        return False
    candidate, _ = hash_secret(raw, salt)
    return secrets.compare_digest(candidate, expected_hash)


def generate_pin(length: int = 4) -> str:
    """Cryptographically-random numeric PIN shown to the teacher once when issued."""
    return "".join(secrets.choice("0123456789") for _ in range(length))


# ---------------------------------------------------------------------------
# Identity + token lifecycle
# ---------------------------------------------------------------------------

@dataclass
class Identity:
    """Who the current request belongs to, resolved from a bearer token.

    For students, subject_id is the persistent Student.id so every request maps to one roster
    identity; name/class_name are snapshotted at resolve time for cheap reads (e.g. /auth/me).
    For teachers, teacher_id is the Teacher.id and subject_id is None.
    """

    subject_type: str            # "teacher" | "student"
    subject_id: int | None       # Student.id for students; None for teachers
    teacher_id: int | None = None  # Teacher.id for teacher tokens; None for students
    name: str = ""
    class_name: str = ""
    is_admin: bool = False

    @property
    def is_teacher(self) -> bool:
        return self.subject_type == "teacher"

    @property
    def is_student(self) -> bool:
        return self.subject_type == "student"


def issue_token(db, subject_type: str, subject_id: int | None, teacher_id: int | None = None, ttl: timedelta = _TOKEN_TTL) -> str:
    """Mints a new opaque bearer token row for the given identity and returns the raw token."""
    now = datetime.utcnow()
    row = AuthToken(
        token=secrets.token_urlsafe(32),
        subject_type=subject_type,
        subject_id=subject_id,
        teacher_id=teacher_id,
        created_at=now,
        expires_at=now + ttl,
        last_used_at=now,
    )
    db.add(row)
    db.commit()
    return row.token


def revoke_token(db, token: str) -> None:
    """Deletes the token row — used by logout. No-op if the token is unknown."""
    db.query(AuthToken).filter(AuthToken.token == token).delete()
    db.commit()


def resolve_token(db, token: str) -> Identity | None:
    """Validates a token and returns its Identity, or None if missing/expired/orphaned.

    Expired tokens and tokens whose student was deleted are pruned on access so the table
    self-cleans. last_used_at is refreshed so idle-token cleanup is possible later.
    """
    row = db.query(AuthToken).filter(AuthToken.token == token).first()
    if not row:
        return None
    if row.expires_at and row.expires_at < datetime.utcnow():
        db.delete(row)
        db.commit()
        return None

    name, class_name = "", ""
    is_admin = False
    if row.subject_type == "student":
        student = db.query(Student).filter(Student.id == row.subject_id).first()
        if not student:
            # Roster entry removed — the token is dead weight, drop it.
            db.delete(row)
            db.commit()
            return None
        name, class_name = student.name, student.class_name
    elif row.subject_type == "teacher" and row.teacher_id:
        teacher = db.query(Teacher).filter(Teacher.id == row.teacher_id).first()
        if not teacher:
            db.delete(row)
            db.commit()
            return None
        name = teacher.name
        is_admin = teacher.is_admin

    row.last_used_at = datetime.utcnow()
    db.commit()
    return Identity(row.subject_type, row.subject_id, row.teacher_id, name, class_name, is_admin)


# ---------------------------------------------------------------------------
# FastAPI dependencies
#
# Each opens a short-lived DB session to validate the token rather than sharing the request's
# get_db session — this keeps auth.py free of any import from main.py (no circular import) at the
# cost of one extra lightweight read per guarded request, which is negligible at classroom scale.
# ---------------------------------------------------------------------------

def _extract_bearer(authorization: str | None) -> str | None:
    if not authorization:
        return None
    parts = authorization.split(None, 1)
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1].strip() or None
    return None


def bearer_token(authorization: str | None = Header(default=None)) -> str | None:
    """Dependency that returns the raw bearer token string (for logout/revoke), or None."""
    return _extract_bearer(authorization)


def optional_identity(authorization: str | None = Header(default=None)) -> Identity | None:
    """Resolves the caller if a valid token is present, else None. Never raises — for mixed routes."""
    token = _extract_bearer(authorization)
    if not token:
        return None
    db = SessionLocal()
    try:
        return resolve_token(db, token)
    finally:
        db.close()


def current_identity(authorization: str | None = Header(default=None)) -> Identity:
    """Requires any authenticated identity; 401 otherwise."""
    identity = optional_identity(authorization)
    if not identity:
        raise HTTPException(status_code=401, detail="Требуется авторизация")
    return identity


def require_teacher(authorization: str | None = Header(default=None)) -> Identity:
    """Gate for teacher-only routes."""
    identity = current_identity(authorization)
    if not identity.is_teacher:
        raise HTTPException(status_code=403, detail="Доступ только для учителя")
    return identity


def require_student(authorization: str | None = Header(default=None)) -> Identity:
    """Gate for student-only routes; guarantees identity.subject_id is a real Student.id."""
    identity = current_identity(authorization)
    if not identity.is_student or not identity.subject_id:
        raise HTTPException(status_code=403, detail="Доступ только для ученика")
    return identity


def require_admin(authorization: str | None = Header(default=None)) -> Identity:
    """Gate for admin-only routes (director/zavuch)."""
    identity = current_identity(authorization)
    if not identity.is_teacher or not identity.is_admin:
        raise HTTPException(status_code=403, detail="Доступ только для администратора")
    return identity


def login_teacher(db, name: str, password: str) -> tuple[str, Identity] | None:
    """Authenticates a teacher by name+password. Returns (token, identity) or None."""
    teacher = db.query(Teacher).filter(Teacher.name.ilike(name.strip())).first()
    if not teacher:
        return None
    if not verify_secret(password, teacher.password_hash, teacher.password_salt):
        return None

    token = issue_token(db, "teacher", None, teacher_id=teacher.id)
    teacher.last_login_at = datetime.utcnow()
    db.commit()

    identity = Identity("teacher", None, teacher.id, teacher.name, "", teacher.is_admin)
    return token, identity
