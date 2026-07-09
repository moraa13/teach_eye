# План: живая доска («Доска» на live-уроке)

> План разработки. Статус: утверждён, реализация по фазам.
> Дата: 2026-06-11. Связан с `docs/RELEASE_PLAN.md` (шаги 1–2 последовательности работ).

## Context (зачем)

Во время живого урока учителю нужна **отдельная чистая доска**: рисовать пером, ставить печатные
заметки, переключать страницы — как школьная маркерная доска, но в TeachEye. Ученики видят доску
на **своих устройствах** почти в реальном времени (задержка ≤1 с), когда учитель включил показ.
Доска не привязана к сценам урока и сохраняется после его окончания (просмотр для отсутствующих).

Сейчас рисование есть только у ученика: `web/src/components/Whiteboard.tsx` — локальная плавающая
рисовалка (canvas, перо 7 цветов / 5 толщин, ластик белой краской, undo). Она никуда не
отправляется и не видна никому, кроме самого ученика. У учителя рисования нет вообще.

**Никакого ИИ** — продуктовый инвариант.

### Что уже есть (переиспользуем, не дублируем)

| Готовое | Где | Использование |
|---------|-----|---------------|
| Рисование: типы Point/Stroke, цикл `drawStroke`, тулбар цветов/толщин | `web/src/components/Whiteboard.tsx` (drawStroke: 79–91, COLORS/WIDTHS: 12–13, тулбар: 147–229) | извлечь в общий модуль `strokeModel.ts` |
| Канал управления учителя → ученики | `teacher_state_json` на LessonRun; паттерн мутации — spotlight, `server/main.py:1955–1984` | флаги `board_active` / `board_page` / `board_pages` |
| Поллинг live-урока | `TeacherLive.tsx:12` и `StudentSession.tsx` (POLL_MS=2500) | вход/выход из режима доски у ученика — через штатный poll |
| Scale-рендер фиксированного канваса | `StudentSession.tsx:580–588` (`scale = containerW / CANVAS_W`) | тот же приём для BoardCanvas |
| Константа пространства | `CANVAS_W = 1280` (`web/src/components/lesson/sceneLayout.ts:5`) | координаты штрихов |
| Форма стикер-заметки | `NoteNodeData` (`web/src/stores/board.ts:19–24`: text, color) | payload `note_*`-событий |
| Фикстуры тестов | `tests/conftest.py`: `client`, `teacher_headers`, `lesson`, `lesson_run` | pytest новых эндпоинтов |
| Стиль миграций | `server/migrations/versions/025_lesson_schedule.py` | миграция 026 |

---

## Архитектурное решение: канал синхронизации

**Append-only лог событий в БД + инкрементальный poll раз в 1000 мс** (`GET …/board?since=<seq>`).
**Не WebSocket.** Обоснование:

- Вся инфраструктура уже poll-based; ученики и так держат цикл опроса — добавляется второй,
  более частый, только пока доска активна.
- Нагрузка: 30 учеников × 1 rps = 30 rps на индексированный
  `SELECT … WHERE lesson_run_id=? AND id>? LIMIT 500`, почти всегда пустой ответ. Даже 5
  параллельных классов (~150 rps) — ничто для uvicorn+Postgres на школьном сервере.
- WebSocket дал бы ~300–500 мс выигрыша ценой: состояние соединений в процессе (ломается при
  нескольких uvicorn-воркерах без брокера), reconnect-логика на устройствах учеников, отдельное
  тестирование. `uvicorn[standard]` уже в requirements и nginx-конфиг содержит Upgrade-заголовки —
  путь апгрейда открыт, но **не сейчас**.
- «Живые чернила» достигаются не каналом, а **chunked-отправкой**: длинный штрих уходит сегментами
  каждые ~500 мс; сегменты склеиваются по `gid` (см. контракт ниже), ученик видит линию по мере
  рисования, а не только по отпусканию мыши.

Координатное пространство: **CANVAS_W=1280 × BOARD_H=800 на страницу**, целые числа. Клиенты
масштабируют под свою ширину (`scale = containerW / CANVAS_W`).

---

## Схема данных (миграция 026)

Именно таблица, не колонка на LessonRun: инкрементальная выборка требует погранулярных строк;
UPDATE одного огромного TEXT-поля на каждый штрих — write-амплификация и гонки; INSERT-append
дёшев и бесплатно даёт сохранение доски после урока. In-memory вариант отвергнут: рестарт сервера
или несколько воркеров теряют доску.

```python
# server/models.py
class LessonRunBoardEvent(Base):
    __tablename__ = "lesson_run_board_events"
    __table_args__ = (Index("ix_board_events_run_seq", "lesson_run_id", "id"),)
    id = Column(Integer, primary_key=True)          # = глобальный seq внутри run (монотонный)
    lesson_run_id = Column(Integer, ForeignKey("lesson_runs.id"), nullable=False)
    page_index = Column(Integer, nullable=False, default=0)
    event_type = Column(String, nullable=False)     # stroke | erase | clear | note_add | note_update | note_delete
    payload_json = Column(Text, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow)
```

Миграция `server/migrations/versions/026_live_board.py` — по образцу 025 (inspector-guarded).

### Контракты payload

- `stroke`: `{"id": "st-ab12cd34", "gid": "st-ab12cd34", "color": "#1a1a1a", "width": 4, "points": [[x,y], ...]}`
  — `gid` = id первого сегмента штриха; chunked-отправка шлёт несколько stroke-событий с одним
  `gid`; сегменты стыкуются последней/первой точкой → визуально непрерывная линия.
- `erase`: `{"gid": "st-…"}` — ластик = **удаление штриха целиком** (по hit-test), НЕ белая краска
  (в отличие от текущего Whiteboard.tsx).
- `clear`: `{}` — редьюсер выбрасывает все штрихи и заметки страницы `page_index`.
- `note_add`: `{"id": "bn-…", "x": 200, "y": 120, "w": 280, "text": "…", "color": "yellow"}`;
  `note_update`: `{"id": "bn-…", "patch": {…}}`; `note_delete`: `{"id": "bn-…"}`.

Текущее состояние доски — в `teacher_state_json` (паттерн spotlight, main.py:1955):
`{"board_active": bool, "board_page": 0, "board_pages": 1}`.

События после урока **не удаляются** (история для просмотра). Опциональная чистка событий
run'ов старше 90 дней — в RELEASE_PLAN, не здесь.

---

## API — новый модуль `server/live_board.py`

`APIRouter`, подключение `app.include_router(...)` в main.py — **первый прецедент выноса
эндпоинтов из монолита**; новые фичи (и materials.py из MATERIALS_PLAN) идут этим же паттерном.

1. **`GET /lesson-runs/{run_id}/board?since=0`** — **без авторизации** (как `GET /lesson-runs/{id}`:
   гостевые ученики поллят без токена; решение зафиксировано в RELEASE_PLAN Фаза A). Ответ:
   ```json
   {
     "events": [{"seq": 41, "page": 0, "type": "stroke", "payload": {...}}, ...],
     "last_seq": 47, "active": true, "page": 0, "pages": 2
   }
   ```
   `active/page/pages` читаются из teacher_state — один запрос в тике самодостаточен.
   `LIMIT 500`; если `events.length == 500`, клиент сразу дотягивает следующую порцию циклом.
2. **`POST /lesson-runs/{run_id}/board/events`** — `Depends(require_teacher)`; 409 если
   `run.status != "active"`. Тело: `{"events": [{"event_type": "stroke", "page_index": 0, "payload": {...}}, ...]}`
   (батч: сегменты штриха + заметка одним запросом). Ответ `{"last_seq": N}`.
3. **`POST /lesson-runs/{run_id}/board/state`** — `Depends(require_teacher)`. Тело:
   `{"active"?: bool, "page"?: int, "add_page"?: bool}` → мутация teacher_state по паттерну
   spotlight, ответ `serialize_run(run)`.

Pydantic: `BoardEventIn {event_type, page_index, payload: dict}` — валидация enum типов событий и
максимума точек (≤2000 на штрих-сегмент).

---

## Frontend

### Общий модуль (извлечение из Whiteboard.tsx)

- **`web/src/components/board/strokeModel.ts`** — чистые функции, покрыть vitest:
  - типы `Point`, `Stroke {id, gid, color, width, points}`, `BoardNote`, `BoardEvent`, `BoardState {strokesByGid, notesById}` (по страницам);
  - `drawStroke(ctx, stroke)` — перенос из Whiteboard.tsx:79–91;
  - `hitTestStroke(stroke, p, threshold)` — расстояние точка-полилиния, порог `width/2 + 8`;
  - `applyEvents(state, events)` — редьюсер (идемпотентный по id/gid: повторное событие перезаписывает);
  - `simplifyPoints(points)` — отбрасывать точки ближе 2px (экономия трафика/БД).
- **`web/src/components/board/BoardCanvas.tsx`** — рендер: `<canvas>` со штрихами + абсолютные
  div-заметки поверх; масштаб `scale = containerW / CANVAS_W` (паттерн StudentCanvas,
  StudentSession.tsx:580–588). Props: `state, page, mode: "draw" | "view"`, опциональные
  pointer-обработчики. Pointer events (как SceneCanvasEditor) + `touch-action: none` — стилус/тач.

### Учитель — `web/src/components/board/LiveBoardTeacher.tsx`

- Тулбар (адаптация левой панели Whiteboard.tsx:147–229): перо / 7 цветов / 5 толщин, ластик
  (hit-test по штриху → POST `erase`), «Аа Заметка» (клик по холсту → inline-input → `note_add`),
  undo (= `erase` последнего своего gid), «Очистить» (confirm → `clear`), страницы «1 2 +»,
  тумблер **«Показать ученикам»** (POST `/board/state`).
- Отправка: буфер текущего штриха; flush сегмента каждые 500 мс и на pointerup; оптимистичный
  локальный рендер + слив с poll-состоянием по gid (идемпотентно, конфликтов нет).
- Интеграция в **TeacherLive.tsx**: state `view: "class" | "board"`, пилюли-переключатель под
  контрол-баром (бар сцен остаётся виден в обоих видах); вкладка «Доска» — LiveBoardTeacher на
  всю ширину; бейдж-точка на пилюле, когда `board_active`.

### Ученик — `web/src/components/board/LiveBoardStudent.tsx`

- Read-only BoardCanvas; собственный poll `GET /board?since=` раз в **1000 мс** со случайным
  стартовым офсетом 0–1000 мс (против синхронного залпа 30 клиентов) и паузой при
  `document.hidden`.
- Интеграция в **StudentSession.tsx**: при `run.teacher_state.board_active` (приходит со штатным
  poll 2.5 с — задержка входа в режим ≤2.5 с приемлема) поверх контента — полноэкранный оверлей
  с шапкой «Доска учителя». Попутная чистка: убрать **дублированную** кнопку «Доска» в шапке
  (StudentSession.tsx:225–234 — копия кнопки 205–214), а личный Whiteboard переименовать в
  «✏️ Черновик», чтобы не путать с доской учителя.

### API-клиент

`web/src/api/index.ts`:
```ts
export const boardApi = {
  get: (runId: number, since: number) => api.get(`/lesson-runs/${runId}/board?since=${since}`),
  postEvents: (runId: number, events: BoardEventIn[]) => api.post(`/lesson-runs/${runId}/board/events`, { events }),
  setState: (runId: number, patch: { active?: boolean; page?: number; add_page?: boolean }) =>
    api.post(`/lesson-runs/${runId}/board/state`, patch),
};
```

---

## Фазы

**Фаза 1 — MVP (ядро):** миграция 026 + `server/live_board.py` (3 эндпоинта) + `strokeModel.ts` /
`BoardCanvas.tsx` + вкладка у учителя (только перо + «Очистить», 1 страница, отправка штриха на
pointerup) + просмотр у ученика + тумблер видимости. Pytest + vitest.

**Фаза 2 — полный инструментарий:** chunked-сегменты («живые чернила»), ластик по штриху, undo,
печатные заметки, страницы.

**Фаза 3 — после MVP (можно после релиза):** просмотр доски завершённого урока (read-only
BoardCanvas в статистике/recap по `GET /board` ended-run), кнопка «Сохранить как картинку»
(`canvas.toBlob` → существующий `POST /uploads/image`).

---

## Риски / краевые случаи

- **Залп poll-запросов** — случайный стартовый офсет + пауза на скрытой вкладке.
- **Две вкладки учителя** — события идемпотентны по id/gid, редьюсер перезаписывает; конфликтов нет.
- **Рост лога** — тяжёлый урок ≈ 2–3 тыс. строк; «Очистить» не удаляет строки (история).
- **Ученик заходит в середине урока** — `since=0` отдаёт всю историю (≤ нескольких сотен КБ);
  LIMIT-пагинация уже заложена.
- **Touch/stylus** — pointer events + `touch-action: none`; на телефоне доска просто мельче (scale).

## Критичные файлы

- `server/live_board.py` — **новый** (APIRouter: 3 эндпоинта)
- `server/models.py` — модель `LessonRunBoardEvent`
- `server/migrations/versions/026_live_board.py` — **новая**
- `server/main.py` — `include_router`; паттерн teacher_state (строка 1955) — образец для board/state
- `web/src/components/board/strokeModel.ts`, `BoardCanvas.tsx`, `LiveBoardTeacher.tsx`, `LiveBoardStudent.tsx` — **новые**
- `web/src/components/Whiteboard.tsx` — донор кода; остаётся как «Черновик» ученика
- `web/src/pages/TeacherLive.tsx` — переключатель «Класс | Доска»
- `web/src/pages/StudentSession.tsx` — оверлей доски, чистка дублированной кнопки (225–234)
- `web/src/api/index.ts` — `boardApi`

## Проверка

1. pytest `tests/test_live_board.py`: POST events → seq монотонно растёт; GET `since`-инкрементальность
   (повторный запрос с last_seq → пустой ответ); 401 на POST без токена учителя; 409 на ended run;
   патч state виден в `serialize_run`.
2. vitest `strokeModel.test.ts`: `applyEvents` (stroke/erase/clear/notes, идемпотентность),
   `hitTestStroke`, склейка сегментов по gid, `simplifyPoints`.
3. Ручной: учитель рисует — ученик видит ≤1 с; ластик стирает штрих целиком у обоих; заметка
   появляется/редактируется/удаляется; перезагрузка страницы ученика — доска восстановилась;
   выключение тумблера возвращает ученика к сценам; вторая страница независима от первой.
4. Нагрузочный смоук (из RELEASE_PLAN, Фаза E): 30 виртуальных клиентов × 1 с poll — p95 < 200 мс.
