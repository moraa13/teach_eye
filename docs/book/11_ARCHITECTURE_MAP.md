---
type: TeachEye Plan
title: Architecture Map
description: Карта текущей архитектуры TeachEye и направления чистки.
tags: [architecture, backend, frontend, refactor, no-ai]
timestamp: 2026-07-08
---

# Карта архитектуры

Текущий TeachEye уже достаточно живой: FastAPI backend, React/Vite frontend, SQLAlchemy/Alembic, материалы, live board, конструкторские части. Главная задача - не переписать все, а стабилизировать ядро под школьный релиз.

## Backend

Текущая база:

- FastAPI;
- SQLAlchemy;
- Alembic;
- SQLite для dev;
- PostgreSQL как целевой staging/prod;
- большой `server/main.py`;
- отдельные модули вроде materials и live board.

Направление:

- не добавлять новые большие куски в `server/main.py`;
- выносить маршруты по доменам;
- держать схемы, сервисы и проверки рядом с доменом;
- миграции делать до релиза, не после;
- AI-следы удалить или явно пометить к удалению.

## Frontend

Текущая база:

- React;
- Vite;
- TypeScript;
- Zustand;
- React Flow для редакторских сценариев.

Направление:

- выделить базовые UI-компоненты;
- привести кнопки, панели, progress, статусы к одной системе;
- не делать лендинг вместо рабочего интерфейса;
- mobile-first для ученика;
- плотный desktop/tablet для учителя;
- проверять text overflow и hit area.

## Доменная карта

- Users and roles.
- Classes and students.
- PIN auth.
- Lessons.
- Lesson runs.
- Tasks.
- Materials.
- OGE.
- Live board.
- Results and analytics.
- Deployment and operations.

## Технический долг

Главные долги:

- слишком большой backend entrypoint;
- AI/desktop наследие: runtime-часть удалена (`client/`, `frontend/lesson_mode`,
  PyInstaller-скрипты, `shared/socratic_bank.py`), остались только исторические записи
  в `PROLOGUE.md` и старом `TeachEye_plan.md`;
- production config;
- PostgreSQL rehearsal;
- единая дизайн-система;
- проверка публичного PIN-входа;
- импорт задач и source metadata.

## Ponytail-правило

Рефакторим только то, что мешает ближайшему релизу:

- безопасность;
- скорость разработки ключевых фич;
- тестируемость;
- публичный запуск;
- UX учителя/ученика.

Спекулятивные абстракции не добавляем.

## Exit criteria

- Новые фичи не увеличивают хаос в `main.py`.
- Есть понятный путь dev -> staging -> prod.
- Frontend использует общий язык компонентов.
- AI-наследие не торчит в продукте.
- Критические сценарии покрыты проверками.
