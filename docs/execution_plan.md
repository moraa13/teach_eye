# TeachEye — Полный план доработки (4 сферы)

Версия: 2026-06-06. Ветка: `feat/oge-task-bank`.

Документ для передачи в Opus как «карта работ». Каждый шаг можно дробить
на коммиты независимо. Порядок сфер: **Сессия → Конструктор урока →
Синтаксис Сократа → Конструктор заданий**. Внутри сферы шаги нумерованы и
помечены статусом.

Условные обозначения:
- ✅ — сделано в текущей сессии
- 🟡 — в работе / частично
- ⬜ — не начато

---

## Сфера 1 — Сессия урока

**Цель:** end-to-end поток «учитель запустил → ученик зашёл по коду → решает
виджеты → прогресс/звёзды сохраняются на сервере → учитель видит детали».

### 1.1 ✅ Прошить отправку прогресса виджета на сервер
- `web/src/pages/StudentSession.tsx` — `handleCorrect()` теперь вызывает
  `runApi.commitWidgetState(runId, sessionId, widgetId, sceneId, {completed:true})`.
- Бэкенд (`server/main.py:1268`) сам начисляет `reward_tenths` при первом
  завершении и пишет `LessonStarEvent`. Локальная оптимистичная пометка +
  затем `fetchState()` подтягивает авторитетные звёзды.

### 1.2 ✅ Восстановление прогресса при перезагрузке/возврате
- `collectSolvedIds(progress)` — флаттенит `progress[sceneId][widgetId].completed`
  в `Set<number>`, мержится с локальным состоянием (без миганий).

### 1.3 ✅ Фикс HTTP-метода
- `web/src/api/index.ts` `commitWidgetState` слал `PUT`, бэкенд ждёт `POST` → 405.
  Переписан на `api.post<{progress, activity_points}>`.

### 1.4 ✅ Teacher inspect — модал участника
- Новый тип `ParticipantInspect` + метод `runApi.inspect()`.
- В `TeacherLive.tsx` карточки участников кликабельны → выезжает
  `InspectDrawer` со сценой, прогрессом виджетов и последними `CodeRun`.

### 1.5 ✅ Уже было / агенты переоценили дыры
- Эндпоинт `navigate` уже валидирует unlock (`main.py:1215`).
- Launch→Live уже есть через кнопку «Открыть управление».

### 1.6 ⬜ (deferred) Real-time push
- Сейчас опрос 2.5с — приемлемо для MVP. WebSocket/SSE позже.

**Файлы:** `web/src/pages/StudentSession.tsx`, `web/src/pages/TeacherLive.tsx`,
`web/src/api/index.ts`.

**Верификация:** ученик решает виджет → перезагружает страницу → виджет всё ещё
зелёный, звёзды на месте. Учитель кликает карточку → видит сцену/код.

---

## Сфера 2 — Конструктор урока

**Цель:** на холсте учитель собирает сцены + прикрепляет к ним задачи; при
запуске эти задачи становятся виджетами для ученика. Учитель также может
докинуть задачу в уже идущую сессию.

Архитектурный принцип: **board blob (`scenes[0].layout.board`) — источник
правды для редактора**. При запуске бэкенд проецирует board → `scenes[i].widgets`
через существующую `task_bank.task_to_widget()`. Не дублируем widget-логику на фронте.

### 2.1 ⬜ Многосценная модель на холсте
- В `web/src/stores/board.ts` расширить `SceneNodeData`: `sceneId` (стабильный
  UUID), `order_index`, `title`.
- `lessonToNodes()` уже раскладывает scene→tasks вертикально по индексу —
  оставить как layout-подсказку при первом импорте.
- Добавить кнопку «➕ Новая сцена» в toolbar `TeacherBoard.tsx`.
- Удаление сцены — через ReactFlow `Delete` (уже работает); при удалении сцены
  отвязать `TaskNodeData.sceneId` у задач, которые на неё указывали (становятся
  «парящими» в boarde, не материализуются как виджеты).

### 2.2 ⬜ Привязка задачи к сцене
- В `TaskNode.tsx` добавить селект «Прикрепить к сцене» (выпадашка с заголовками
  всех scene-нод текущего board); при выборе ставится `data.sceneId` и
  `data.target = "everyone"`.
- Визуально: задача с `target!="board"` получает зелёную рамку («идёт ученикам»),
  «board»-задачи — серую («только для учителя»).
- ReactFlow edge от scene-ноды к task-ноде создавать автоматически при
  привязке — для наглядности (не для семантики).

### 2.3 ⬜ Сервер: материализация board → widgets при запуске
- В `server/main.py` `create_lesson_run` (≈ строка 998):
  1. Загрузить `lesson` (уже есть).
  2. Прочитать board blob из `lesson.scenes[0].layout.board`.
  3. Сгруппировать task-ноды по `sceneId`, отфильтровать `target != "board"`.
  4. Для каждого scene-нода: подтянуть `Task` по `data.task.id`, прогнать через
     `task_bank.task_to_widget(task)`, собрать `widgets[]`.
  5. Положить в snapshot полноценные `scenes`: для каждой scene-ноды холста —
     отдельная запись с её `widgets[]`. `scenes[0].layout.board` тоже
     сохраняем (для inspect/отладки), но он больше не единственный источник.
- **Не трогаем `Lesson` в БД** — это всё на лету при создании `LessonRun`.
- Помощник: вынести в `server/lesson_mode.py` функцию
  `materialize_scenes_from_board(lesson, db) -> list[scene_payload]`, чтобы
  переиспользовать в live-инжекции (см. 2.5).

### 2.4 ⬜ Сервер: live-инжекция задачи в сцену активной сессии
- Новый эндпоинт `POST /lesson-runs/{id}/scenes/{scene_index}/widgets`:
  body `{task_id: int}` → подтягивает `Task` → `task_to_widget` → дописывает в
  `run.lesson_snapshot_json` в `scenes[scene_index].widgets[]` с новым уникальным
  `widget.id` (max+1) → коммит → возвращает обновлённый snapshot.
- Авторизация: `require_teacher`.
- Идемпотентность: если задача уже в сцене (`config.task_id` совпадает) —
  возвращаем 409 «уже добавлена».

### 2.5 ⬜ Фронт: live-инжекция из TeacherLive
- В `TeacherLive.tsx` рядом с «Задания в этой сцене» добавить кнопку
  «➕ Добавить задачу» → открывает облегчённый `BankSidebar` (фильтр по ОГЭ№),
  при клике на задачу — `POST /lesson-runs/.../scenes/.../widgets`.
- После успеха — `fetchRun()` обновит снапшот; у учеников новый виджет
  появится при следующем поллинге (2.5с).

### 2.6 ⬜ Подчистка
- `CommentNode.author` — заполнять из `useSessionStore().auth?.profile.name`
  при создании (`addAnnotation("comment")`).
- В `LaunchPanel` показывать счётчик «N задач уйдёт ученикам / M на доске» как
  превью материализации.

**Файлы:** `web/src/stores/board.ts`, `web/src/pages/TeacherBoard.tsx`,
`web/src/components/canvas/TaskNode.tsx`, `web/src/pages/TeacherLive.tsx`,
`web/src/api/index.ts`, `server/main.py`, `server/lesson_mode.py`,
`server/task_bank.py` (точно есть `task_to_widget`).

**Верификация:**
1. Учитель кладёт две сцены на холст, привязывает по 2 задачи к каждой,
   запускает урок.
2. Ученик заходит, видит виджеты сцены 1, решает, переходит на сцену 2 после
   «advance» учителя.
3. Учитель live-добавляет третью задачу в текущую сцену — ученик видит её
   в течение 2.5с.

---

## Сфера 3 — Синтаксис Сократа

**Цель:** перейти от документации к работающей лесенке подсказок 3 тиров
с эскалацией по попыткам + единая точка выбора голосовой реакции.

### 3.1 ⬜ Схема данных для подсказок
Два варианта; берём (a) как минимально-инвазивный:

**(a) Расширить payload задачи.** В `Task.payload_json` (или новой колонке
`Task.hints_json`) хранить:
```json
{
  "tier_1": ["вопрос-возврат к условию", "..."],
  "tier_2": ["назови метод/алгоритм", "..."],
  "tier_3": ["почти каркас решения", "..."]
}
```
- Миграция: `015_task_hints.py` — `ALTER TABLE tasks ADD COLUMN hints_json TEXT`.
- `models.py` — поле + аксессоры load/dump JSON.
- Источник данных: `server/enrich_bank.py` уже генерит pedagogy через Haiku;
  расширить его промпт чтобы выдавал лесенку в структурированном виде
  (`format_pedagogy` пишет в `ai_analysis`, новый код пишет в `hints_json`).

### 3.2 ⬜ Эндпоинт выдачи подсказки
- `GET /tasks/{task_id}/hint?tier=N` → возвращает один вариант из `tier_N`
  (seed по `student_id+task_id+tier` для стабильности).
- 404 если тира нет, 400 если N не 1/2/3.
- Авторизация: `require_student` (учителю — отдельный admin endpoint, если
  нужен превью).

### 3.3 ⬜ Эскалация по попыткам
- Считать неуспешные `TaskAttempt` по `(student_id, task_id)`.
- Правило (минимум): 0 — недоступно, 1 неуд — tier 1 открыт, 2 — tier 2, 3 — tier 3.
- Эндпоинт `GET /tasks/{task_id}/hint-status` → `{available_tier: 0|1|2|3}`.

### 3.4 ⬜ UI «Подсказка» в виджете
- `web/src/widgets/WidgetHost.tsx` — кнопка «💡 Подсказка» снизу;
  кликом запрашивает `available_tier`, показывает соответствующий текст
  в выезжающей плашке. Повторный клик — следующий тир (если открыт).
- Привязать к голосовому паку: при открытии тира — реакция `hint_opened`
  из `shared/voice_pack.py`.

### 3.5 ⬜ Серверный выбор voice-реакций
- Сейчас `voice_pack.pick()` нигде не вызывается сервером. Добавить в
  `commitWidgetState` (или соседний эндпоинт грейдинга) выбор реакции
  и вернуть её клиенту в ответе:
  `{progress, activity_points, voice_line: {key, text, variant_idx}}`.
- Фронт показывает `voice_line.text` тостом/баблом после `handleCorrect`.

### 3.6 ⬜ Расширить реестр UI-лейблов
- `shared/ui_labels.py` + `server/migrations/014_ui_labels.py` — добавить
  ключи: `task.hint_opened.N`, `task.hint_repeat.N`, `topic.intro.X`,
  `topic.outro.X`. Перегенерить через `generate_labels.py`.

### 3.7 ⬜ labels_manual.json
- Оставлено локально по решению пользователя. Не коммитим.

**Файлы:** `server/models.py`, `server/migrations/versions/015_task_hints.py`,
`server/main.py`, `server/ai_engine.py`, `server/enrich_bank.py`,
`shared/voice_pack.py`, `shared/ui_labels.py`, `web/src/widgets/WidgetHost.tsx`,
`web/src/api/index.ts`.

**Верификация:**
1. `python -m server.enrich_bank --oge 3 --limit 5` записывает `hints_json` в 5 задач.
2. Ученик ошибся 2 раза → tier 2 открыт → нажал «Подсказка» → видит метод.
3. После правильного ответа всплывает реакция из `voice_pack` соответствующая
   `correct_after_struggle`.

---

## Сфера 4 — Конструктор заданий

**Цель:** добить недоделанные builders и слотовую валидацию; добавить поиск.

### 4.1 ⬜ Решить судьбу `pairs_builder` / `order_builder`
- В типах `web/src/api/index.ts:151` они объявлены, компонентов нет.
- Действия:
  - **Если реально нужны** (для ОГЭ№? — проверить `seed_templates.py`) —
    реализовать по образцу `LogicBuilder` (parallel pairs / drag-to-reorder).
  - **Если нет** — убрать из union и из `BUILDER_TYPES` в
    `web/src/components/builders/index.tsx`.

### 4.2 ⬜ Серверная валидация `slot_values`
- В `server/template_engine.py` перед рендером (`generate_variant`, `preview`)
  прогонять валидаторы по типу слота:
  - `enum` → значение из `options`.
  - `int` → в `range`.
  - Спец-валидаторы по семейству задачи (напр. в задаче 1 длины слов уникальны).
- Возвращать 422 с понятным сообщением, фронт ловит в `TaskEditor.tsx`.

### 4.3 ⬜ CRUD шаблонов (опционально, по запросу)
- `POST /templates`, `PUT /templates/{id}`, `DELETE /templates/{id}`.
- На фронте — кнопка «💾 Сохранить как шаблон» в `TemplateEditor.tsx`.
- Решение «нужно ли вообще» — отложено.

### 4.4 ⬜ Поиск по названию в BankSidebar
- В `web/src/components/BankSidebar.tsx` добавить input «поиск», фильтрация
  по `task.title.toLowerCase().includes(query)`.

**Файлы:** `server/template_engine.py`, `server/main.py`,
`web/src/components/builders/*`, `web/src/api/index.ts`,
`web/src/components/BankSidebar.tsx`.

**Верификация:** `python -m server.seed_templates` запускается чисто, превью
шаблона с заведомо плохим слот-значением возвращает 422 с подсказкой.

---

## Кросс-резка: чек-лист перед мерджем в `main`

- [ ] `npx tsc --noEmit` в `web/` чистый.
- [ ] `pytest server/tests` зелёный (если есть; иначе хотя бы smoke).
- [ ] `python -m server.seed_tasks` и `python -m server.seed_templates` без ошибок.
- [ ] End-to-end проход на чистой БД (создай новый `teacher_eye.db`):
  1. Учитель создаёт урок → собирает 2 сцены × 2 задачи → запускает.
  2. Ученик заходит по коду, решает, перезагружает, прогресс сохраняется.
  3. Учитель live-добавляет задачу, ошибся 2 раза, открыл tier 2 подсказки.
  4. После правильного ответа всплывает voice-реакция.
- [ ] `.gitignore` не пропустил мусор (db-shm/wal, .agents/, vikunja).

## Что НЕ делаем в этой итерации
- WebSocket/SSE.
- Кастомные шаблоны учителем (если не понадобятся явно).
- Per-student unlock сцены.
- Lesson templates / cloning.
- Аналитика использования задач.
