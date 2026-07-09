# План: материалы — книга → параграф → урок (без ИИ)

> План разработки. Статус: утверждён, реализация по фазам.
> Дата: 2026-06-11. Связан с `docs/RELEASE_PLAN.md` (шаги 3–4, 7 последовательности работ).

## Context (зачем)

Учителю нужен механизм: взять материалы из книги (конкретный параграф) и выстроить на их основе
урок — сразу с заданиями. Полноценный механизм работы с **чанками без ИИ**: срезы данных — текст,
изображения, задания.

Сейчас «учебник» захардкожен: `web/src/data/textbookTasks.ts` — массив `TEXTBOOK_TOPICS`
(Бененсон/Паутова, 4 класс, стр. 30–70), который `TextbookTab.tsx` показывает чекбокс-пикером и
собирает из него урок на клиенте через `POST /lessons`. Это рабочий прототип нужного UX, но: данные
зашиты в бандл фронта, добавить свою книгу нельзя, картинок нет, задания не связаны с банком.

**Решение — два контура:**

1. **Наполнение БД — однократный офлайн-импорт книг.** Каждая книга парсится **один раз**
   (dev-инструментами в `scripts/`, вне продукта) в промежуточный канонический JSON, проходит
   ревью и загружается сидом в БД: текст по параграфам, картинки, задания. Учителям ничего
   парсить не нужно — к моменту релиза данные уже в БД.
2. **Ручной редактор материалов** (страница «Материалы») — продуктовая фича: правка
   импортированного, добавление своих параграфов/картинок/заданий, привязка задач банка.
   Парсеров в продуктовом UI нет.

Из выбранных чанков **детерминированно** собирается черновик урока с позиционированными блоками.
В рантайме продукта — никакого ИИ и никаких парсеров: парсинг — разовый инструмент разработки,
его результат — проверенные данные в БД.

### Что уже есть (переиспользуем, не дублируем)

| Готовое | Где | Использование |
|---------|-----|---------------|
| UX пикера: чекбоксы слева + предпросмотр справа + «Создать урок» | `web/src/pages/teacher/task-editor/TextbookTab.tsx` (toggleTopic: 43–57, превью: 317–422) | образец AssembleLessonModal |
| Клиентская сборка урока | TextbookTab уже собирает `LessonCreateRequest` и зовёт `lessonApi.create` | прецедент для lessonAssembly.ts |
| Загрузка картинок | `POST /uploads/image` → `UploadedImage` (LargeBinary), `GET /uploads/image/{id}` | image-чанки |
| Поиск/выбор задач банка | `web/src/components/BankSidebar.tsx` | TaskPickerDrawer |
| Freeform-задачи | `POST /bank/tasks/freeform` (`server/main.py:2795`) | сид заданий учебника |
| Константы/каскад канваса | `sceneLayout.ts`: `CANVAS_W=1280`, `NODE_GAP_Y=160`, `NODE_START_X=40`, `NODE_START_Y=40` | позиции блоков при сборке |
| Форма task-узла | `handleAddTask` (TeacherBoard.tsx:458), `TaskNodeData` (stores/board.ts:10) | buildSceneBlob |
| Прием blueprint с блобами | `POST /lessons` (`LessonCreateRequest`, main.py:249) — сцены с `layout: {board}` | выход сборки |
| Навигация кабинета | `NAV` в `web/src/components/TeacherLayout.tsx:12–20` | пункт «📖 Материалы» |
| Стиль сидов и миграций | `server/seed_templates.py`, `migrations/versions/025_*` | seed_materials.py, миграция 027 |

---

## Схема данных (миграция 027) — таблицы, не JSON-блоб

Почему таблицы: поиск по тексту чанков (`ilike`), FK-целостность task_ref/image (задачу банка
нельзя «потерять» молча), переиспользование чанка в нескольких уроках, дешёвый reorder одной
строки. JSON-блоб на секцию означал бы перезапись всего параграфа при каждой правке и никакого
поиска.

```python
# server/models.py
class Material(Base):                       # книга / пособие
    __tablename__ = "materials"
    id = Column(Integer, primary_key=True)
    title = Column(String, nullable=False)
    grade = Column(String, nullable=True)           # "4", "8-9"
    description = Column(Text, nullable=True)
    source_info = Column(String, nullable=True)     # автор/год/часть
    subject_id = Column(Integer, ForeignKey("subjects.id"), nullable=True)
    teacher_id = Column(Integer, ForeignKey("teachers.id"), nullable=False)  # владелец
    is_shared = Column(Boolean, nullable=False, default=True)  # видно всем учителям школы (read-only)
    created_at / updated_at

class MaterialSection(Base):                # параграф (или глава при parent_id)
    __tablename__ = "material_sections"
    __table_args__ = (Index("ix_material_sections_material", "material_id", "order_index"),)
    id, material_id (FK, nn), parent_id (FK material_sections, nullable),
    number = Column(String, nullable=True)          # "§ 12"
    title = Column(String, nullable=False)
    order_index = Column(Integer, nullable=False, default=0)
    created_at

class MaterialChunk(Base):
    __tablename__ = "material_chunks"
    __table_args__ = (Index("ix_material_chunks_section", "section_id", "order_index"),)
    id, section_id (FK, nn),
    order_index = Column(Integer, nullable=False, default=0)
    chunk_type = Column(String, nullable=False)     # text | definition | example | image | task_ref
    text_content = Column(Text, nullable=True)
    image_id = Column(Integer, ForeignKey("uploaded_images.id"), nullable=True)
    task_id = Column(Integer, ForeignKey("tasks.id"), nullable=True)
    caption = Column(String, nullable=True)
    meta_json = Column(Text, nullable=True)         # запас: теги, сложность
```

**Шеринг:** владелец + `is_shared=True` по умолчанию — школа из 10 учителей готовит общую базу.
Вариант «teacher_id NULL = общий» отвергнут: некому редактировать, ломает паттерн изоляции.
Правка — владелец или `is_admin`; чтение и сборка уроков — все учителя.

---

## API — новый модуль `server/materials.py`

`APIRouter` (паттерн `server/live_board.py` из LIVE_BOARD_PLAN), все эндпоинты `require_teacher`.

**Материалы:**
- `GET /materials` — свои + shared; фильтры `?q=&grade=`.
- `POST /materials` — `{title, grade?, description?, source_info?, is_shared?}`.
- `GET /materials/{id}` — материал + дерево секций (с количеством чанков на секцию).
- `PUT /materials/{id}` / `DELETE /materials/{id}` — владелец/админ, иначе 403.

**Секции:**
- `POST /materials/{id}/sections` — `{parent_id?, number?, title}`.
- `PUT /materials/sections/{id}` / `DELETE /materials/sections/{id}`.
- `POST /materials/{id}/sections/reorder` — `{ordered_ids: number[]}`.

**Чанки:**
- `GET /materials/sections/{id}/chunks` — по order_index; task_ref-чанки сериализуются с вложенной
  сводкой задачи `{id, title, oge_task_number, difficulty, answer_format}` (join Task — клиенту не
  нужен отдельный фетч для сборки урока). Если задача удалена из банка → `task: null`.
- `POST /materials/sections/{id}/chunks` — `{chunk_type, text_content?, image_id?, task_id?, caption?, after_chunk_id?}`.
- `POST /materials/sections/{id}/chunks/bulk` — `{chunks: [{chunk_type, text_content}]}` — пакет
  после разрезания вставленного текста.
- `PUT /materials/chunks/{id}` / `DELETE /materials/chunks/{id}`.
- `POST /materials/sections/{id}/chunks/reorder` — `{ordered_ids: number[]}`.

**Разрезание текста — клиентское** (`split(/\n\s*\n/)` с предпросмотром), сервер принимает bulk.
Merge/split двух чанков — клиентская оркестровка `PUT`+`DELETE` / `PUT`+`POST(after_chunk_id)`.

---

## Сборка урока — детерминированный клиентский билдер

**`web/src/lib/lessonAssembly.ts`** — чистые функции, покрыть vitest. Клиентский, а не серверный,
чтобы переиспользовать константы/каскад `sceneLayout.ts` без дублирования в Python; прецедент —
TextbookTab уже собирает урок на клиенте.

- **`groupChunksIntoScenes(chunks, opts)`**: вес text/definition/example/image = 1, task_ref = 2;
  новая сцена когда суммарный вес > 4 ИЛИ после task_ref-чанка идёт text («задачи закрывают
  сцену»). Заголовок сцены = `«§N Title»` (+ «· ч.2» при разбиении). `opts` — переопределение
  порога (UI-опция «заданий на сцену»).
- **`buildSceneBlob(chunks)`**: курсор Y от `NODE_START_Y`, шаг `NODE_GAP_Y`;
  - `text` → текст-узел `{position: {x: 40, y}, data: {kind: "text", text, variant: первыйЧанкСцены ? "heading" : "paragraph", size: {w: 560}}}`;
  - `definition` → то же + `style: "info"`;
  - `example` → префикс «Пример.» + `style: "plain"`;
  - `image` → image-узел `{x: 40, data: {kind: "image", url: "/uploads/image/{image_id}", caption, size: {w: 480}}}`;
  - `task_ref` → task-узел `{x: 660, y: как у предыдущего text-узла}` с
    `data: {kind: "task", task: {…сводка из API}, target: "everyone", order_in_scene}` — зеркало
    `handleAddTask` (TeacherBoard.tsx:458); при запуске урока materialize перечитает Task из БД по
    id (lesson_mode.py:539–551), так что сводки достаточно.
  - **Node-id = `chunk-{chunkId}`** — стабильно и отлаживаемо; никаких `Date.now()`/random →
    одинаковый выбор чанков даёт побайтно одинаковый blob (детерминизм проверяется тестом).
- Выход — `LessonCreateRequest`:
  `{title, grade_band: material.grade, topic: section.title, scenes: [{title, scene_type: "board", order_index, layout: {board: blob}, widgets: []}]}`
  → один `POST /lessons` → `navigate('/teacher/board?lesson=' + id)`.

---

## Frontend

Маршрут `/teacher/materials` (App.tsx, под RequireRole) + пункт навигации
`{ to: "/teacher/materials", icon: "📖", label: "Материалы" }` в `TeacherLayout.tsx:12–20`.

- **`web/src/pages/teacher/Materials.tsx`** — трёхколоночный лейаут: список книг → дерево секций →
  редактор секции.
- **`web/src/components/materials/MaterialList.tsx`** — карточки книг, «+ Книга», поиск.
- **`web/src/components/materials/SectionTree.tsx`** — добавить/переименовать/reorder секции,
  вложенность глава→параграф (parent_id).
- **`web/src/components/materials/SectionEditor.tsx`** — список ChunkCard с drag-reorder; кнопки
  «Вставить текст», «+ Картинка» (uploadApi.image → image-чанк), «+ Задача» (TaskPickerDrawer);
  на каждом чанке: селектор типа (Текст/Определение/Пример), «Разрезать здесь», «Объединить со
  следующим», удалить.
- **`web/src/components/materials/PasteSplitModal.tsx`** — textarea → предпросмотр разрезанных
  абзацев с чекбоксами/типами → bulk POST. Предупреждение на чанке >1500 символов
  («Рекомендуем разрезать»).
- **`web/src/components/materials/TaskPickerDrawer.tsx`** — обёртка BankSidebar
  (`onAddTask: (task) => POST chunk {chunk_type: "task_ref", task_id}`).
- **`web/src/components/materials/AssembleLessonModal.tsx`** — UX зеркалит TextbookTab: слева
  чекбокс-дерево секций/чанков, справа последовательность-предпросмотр, опции (название урока,
  «заданий на сцену»), CTA «Собрать урок». Вызывается из Materials; фаза 5 — кнопка
  «Из материалов» в TeacherBoard рядом с банком.
- `web/src/api/index.ts`: `materialsApi` (CRUD по списку эндпоинтов выше).

---

## Однократный импорт книг (офлайн-пайплайн)

Цель: книги парсятся **по одному разу** на этапе разработки, чтобы в БД сразу были данные
(старт — 1–2 книги: текстовые PDF и PDF-сканы; картинки извлекаются тоже). Пайплайн — инструменты
в `scripts/`, в рантайм и Docker-образ продукта **не входят**.

### Промежуточный формат — канонический JSON книги

`shared/data/books/<slug>.json` + папка картинок `shared/data/books/<slug>_images/`:

```json
{
  "title": "Информатика. 7 класс", "grade": "7", "source_info": "Босова, 2023, ч.1",
  "sections": [{
    "number": "§ 12", "title": "Кодирование информации",
    "chunks": [
      {"chunk_type": "text", "text": "..."},
      {"chunk_type": "definition", "text": "..."},
      {"chunk_type": "image", "image_file": "p034_fig1.png", "caption": "Рис. 1. Схема"},
      {"chunk_type": "task_ref", "task": {"stem_html": "...", "answer_type": "short", "answer": "..."}}
    ]
  }]
}
```

JSON — единая точка ревью: проверяется глазами/скриптом **до** загрузки в БД, и он же —
воспроизводимый источник (пересоздание БД = повторный сид). Сид валидирует структуру и падает с
внятной ошибкой на битом JSON.

### Путь A — текстовые PDF: `scripts/ingest_pdf.py`

- pdfplumber: текст постранично + извлечение иллюстраций (`page.images` → crop → PNG в `*_images/`).
- Эвристики структуры: заголовки «§ N», нумерация заданий «№ NN» → **черновой** JSON.
- Черновик доводится вручную/агентом: типы чанков, склейка переносов строк, подписи картинок.
- Зависимости пайплайна — `scripts/requirements-ingest.txt` (pdfplumber), НЕ в продуктовый
  `requirements.txt` (прод-образ парсеры не тащит).

### Путь B — PDF-сканы: транскрипция агентом

OCR-стек (tesseract + rus + формулы) на 1–2 книги не окупается и даёт грязный результат на
двухколоночных учебниках. Вместо этого страницы скана транскрибируются агентом (Claude Code
читает изображения страниц и пишет канонический JSON напрямую); иллюстрации — кропы страниц в
`*_images/`. Это dev-инструмент этапа импорта — продуктовый инвариант «без ИИ в рантайме» не
нарушается. Результат проходит то же JSON-ревью, что и путь A.

### Загрузка в БД — обобщённый `server/seed_materials.py`

- Читает **все** `shared/data/books/*.json` (идемпотентно, стиль seed_templates.py): Material →
  секции → чанки; картинки из `*_images/` грузятся в `uploaded_images` → image-чанки; блоки
  заданий → freeform-задачи в банке + task_ref-чанки. Для заданий **вынести хелпер
  `create_freeform_task(db, payload) -> Task`** из эндпоинта `/bank/tasks/freeform`
  (main.py:2795) в `server/task_bank.py` — вызывается и эндпоинтом, и сидом.
- Идемпотентность: ключ (material.title, section.number, порядковый номер чанка); картинки — по
  content-hash, повторный запуск не заливает дубли.

### Бененсон и замена TextbookTab

1. `web/src/data/textbookTasks.ts` транскрибируется в `shared/data/books/benenson_4_part2.json` —
   первая книга пайплайна (структура уже готова, парсер не нужен).
2. После проверки сида: удалить `TextbookTab.tsx` и `textbookTasks.ts`; в TaskConstructor вкладку
   «Учебник» заменить карточкой-редиректом «Материалы переехали → /teacher/materials» на один
   релизный цикл, затем убрать вкладку.

---

## Фазы

| Фаза | Содержимое | Размер | Зависимости |
|------|-----------|--------|-------------|
| Ф1 | миграция 027 + `server/materials.py` CRUD + pytest | M | — |
| Ф2 | страница Materials, секции, paste/split, картинки, типы чанков | L | Ф1 |
| Ф3 | task_ref + AssembleLessonModal + lessonAssembly.ts + vitest | M | Ф2 |
| Ф4 | обобщённый seed_materials.py + транскрипция Бененсона + замена TextbookTab | M | Ф3 |
| Ф5 | read-only вид чужих shared-материалов, тумблер is_shared, вызов сборки из TeacherBoard | S | Ф3 |
| Ф6 | офлайн-импорт 1–2 книг: `ingest_pdf.py` (текстовые PDF) / транскрипция сканов → ревью JSON → сид | M–L | Ф4; объём зависит от книг |

## Риски / краевые случаи

- **Удалённая из банка задача**: FK без каскада — чанк остаётся с висячим task_id; сериализатор
  отдаёт `task: null`, UI показывает бейдж «Задача удалена» (тест обязателен).
- **Огромный параграф одним чанком** — предупреждение в PasteSplitModal (>1500 символов).
- **Качество парсинга PDF** (двухколоночные страницы, формулы, переносы) — гарантируется не
  парсером, а обязательным ревью канонического JSON до сида; кривой автосплит правится в JSON
  или после сида в редакторе материалов.
- **Авторские права** — книги импортируются для внутришкольного использования; PDF-исходники в
  репозиторий не коммитятся (только канонический JSON), `shared/data/books/*.pdf` в .gitignore.
- **Параллельные правки** shared-материала: правка только владельцу/админу снимает проблему;
  владелец в двух вкладках — last-write-wins, допустимо.
- **Детерминизм сборки**: одинаковый выбор → побайтно одинаковый blob; единственный источник
  идентичности — `chunk-{chunkId}`.
- **Картинки в БД** (LargeBinary): объёмы школы приемлемы (оценка в RELEASE_PLAN Фаза C);
  вынос в файлы — вне объёма релиза.

## Критичные файлы

- `server/materials.py` — **новый** (APIRouter)
- `server/models.py` — Material / MaterialSection / MaterialChunk
- `server/migrations/versions/027_materials.py` — **новая**
- `server/seed_materials.py` — **новый** (обобщённый: все книги из shared/data/books/)
- `server/task_bank.py` — хелпер `create_freeform_task` (вынос из main.py:2795)
- `scripts/ingest_pdf.py`, `scripts/requirements-ingest.txt` — **новые** (офлайн-пайплайн, не в проде)
- `shared/data/books/benenson_4_part2.json` + `shared/data/books/<slug>.json` на книгу — **новые**
- `web/src/pages/teacher/Materials.tsx` + `web/src/components/materials/*` — **новые**
- `web/src/lib/lessonAssembly.ts` — **новый** (чистые функции сборки)
- `web/src/components/TeacherLayout.tsx` — пункт навигации
- `web/src/api/index.ts` — `materialsApi`
- Удаляются (Ф4): `web/src/pages/teacher/task-editor/TextbookTab.tsx`, `web/src/data/textbookTasks.ts`

## Проверка

1. pytest `tests/test_materials.py`: CRUD, bulk, reorder; изоляция (чужой не-shared невидим; shared
   виден, но PUT чужого → 403); сериализация task_ref со сводкой; удалённая задача → `task: null`.
2. vitest `lessonAssembly.test.ts`: золотые кейсы группировки (6 текстов → 2 сцены; текст + задача
   + текст → задача закрывает сцену), позиции каскада, детерминизм (два вызова → deep-equal).
3. Ручной сквозной: создать книгу → вставить текст параграфа → разрезать → картинка → 2 задачи из
   банка → собрать урок → TeacherBoard показывает сцены с правильной раскладкой → запуск → ученик
   решает задачи.
4. Сид: `python -m server.seed_materials` дважды → без дублей (включая картинки, проверка по
   content-hash); урок, собранный из Бененсона, эквивалентен прежнему уроку из TextbookTab.
5. Импорт книги: `scripts/ingest_pdf.py book.pdf` → черновой JSON; после ревью сид загружает её,
   секции/чанки/картинки видны на странице «Материалы», задания — в банке; сборка урока из
   импортированного параграфа проходит сквозной сценарий п.3.
