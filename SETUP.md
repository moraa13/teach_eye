# TeachEye — локальный запуск с нуля

Полное руководство для разработчика, который клонирует репо на новый компьютер.

---

## Содержание

1. [Что нужно установить](#1-что-нужно-установить)
2. [Клонирование репозитория](#2-клонирование-репозитория)
3. [Настройка бэкенда (Python / FastAPI)](#3-настройка-бэкенда)
4. [Настройка фронтенда (React / Vite)](#4-настройка-фронтенда)
5. [База данных — первый запуск](#5-база-данных--первый-запуск)
6. [Запуск в dev-режиме](#6-запуск-в-dev-режиме)
7. [Первый вход в систему](#7-первый-вход-в-систему)
8. [Мульти-учительская поддержка](#8-мульти-учительская-поддержка)
9. [Структура проекта (кратко)](#9-структура-проекта-кратко)
10. [Типичные ошибки и решения](#10-типичные-ошибки-и-решения)

---

## 1. Что нужно установить

| Инструмент | Минимальная версия | Зачем |
|---|---|---|
| **Python** | 3.11+ | Бэкенд (FastAPI) |
| **Node.js** | 18+ | Фронтенд (Vite + React) |
| **npm** | 9+ | Идёт в комплекте с Node |
| **Git** | любая | Клонирование |

> **Windows:** рекомендуется установить Python из [python.org](https://python.org) (не из Microsoft Store),
> при установке поставить галочку **"Add Python to PATH"**.

Проверить что всё установлено:

```bash
python --version    # Python 3.11.x или выше
node --version      # v18.x.x или выше
npm --version       # 9.x.x или выше
git --version
```

---

## 2. Клонирование репозитория

```bash
git clone https://github.com/moraa13/teach_eye.git
cd teach_eye
```

---

## 3. Настройка бэкенда

### 3.1 Создать виртуальное окружение

```bash
# В корне проекта (там где requirements.txt)
python -m venv .venv
```

Активировать:

```bash
# Windows (cmd / PowerShell)
.venv\Scripts\activate

# macOS / Linux
source .venv/bin/activate
```

После активации в начале строки терминала появится `(.venv)`.

### 3.2 Установить зависимости

```bash
pip install -r requirements.txt
```

Это установит: FastAPI, Uvicorn, SQLAlchemy, Alembic, openpyxl, Pillow и остальное.

---

## 4. Настройка фронтенда

```bash
cd web
npm install
cd ..
```

Всё. Node-зависимости ставятся автоматически из `web/package.json`.

---

## 5. База данных — первый запуск

Проект использует **SQLite** — никакого Postgres/MySQL устанавливать не нужно.
База создаётся автоматически файлом `teacher_eye.db` в корне проекта.

### Применить все миграции:

```bash
# Выполнять из корня проекта (там где alembic.ini)
alembic upgrade head
```

Должно вывести что-то вроде:
```
INFO  [alembic.runtime.migration] Running upgrade  -> 001, initial schema
INFO  [alembic.runtime.migration] Running upgrade 001 -> 002, ...
...
INFO  [alembic.runtime.migration] Running upgrade 021 -> 022, teacher name unique
```

Если видишь `Running upgrade ... -> head` без ошибок — всё ок.

> **Повторный запуск:** миграции идемпотентны — запускать `alembic upgrade head`
> можно сколько угодно раз, пропустит уже применённые.

---

## 6. Запуск в dev-режиме

Нужно **два терминала** одновременно.

### Терминал 1 — бэкенд (FastAPI)

```bash
# Из корня проекта, с активированным .venv
uvicorn server.main:app --reload --host 127.0.0.1 --port 8000
```

Успешный запуск:
```
INFO:     Uvicorn running on http://127.0.0.1:8000 (Press CTRL+C to quit)
INFO:     Started reloader process
INFO:     Application startup complete.
```

### Терминал 2 — фронтенд (Vite)

```bash
cd web
npm run dev
```

Успешный запуск:
```
  VITE v5.x.x  ready in 300 ms

  ➜  Local:   http://localhost:5300/
  ➜  Network: use --host to expose
```

### Открыть в браузере

```
http://localhost:5300
```

> **Как работает связка:** Vite проксирует все запросы `/api/*` → `http://127.0.0.1:8000`,
> поэтому фронтенд и бэкенд работают как одно приложение через один порт (5300).
> Конфиг прокси: `web/vite.config.ts`.

---

## 7. Первый вход в систему

### Зарегистрироваться как учитель

Открыть `http://localhost:5300/teacher/register` и создать аккаунт.

Или через API напрямую:
```bash
curl -X POST http://localhost:5300/api/auth/teacher/register \
  -H "Content-Type: application/json" \
  -d '{"name": "Иван Иванов", "email": "teacher@school.ru", "password": "mypassword"}'
```

### Войти как учитель

```
http://localhost:5300/teacher/login
```

### Добавить учеников

1. Учитель → **Журнал** (`/teacher/roster`)
2. Добавить учеников вручную или через импорт CSV
3. Назначить PIN — ученик входит через `/student/login`

---

## 8. Мульти-учительская поддержка

### Регистрация учителя

Каждый учитель регистрируется отдельно:
1. Открыть `http://localhost:5300/teacher/register`
2. Ввести имя и пароль
3. Получить токен — автоматически входит в систему

### Управление учениками

Каждый учитель управляет только своими учениками:
1. Перейти в **Ученики** (`/teacher/roster`)
2. Выбрать класс из выпадающего списка
3. Добавить учеников вручную или импортом списком
4. Выдать PIN — ученик входит через `/student/login`

### Как ученик входит в систему

1. Учитель запускает урок и показывает код (например, `ABC123`)
2. Ученик открывает `http://localhost:5300/student/login`
3. Вводит код урока
4. Решает задачи, видит прогресс

### Банк задач

Банк задач **общий** для всех учителей:
- Параметрические шаблоны ОГЭ (10 типов) — предзагружены
- Свои задания — может создавать любой учитель
- Все видят все задачи и могут добавлять их в свои уроки

### Изоляция данных

Каждый учитель видит только:
- Свои уроки
- Своих учеников
- Свою статистику

Администратор (`is_admin=True`) видит всех учителей и общую статистику.

---

## 9. Структура проекта

```
teach_eye/
├── server/                  # FastAPI бэкенд
│   ├── main.py              # Все эндпоинты
│   ├── models.py            # SQLAlchemy ORM модели
│   ├── auth.py              # Авторизация (Bearer-токены, PIN)
│   ├── task_bank.py         # Проверка ответов, виджеты
│   ├── template_engine.py   # Генерация вариантов задач
│   ├── lesson_mode.py       # Логика урока (сцены, виджеты, квиз)
│   ├── code_runner.py       # Выполнение Python-кода
│   ├── migrations/          # Alembic миграции (001–022)
│   └── seed_templates.py    # Загрузка шаблонов ОГЭ
├── web/                     # React + Vite фронтенд
│   ├── src/
│   │   ├── pages/           # Страницы (TeacherBoard, Stats, Cabinet...)
│   │   ├── components/      # Переиспользуемые компоненты
│   │   ├── stores/          # Zustand стейт (session, roster, stats...)
│   │   ├── widgets/         # Игровые виджеты (BinaryGame, RoadTable...)
│   │   ├── games/           # Мини-игры (Бинарики, Мосты, Логосвет...)
│   │   ├── api/             # HTTP-клиент и все API-вызовы
│   │   └── types/           # TypeScript типы
│   └── vite.config.ts       # Прокси /api → :8000
├── shared/                  # Общий код
│   ├── config.py            # Классы, константы
│   ├── task_verify.py       # Грейдинг ответов
│   └── voice_pack.py        # Фразы "Бережного Сократа"
├── tests/                   # Тесты (pytest)
├── docs/                    # Документация (концепция, методы)
├── alembic.ini              # Конфиг миграций
├── requirements.txt         # Python-зависимости
└── teacher_eye.db           # SQLite база (создаётся автоматически)
```

---

## 10. Типичные ошибки и решения

### `ModuleNotFoundError: No module named 'server'`
Запускать `uvicorn` нужно **из корня проекта**, не из папки `server/`:
```bash
# ✅ Правильно (из корня)
uvicorn server.main:app --reload

# ❌ Неправильно
cd server && uvicorn main:app --reload
```

### `alembic: command not found`
Активировать виртуальное окружение:
```bash
.venv\Scripts\activate   # Windows
source .venv/bin/activate # Linux/macOS
```

### Ошибка при `alembic upgrade head` — `Can't locate revision`
Миграции применяются по цепочке `001 → 002 → ... → 022`.
Если цепочка сломана — сбросить базу и начать заново:
```bash
rm teacher_eye.db
alembic upgrade head
```

### Фронтенд открывается, но API не отвечает (404 / Network Error)
Убедиться что бэкенд запущен на порту **8000**:
```bash
curl http://127.0.0.1:8000/health
# должен вернуть {"status": "ok"} или похожее
```

### Порт 8000 уже занят
```bash
uvicorn server.main:app --reload --port 8001
```
И обновить прокси в `web/vite.config.ts`:
```ts
target: "http://127.0.0.1:8001",
```

### База уже существует, но схема старая (после `git pull`)
Просто применить новые миграции:
```bash
alembic upgrade head
```
Данные сохранятся.

---

## Быстрый старт — шпаргалка

```bash
# 1. Клонировать
git clone https://github.com/moraa13/teach_eye.git && cd teach_eye

# 2. Python
python -m venv .venv && .venv\Scripts\activate   # Windows
pip install -r requirements.txt

# 3. Node
cd web && npm install && cd ..

# 4. База
alembic upgrade head

# 5. Запуск (два терминала)
uvicorn server.main:app --reload            # терминал 1
cd web && npm run dev                        # терминал 2

# 6. Открыть
# http://localhost:5300
```

---

## Развёртывание на сервере (заготовка)

Когда сервер будет закуплен, планируется:

```bash
# Docker Compose
docker-compose up -d

# Структура:
# - backend: FastAPI на порту 8000
# - frontend: Nginx + статика на порту 80
# - db: PostgreSQL 15
```

Подробности будут добавлены в Фазе 7 (деплой).
