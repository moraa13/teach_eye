# План: подготовка к выпуску (школьный сервер, сентябрь 2026)

> Мастер-план релиза. Статус: утверждён.
> Дата: 2026-06-11. Связанные планы: `docs/LIVE_BOARD_PLAN.md`, `docs/LESSON_TEMPLATES_PLAN.md`,
> `docs/MATERIALS_PLAN.md` (фичи), `docs/LAYOUT_PLAN.md` / `docs/EDITOR_TOOLS_PLAN.md` (выполнены).

## Context (зачем)

Выпуск = стабильное однокоробочное развёртывание (Docker + PostgreSQL + nginx) на школьном
сервере в LAN для ~10 учителей и их классов к 1 сентября 2026. Инфраструктурная база из Session 23
есть (Dockerfile, docker-compose, миграции, pytest), но аудит при подготовке этого плана нашёл
**релиз-блокирующие дефекты** — Docker-прод сейчас неработоспособен, а часть эндпоинтов уроков не
защищена. Этот план: дефекты → чистка → верификация Postgres → бэкапы → тесты → онбординг школы.

**Никакого ИИ** — продуктовый инвариант (весь AI-слой удалён в Session 23).

### Что уже есть (переиспользуем, не дублируем)

| Готовое | Где | Использование |
|---------|-----|---------------|
| Docker-стек | `Dockerfile`, `docker-compose.yml`, `web/nginx.conf`, `.env.example` | чинить, не пересоздавать |
| Миграции 001–025 (+026–028 из фичевых планов) | `server/migrations/versions/` | прогон на Postgres |
| pytest-инфраструктура | `tests/conftest.py` (client, teacher/student fixtures, lesson, lesson_run) | новые тест-файлы |
| Импорт ростеров CSV | `POST /teacher/students/import` | онбординг |
| `DATABASE_URL` из env | `server/models.py` | Postgres-прогон |
| Auth-зависимости | `require_teacher` / `require_student` (`server/auth.py`) | закрытие дыр |

---

## Фаза A — Найденные дефекты (нулевой шаг, ДО всех фич)

Проверено чтением кода 2026-06-11:

1. **nginx `/api` — Docker-прод полностью нерабочий.** `web/nginx.conf:20`:
   `proxy_pass http://backend:8000/api/;` сохраняет префикс `/api`, а у FastAPI-роутов префикса нет
   (в dev его срезает Vite: `vite.config.ts:12`, `rewrite: path.replace(/^\/api/, "")`). Все
   API-запросы в проде → 404. **Фикс:** `proxy_pass http://backend:8000/;` (слеш в конце заменяет
   совпавший префикс).
2. **Дыры авторизации** (`server/main.py`):
   - `POST /lesson-runs` (строка 1481) — любой аноним может запустить чужой урок. Добавить
     `Depends(require_teacher)` + проверку, что lesson принадлежит учителю.
   - `GET /lesson-runs` (строка 1571) — отдаёт **все** запуски всех учителей без токена. Добавить
     `require_teacher` + фильтр по `lesson.teacher_id`.
   - `POST /lesson-runs/{run_id}/scenes/{i}/widgets` (строка ~1525) — инъекция виджетов без auth.
   - Sweep по остальным мутирующим `/lesson-runs/*` эндпоинтам (advance/end/comment/quiz/spotlight) —
     проверить каждый на `Depends`.
   - **Зафиксированное решение:** `GET /lesson-runs/{id}` (1591), `GET /lesson-runs/by-code/{code}`
     и `GET /lesson-runs/{id}/board` (LIVE_BOARD_PLAN) остаются **открытыми** — гостевые ученики
     поллят без токена; run-id и access_code выступают capability-токеном. Риск принят для LAN.
3. **docker-compose.yml:** убрать мёртвые `GEMINI_API_KEY`/`ANTHROPIC_API_KEY` (AI удалён); убрать
   публикацию `5432:5432` (БД не должна слушать LAN — оставить порт только внутри compose-сети);
   убрать bind-mount `./teacher_eye.db` и неиспользуемый volume `uploads` (картинки в БД);
   добавить env `TEACHEYE_ALLOWED_ORIGINS`.
4. **Захардкоженные URL:** `localhost:5173/student` в `TeacherLive.tsx` (~765, ~971) и
   `TeacherBoard.tsx` (~153) → `window.location.origin + "/student"` (иначе QR/ссылки для учеников
   в проде ведут на localhost).
5. **CORS/хосты:** прод — same-origin через nginx, CORS не нужен; для гибкости читать
   доп. origins из `TEACHEYE_ALLOWED_ORIGINS` (main.py:150). Обновить `.env.example`:
   `DB_PASSWORD`, `DATABASE_URL`, `TEACHEYE_ALLOWED_ORIGINS`; убрать AI-ключи.

## Фаза B — Чистка репозитория

- **Удалить** (проверено — существуют в корне): `debug-*.log` (3 шт.), `violations.txt`,
  `teacher_eye.db*` бэкапы `.bak-s19` (+ дополнить `.gitignore`), `socratic_replies.xlsx`,
  `teacher_report.xlsx`, `setup.dat`, корневые `build/`, `dist/`, чужие проекты `vikunja/`,
  `vikunja-deploy/`, `AI-Engineering-Coach/`.
- **Корневые ад-хок скрипты** `test_api_direct.py`, `test_create_lesson.py`, `test_lessons_api.py`,
  `test_lessons_debug.py`, `test_login.py`, `test_templates_api.py`: полезные кейсы перенести в
  `tests/`, файлы удалить (проверить `pytest.ini` testpaths — корень не должен подхватываться).
- **Генераторы/верификаторы** `generate_bank*.py`, `verify_bank.py`, `verify_v2.py`,
  `fix_bank.py`, `check_violations.py`, `final_verify.py` → `scripts/legacy/` либо удалить.
- **Сиды/утилиты** `seed_admin.py`, `reset_admin_password.py`, `seed_schedule.py` → `scripts/` с
  единым README.
- **Lesson Mode legacy:** mount `frontend/lesson_mode` из `server/main.py` снят, папка
  `frontend/lesson_mode` удалена вместе с desktop/PyInstaller-наследием.
- **main.py (4170 строк) до релиза НЕ рефакторить большим взрывом.** Новые модули идут роутерами
  (`server/live_board.py`, `server/materials.py`) — паттерн зафиксирован, распил старого кода —
  после релиза.

## Фаза C — Верификация PostgreSQL / Docker

- Чистый прогон: `docker compose up` на свежем volume → alembic 001–030 на Postgres. Особые точки:
  `String` без длины (Postgres ок), `LargeBinary`→bytea (ок), busy_timeout-прагмы только в
  sqlite-ветке models.py (ок); проверить `server_default` vs `default` в старых миграциях.
- **Schema sanity-check при старте сервера** (Session 25 — урок на dev): на стартапе сравнить
  `inspector.get_columns(...)` с ORM-моделями ключевых таблиц (`lessons`, `material_chunks`,
  `uploaded_images`) и упасть громко, если колонка из модели отсутствует в БД. Это ловит
  «`alembic stamp` вперёд без апгрейда» — проявляется как 500 в первом же POST без полезного
  сообщения. Альтернатива в проде — `alembic upgrade head` в entrypoint Docker-контейнера
  до запуска uvicorn.
- Smoke на Postgres: регистрация → урок → запуск → join по коду → ответ → grade
  (`scripts/smoke_postgres.sh` или pytest с `DATABASE_URL`).
- **Pin версий** в `requirements.txt` (сейчас без версий) — срез `pip freeze` проверенного окружения.
- Картинки в БД: 10 учителей × ~200 картинок × 300КБ ≈ 600МБ/год — приемлемо; добавить
  `Cache-Control: public, max-age=31536000` в `GET /uploads/image/{id}` (id иммутабелен). Вынос в
  файлы — вне объёма.
- Healthcheck'и в compose (`/health` уже есть у backend).

## Фаза D — Бэкапы

- `scripts/backup.sh`: `docker exec teacheye-db pg_dump -U teacheye teacheye | gzip > /backups/teacheye-$(date +%F).sql.gz`;
  ротация 14 дневных + 8 недельных; запуск host-cron / systemd timer — инструкция в README_SCHOOL.md.
- `scripts/restore.sh` + **отрепетированная** процедура восстановления (прогнать вживую до релиза).

## Фаза E — Тесты

- **pytest** на новые фичи: `tests/test_live_board.py` (LIVE_BOARD_PLAN), `tests/test_materials.py`
  (MATERIALS_PLAN), `tests/test_lesson_templates.py` (LESSON_TEMPLATES_PLAN), кейс гигиены
  снапшота (комментарии/блобы не у учеников).
- **Playwright** `web/e2e/` (playwright.config.ts, запуск против docker-compose стека, минимум
  data-testid-хуков):
  1. `lesson-flow.spec.ts` — учитель: логин → библиотека → запуск → код; ученик: join по коду →
     решение short_answer → звезда.
  2. `board-sync.spec.ts` — две страницы: учитель рисует → у ученика штрих отрисован.
  3. `materials-assembly.spec.ts` — книга → чанки → сборка → редактор открылся со сценами.
- **Load-smoke** `scripts/load_smoke.py` (asyncio + httpx): 30 клиентов × (1 с board-poll + 2.5 с
  run-poll) + учительские штрихи, 60 секунд; assert p95 < 200 мс, 0 ошибок. Математика: пик
  ≈ 44 rps на класс, 3 параллельных класса ≈ 130 rps — многократный запас для uvicorn+Postgres.
- Индексы: EXPLAIN на горячих запросах (`lesson_run_board_events` покрыт миграцией 026;
  `lessons.teacher_id`, `lesson_runs.access_code` уже есть); новые — только по измерению.

## Фаза F — Онбординг школы

- `server/seed_school.py`: админ + 10 учителей из `scripts/teachers.csv` (пароли печатаются в
  консоль один раз). Единый **`scripts/bootstrap_school.sh`**: миграции → `seed.py` (таксономия) →
  `seed_templates.py` (ОГЭ-шаблоны) → `seed_lesson_templates.py` (галерея уроков) →
  `seed_materials.py` (все книги из `shared/data/books/`) → `seed_school.py`.
- Ростеры: импорт CSV уже есть — приложить шаблон CSV + инструкцию.
- **`docs/README_SCHOOL.md`** — печатная инструкция по-русски: адрес сервера, вход учителя,
  выдача PIN ученикам, запуск урока по коду, доска, материалы, «если ничего не работает»
  (рестарт compose, где логи), бэкапы.
- Опционально: чистка `lesson_run_board_events` старше 90 дней (скрипт в cron рядом с бэкапом).

---

## Последовательность работ (один разработчик + opencode)

| Шаг | Что | Размер | Зависимости / параллельность |
|---|---|---|---|
| 0 | **Фаза A** — дефекты (nginx, auth, compose, URL) | S | первым делом, один заход |
| 1 | LIVE_BOARD Ф1 — доска MVP (миграция 026) | M | независим |
| 2 | LIVE_BOARD Ф2 — сегменты/ластик/заметки/страницы | M | после 1 |
| 3 | MATERIALS Ф1 — схема + CRUD (миграция 027) | M | независим от доски |
| 4 | MATERIALS Ф2–Ф3 — UI материалов + сборка урока | L | после 3; самый большой кусок |
| 5 | LESSON_TEMPLATES Ф1–Ф2 — галерея (миграция 028) | S+M | независим; параллельный слот во время шага 4 |
| 6 | LESSON_TEMPLATES Ф3 — доводка serialize/StudentSession | M | не пересекать по времени с бэкендом шага 4 (оба трогают lesson_mode.py) |
| 7 | MATERIALS Ф4–Ф6 — обобщённый сид + офлайн-импорт 1–2 книг (PDF/сканы) + замена TextbookTab | M/L | после 4 и 6 |
| 8 | LESSON_TEMPLATES Ф4 — пресеты раскладки | S | в любой момент после 5 |
| 9 | Фазы B–E — чистка, Postgres, бэкапы, pytest/e2e/load | M/L | e2e доски после 2, материалов после 4 |
| 10 | Фаза F — онбординг, сиды, README школы | S | финал, август 2026 |

Headline-фичи (доска, материалы) — первыми. Календарно при ~12 неделях до сентября: доска ≈ 2 нед,
материалы ≈ 4 нед, шаблоны ≈ 2 нед, релизный хвост ≈ 2–3 нед + буфер.

## Явно ВНЕ объёма релиза

HTTPS/домен (LAN, http по IP), горизонтальное масштабирование, WebSocket, вынос картинок из БД в
файлы, мобильные приложения / PWA-офлайн, новые типы виджетов, любые AI-функции (запрещены
продуктом), мониторинг сложнее `docker compose logs` + healthchecks.

## Критичные файлы

- `web/nginx.conf` — фикс proxy_pass (Фаза A.1)
- `server/main.py` — auth на /lesson-runs (1481, 1525, 1571); Cache-Control на /uploads/image
- `docker-compose.yml`, `.env.example` — Фаза A.3/A.5
- `web/src/pages/TeacherLive.tsx`, `web/src/pages/TeacherBoard.tsx` — захардкоженные URL
- `scripts/` — **новые**: backup.sh, restore.sh, load_smoke.py, bootstrap_school.sh, smoke_postgres.sh
- `server/seed_school.py` — **новый**
- `web/e2e/` — **новая** папка Playwright
- `docs/README_SCHOOL.md` — **новый**
- `requirements.txt` — pin версий

## Проверка

1. Свежая машина: `git clone → cp .env.example .env → docker compose up -d → scripts/bootstrap_school.sh`
   → учитель логинится **с другого устройства по LAN-IP**, полный поток урока работает (это
   одновременно проверяет фиксы nginx и URL).
2. Анонимный `POST /lesson-runs` и `GET /lesson-runs` → 401; учитель А не видит запуски учителя Б.
3. Все pytest зелёные на SQLite и на Postgres; 3 e2e зелёные против compose-стека.
4. `scripts/load_smoke.py` — p95 < 200 мс, 0 ошибок.
5. backup → drop volume → restore → данные на месте.
