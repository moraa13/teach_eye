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
8. [Конфигурация и API-ключи](#8-конфигурация-и-api-ключи)
9. [Структура проекта (кратко)](#9-структура-проекта)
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

# Переключиться на рабочую ветку
git checkout feat/oge-task-bank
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

Это установит: FastAPI, Uvicorn, SQLAlchemy, Alembic, openpyxl, google-generativeai, Pillow и остальное.

> **Примечание:** `customtkinter`, `pystray`, `windnd` нужны только для desktop-трея (Windows).  
> На macOS/Linux `windnd` упадёт с ошибкой при установке — это нормально, сервер работает без него.  
> Можно временно закомментировать эти три строки в `requirements.txt` если мешают.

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
INFO  [alembic.runtime.migration] Running upgrade 020 -> 021, scoring
INFO  [alembic.runtime.migration] Running upgrade 021 -> 022, ...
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

  ➜  Local:   http://localhost:5173/
  ➜  Network: use --host to expose
```

### Открыть в браузере

```
http://localhost:5173
```

> **Как работает связка:** Vite проксирует все запросы `/api/*` → `http://127.0.0.1:8000`,  
> поэтому фронтенд и бэкенд работают как одно приложение через один порт (5173).  
> Конфиг прокси: `web/vite.config.ts`.

---

## 7. Первый вход в систему

### Зарегистрироваться как учитель

Открыть `http://localhost:5173/teacher/register` и создать аккаунт.

Или через API напрямую:
```bash
curl -X POST http://localhost:5173/api/auth/teacher/register \
  -H "Content-Type: application/json" \
  -d '{"name": "Иван Иванов", "email": "teacher@school.ru", "password": "mypassword"}'
```

### Войти как учитель

```
http://localhost:5173/teacher/login
```

### Добавить учеников

1. Учитель → **Журнал** (`/teacher/roster`)
2. Добавить учеников вручную или через импорт CSV
3. Назначить PIN — ученик входит через `/student/login`

---

## 8. Конфигурация и API-ключи

Всё находится в `shared/config.py`.

### Пароль администратора

По умолчанию: **`teacher123`**

Чтобы поменять — сгенерировать хэш и вставить в `config.py`:
```bash
python -c "import hashlib; print(hashlib.sha256(b'новый_пароль').hexdigest())"
```

Вставить результат в строку:
```python
ADMIN_PASSWORD_HASH = "вставить_хэш_сюда"
```

### Gemini API (AI-фидбек для заданий)

Получить ключ на [aistudio.google.com](https://aistudio.google.com/app/apikey), вставить в `config.py`:
```python
GEMINI_API_KEY = "AIza..."
```

Или через переменную окружения (рекомендуется):
```bash
# Windows PowerShell
$env:GEMINI_API_KEY = "AIza..."

# macOS / Linux
export GEMINI_API_KEY="AIza..."
```

### Anthropic API (опционально)

```bash
export ANTHROPIC_API_KEY="sk-ant-..."
```

> Без AI-ключей приложение работает полностью — просто без автоматических подсказок и AI-разбора заданий.

---

## 9. Структура проекта

```
teach_eye/
├── server/                  # FastAPI бэкенд
│   ├── main.py              # Все эндпоинты (единый файл)
│   ├── models.py            # SQLAlchemy ORM модели
│   ├── auth.py              # Авторизация (Bearer-токены)
│   ├── task_bank.py         # Проверка ответов на задания
│   ├── lesson_mode.py       # Логика урока (сцены, виджеты, квиз)
│   ├── migrations/          # Alembic миграции (001–022)
│   └── ...
├── web/                     # React + Vite фронтенд
│   ├── src/
│   │   ├── pages/           # Страницы (TeacherBoard, Stats, Cabinet...)
│   │   ├── components/      # Переиспользуемые компоненты
│   │   ├── stores/          # Zustand стейт (session, roster, stats, star...)
│   │   ├── widgets/         # Игровые виджеты (EulerCount, BinaryGame...)
│   │   ├── api/             # HTTP-клиент и все API-вызовы
│   │   └── types/           # TypeScript типы
│   └── vite.config.ts       # Прокси /api → :8000
├── shared/                  # Общий код сервера
│   └── config.py            # Ключи, классы, константы ← редактировать здесь
├── alembic.ini              # Конфиг миграций
├── requirements.txt         # Python-зависимости
└── teacher_eye.db           # SQLite база (создаётся автоматически, в .gitignore)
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

### `windnd` не устанавливается на macOS/Linux
Закомментировать в `requirements.txt`:
```
# windnd
```
Это Windows-библиотека для drag-and-drop в системный трей. На сервере не нужна.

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
git checkout feat/oge-task-bank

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
# http://localhost:5173
```
