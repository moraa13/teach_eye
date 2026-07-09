"""Seed script to create initial admin teacher."""
from server.models import SessionLocal, Teacher
from server.auth import hash_secret


def seed_admin_teacher():
    """Create initial admin teacher if no teachers exist."""
    db = SessionLocal()
    try:
        # Check if any teachers exist
        teacher_count = db.query(Teacher).count()
        if teacher_count > 0:
            print(f"Учителей уже существует: {teacher_count}")
            return

        # Create admin teacher
        password_hash, password_salt = hash_secret("admin123")

        admin = Teacher(
            name="Админ",
            email="admin@teacheye.local",
            password_hash=password_hash,
            password_salt=password_salt,
            is_admin=True
        )

        db.add(admin)
        db.commit()

        print("[OK] Создан администратор:")
        print("  Имя: Админ")
        print("  Пароль: admin123")
        print("  Email: admin@teacheye.local")
        print("\n[!] Рекомендуется сменить пароль после первого входа!")

    except Exception as e:
        print(f"Ошибка: {e}")
        db.rollback()
    finally:
        db.close()


if __name__ == "__main__":
    seed_admin_teacher()
