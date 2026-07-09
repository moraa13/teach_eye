# Scripts

Служебные скрипты TeachEye.

| Скрипт | Назначение |
|--------|-----------|
| `backup.sh` | Бэкап PostgreSQL (gzip, ротация 14 дней) |
| `restore.sh` | Восстановление БД из бэкапа |
| `bootstrap_school.sh` | Первоначальная настройка: миграции + сиды + создание учителей |
| `smoke_postgres.sh` | Smoke-тест полного стека на Postgres |
| `load_smoke.py` | Нагрузочный smoke-тест (30 учеников, polling, p95 < 200мс) |
| `teachers.csv` | Список учителей для `seed_school.py` |
| `seed_admin.py` | Создание администратора (legacy, используется `seed_school.py`) |
| `reset_admin_password.py` | Сброс пароля администратора |
| `seed_schedule.py` | Сид расписания |
| `legacy/` | Устаревшие генераторы/верификаторы (не используются в проде) |
