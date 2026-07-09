"""Seed a school: admin + teachers from CSV.

Usage:
    python -m server.seed_school [--csv scripts/teachers.csv]

Creates teachers listed in the CSV. Passwords are printed ONCE to stdout.
"""
import argparse
import csv
import secrets
import string
from pathlib import Path

from server.models import SessionLocal, Teacher
from server.auth import hash_secret


DEFAULT_CSV = Path(__file__).resolve().parent.parent / "scripts" / "teachers.csv"


def _random_password(length: int = 12) -> str:
    alphabet = string.ascii_letters + string.digits
    return "".join(secrets.choice(alphabet) for _ in range(length))


def seed_school(csv_path: Path) -> None:
    db = SessionLocal()
    try:
        with open(csv_path, newline="", encoding="utf-8") as f:
            reader = csv.DictReader(f)
            teachers_created = 0
            print("\n=== TeachEye: создание учителей ===\n")
            for row in reader:
                name = row.get("name", "").strip()
                if not name:
                    continue
                existing = db.query(Teacher).filter(Teacher.name.ilike(name)).first()
                if existing:
                    print(f"  [skip] {name} — уже существует")
                    continue
                password = _random_password()
                pw_hash, pw_salt = hash_secret(password)
                teacher = Teacher(
                    name=name,
                    password_hash=pw_hash,
                    password_salt=pw_salt,
                    is_admin=False,
                )
                db.add(teacher)
                db.commit()
                teachers_created += 1
                print(f"  [ok]   {name}  →  пароль: {password}")
            print(f"\nСоздано учителей: {teachers_created}")
            if teachers_created:
                print("\n[!] Сохраните пароли — они показаны только один раз!")
    except Exception as e:
        print(f"Ошибка: {e}")
        db.rollback()
    finally:
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--csv", type=Path, default=DEFAULT_CSV)
    args = parser.parse_args()
    seed_school(args.csv)
