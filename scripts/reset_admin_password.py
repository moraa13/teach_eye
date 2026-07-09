"""Reset admin password to default."""
from server.models import SessionLocal, Teacher
from server.auth import hash_secret


def reset_admin_password():
    """Reset admin password to admin123."""
    db = SessionLocal()
    try:
        admin = db.query(Teacher).filter(Teacher.name == "Админ").first()
        if not admin:
            print("Администратор не найден")
            return

        password_hash, password_salt = hash_secret("admin123")
        admin.password_hash = password_hash
        admin.password_salt = password_salt

        db.commit()

        print("[OK] Пароль сброшен:")
        print("  Имя: Админ")
        print("  Пароль: admin123")

    except Exception as e:
        print(f"Ошибка: {e}")
        db.rollback()
    finally:
        db.close()


if __name__ == "__main__":
    reset_admin_password()
