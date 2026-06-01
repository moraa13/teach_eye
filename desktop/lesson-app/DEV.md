# Запуск TeachEye Board (Tauri + Vite)

## Важно: один dev-сервер

`npm run tauri:dev` **сам** запускает Vite (`beforeDevCommand`: `npm run dev`).  
Не держи во втором терминале отдельный `npm run dev` — будет **«Port 5173 is already in use»**.

Скрипт `tauri:dev` сначала освобождает `5173` через `kill-port`. Если порт всё ещё занят, заверши процесс вручную:

```bash
# WSL / Linux
fuser -k 5173/tcp 2>/dev/null || true
# или
npx kill-port 5173
```

## Linux / WSL (нативное окно)

1. [Prerequisites Tauri v2 для Linux](https://v2.tauri.app/start/prerequisites/) — `webkit2gtk`, `libayatana-appindicator`, Rust, Node.
2. Из каталога приложения:

```bash
cd /mnt/c/Users/Аслан/TeachEye/desktop/lesson-app   # путь подставь свой
npm install
npm run tauri:dev
```

Откроется окно Tauri; фронт с `http://127.0.0.1:5173` поднимается автоматически.

## Только браузер (без оболочки)

```bash
npm run dev
```

Открыть: `http://127.0.0.1:5173/`

## Windows: «виснет» доска

- Убедись, что не запущены **два** экземпляра Vite на `5173`.
- Отладочный ingest (`127.0.0.1:7711`) и IPC `append_debug_log` **выключены в продакшен-сборке**, пока не задано `VITE_TEACHEYE_DEBUG=1` (или `true`). В dev они **включены по умолчанию**; для профилирования без лишнего JSON/IPCh: `VITE_TEACHEYE_DEBUG=0`.
- Обнови **WebView2** (Edge Runtime), пересобери: `npm run tauri:build` и проверь снова.

## Технический чеклист: WSL, IPC, SQLite

### Фаза A: среда (WSL)

- **Node и Cargo** ставь **внутри WSL** (`nvm`, `rustup`), не смешивай с Windows-бинарниками в `PATH` иначе даже репозиторий в `~/` получит конфликт версий и путей.
- **Git**: коммить из WSL предпочтительнее (права `chmod`, единообразные окончания строк **LF** vs CRLF).

**Критический путь:** держи рабочую копию в **`~/projects/...` внутри WSL/ext4**, а не на `/mnt/c/...` — иначе I/O и file watchers будут узким местом.

### Фаза B: фризы и IPC

- **Сериализация:** каждый `invoke` гоняет payload через JSON (`stringify` в браузере, разбор на стороне Rust). Тяжёлый `tldraw_snapshot` (мегабайты) — отдельная статья расходов. На будущее: **ArrayBuffer**, **сжатие** (например `pako` / `lz-string`) или реже дергать persist.
- **Дебаг:** гейт `VITE_TEACHEYE_DEBUG` (см. выше) уменьшает «смерть от тысячи порезов» в релизе.

### Фаза C: SQLite

- Бэкенд подключает **`journal_mode=WAL`**, **`synchronous=NORMAL`**, **`busy_timeout=5000`** при открытии БД — меньше мгновенных `database is locked` при конкурентном доступе.
- **`LargeBinary` (PNG и т.д.)** живёт внутри одного файла БД; тысячи картинок раздувают файл и усложняют бэкапы — планируй вынесение блобов или переход на внешнее хранилище / Postgres.

### Приоритет диагностики на Windows

1. Перенос проекта в `~/` под WSL (I/O).
2. WAL + `busy_timeout` на сервере (уже в коде).
3. **Chrome/Edge DevTools → Performance**: что именно блокирует main thread (скрипты, layout, IPC).

### Roadmap БД

Переход на **Postgres + JSONB** откроет сложные запросы по снимкам доски без выгрузки всего JSON в Python; дальше по необходимости Redis, WebSockets, Yjs/diffs.

## Быстрые проверки кода (oxlint / oxfmt)

```bash
npm run check        # lint + format check (узкий охват)
npm run lint:types  # oxlint + type-check (медленнее, ~секунды)
npm run build       # по-прежнему tsc + vite (релизная типизация)
```
