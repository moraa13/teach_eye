# План: галерея готовых шаблонов уроков + доводка редактора

> План разработки. Статус: утверждён, реализация по фазам.
> Дата: 2026-06-11. Продолжение `docs/EDITOR_TOOLS_PLAN.md` (Tier 1–3 реализованы в коде).
> Связан с `docs/RELEASE_PLAN.md` (шаги 5–6, 8 последовательности работ).

## Context (зачем)

Учитель сейчас всегда начинает с пустого холста: `NewLessonCard` в библиотеке создаёт пустой урок,
дальше всё руками. Готовых **шаблонов уроков** (заготовленных структур сцен) нет — есть только
параметрические шаблоны *заданий* (10 семейств ОГЭ в `server/seed_templates.py`). Флаг
`Lesson.is_template` (models.py:276) бесполезен как дискриминатор галереи: default=True у всех
уроков.

Вторая часть плана — **доводка**: инструменты редактора из EDITOR_TOOLS_PLAN (выделение, undo/redo,
снэп, ресайз, тулбар текста, стили, комментарии, play-превью) уже реализованы на фронте, но
**серверная сторона отстала**: `serialize_scene` не отдаёт `size`/`style`/`fontSize`,
standalone-картинки не доходят до ученика, ширины блоков захардкожены в StudentSession (400/320).
То, что учитель настроил в редакторе, ученик не видит.

**Никакого ИИ** — продуктовый инвариант.

### Что уже есть (переиспользуем, не дублируем)

| Готовое | Где | Использование |
|---------|-----|---------------|
| Создание урока из blueprint с канвас-блобами | `create_lesson_from_blueprint` (`server/lesson_mode.py:255`) — уже проносит `layout: {"board": {nodes, edges}}` | сид шаблонов |
| Сериализация списка уроков | `list_lessons` (`server/main.py:1153`) | формат ответа `GET /lesson-templates` |
| Карточки библиотеки | `web/src/components/library/LessonCard.tsx`, `NewLessonCard` (TeacherLibrary) | стиль карточек галереи |
| Типы узлов с size/style/fontSize | `TextBlockNodeData`, `ImageNodeData` (`web/src/stores/board.ts:36–56`) — поля уже есть на фронте | пронести в payload ученика |
| Каскад/константы канваса | `sceneLayout.ts`: `CANVAS_W`, `NODE_GAP_Y`, `NODE_START_X/Y`, `nextCascadeY` | пресеты раскладки |
| Идемпотентный стиль сидов | `server/seed_templates.py` | `seed_lesson_templates.py` |
| Quick-insert механика | `handleAddTemplate` / TextbookTemplate (`web/src/pages/TeacherBoard.tsx:411`) | вставка пресетов |
| Фикстуры тестов | `tests/conftest.py`: `lesson`, `teacher_headers`, `second_teacher_headers` | изоляция/клонирование |

---

## Часть A — Галерея шаблонов уроков

### Схема (миграция 028)

`lessons.is_gallery_template BOOLEAN NOT NULL DEFAULT FALSE` + index.
Почему новая колонка: `is_template` занят (default True у всех, менять семантику опасно);
`teacher_id` NOT NULL — «ничейные» шаблоны невозможны без ослабления схемы. Решение: шаблоны
принадлежат **системному учителю `__gallery__`** (создаётся сидом, случайный пароль, для входа не
используется), а флаг делает их видимыми всем через отдельный эндпоинт.

### Seed — `server/seed_lesson_templates.py`

По образцу seed_templates.py: идемпотентно (ключ — title), запуск `python -m server.seed_lesson_templates`.
Использует `create_lesson_from_blueprint` — blueprint несёт полноценные канвас-блобы с
позиционированными узлами-заглушками. 6 шаблонов, 3–5 сцен каждый; тексты-плейсхолдеры
(«✏️ Замените на свой текст…»), слоты задач — текстовый узел-подсказка «⟵ перетащите задачу из банка»:

1. **«Объяснение → отработка → мини-тест»** — классическая тройка.
2. **«Разбор задания ОГЭ №N»** — разогрев / теория / разбор / самостоятельная.
3. **«Повторение + игра»** — с подсказкой про квиз.
4. **«Новая тема по учебнику»** — титул / теория / вопросы / закрепление (стыкуется со сборкой из
   материалов, см. `docs/MATERIALS_PLAN.md`).
5. **«Самостоятельная работа»** — инструктаж / 2 сцены задач / рефлексия.
6. **«Практикум за компьютером»** — инструктаж / задание / код / итог.

Шаблоны **не ссылаются на конкретные task_id** (содержимое банка может отличаться между
инсталляциями) — слоты заполняет учитель после клонирования.

### API

- **`GET /lesson-templates`** — `require_teacher`; уроки с `is_gallery_template == True` в формате
  list_lessons + `scene_titles: string[]` (для цепочки структуры на карточке).
- **`POST /lesson-templates/{id}/clone`** — `require_teacher`; глубокая копия: новый Lesson
  (`teacher_id=me`, `title=t.title`, `status="draft"`, `is_gallery_template=False`), копия
  `LessonScene.layout_json`/`notes_text` и `LessonWidget` как есть (строковые node-id уникальны в
  пределах блоба — переименование не нужно). Ответ — `serialize_lesson`; клиент переходит в
  `/teacher/board?lesson={id}`.

### Frontend

- **`web/src/components/library/TemplateGalleryModal.tsx`** — модал по клику на NewLessonCard:
  слева кнопка «Пустой урок» (текущее поведение), справа грид карточек шаблонов (стиль LessonCard):
  название, число сцен, цепочка «Объяснение → Отработка → Тест», CTA «Создать из шаблона».
- `web/src/api/index.ts`: `lessonTemplateApi = { list(), clone(id) }`.

---

## Часть B — Доводка «редактор ↔ экран ученика»

Точечное закрытие разрывов, **не редизайн** (Tier 1–3 EDITOR_TOOLS_PLAN уже в коде):

1. **size/style до ученика (главный разрыв).** `serialize_scene`
   (`server/lesson_mode.py:374–469`) и `materialize_scenes_from_board`: добавить в text_blocks
   поля `"size"`, `"style"`, `"fontSize"` из node.data; в позиции задач — `size`.
   `StudentSession.tsx` (StudentCanvas): `width: block.size?.w ?? 400` вместо захардкоженного
   `width: 400` (строка 627) и `width: w.size?.w ?? 320` (строка 667). Рендер style-классов
   (plain/info/warning/success, sm/md/lg) — вынести в общий хелпер (используют канвас, превью,
   play-превью и StudentCanvas — четыре места, один модуль, напр. `web/src/components/lesson/blockStyles.ts`).
2. **Standalone-картинки до ученика.** Сейчас картинка доходит только если соединена ребром с
   текстом (`connected_image_urls`, lesson_mode.py:582–592). Добавить в payload сцены
   `image_blocks: [{id, url, caption, position, size}]` из узлов `kind == "image"` (в
   serialize_scene и materialize) + абсолютный рендер в StudentCanvas и PreviewArea.
3. **Гигиена снапшота run.** При создании run (`main.py:1488`) `base_snapshot = serialize_lesson(lesson)`
   несёт полные блобы — включая комментарии учителя в `scene.layout`; если у урока нет task-узлов,
   materialize не перекрывает сцены, и комментарии уезжают ученикам в JSON (не рендерятся, но
   утекают). Фикс: в снапшоте run всегда `scene["layout"] = {}`. Pytest-кейс обязателен.
4. **Дроп в точку курсора.** `handleDrop` (TeacherBoard.tsx:714–732) игнорирует координаты —
   пробросить из SceneCanvasEditor колбэк `onDropAtPoint(payload, x, y)` с пересчётом
   `(clientX - rect.left) / scale`; использовать в handleAddTask/handleUploadImage вместо каскада.
5. **Пресеты раскладки сцены.** `SCENE_PRESETS` в `sceneLayout.ts` + кнопка «Раскладка» в шапке
   канваса (механика — расширение `handleAddTemplate`, TeacherBoard.tsx:411):
   - «Текст слева + задача справа»: текст `{x:40, w:560}` + узел-подсказка задачи `{x:660}`;
   - «Две колонки»;
   - «Заголовок + список + задача»;
   - «Теория + пример» (text style:plain + text style:info).
   Слот задачи = вставка узла-подсказки + автооткрытие BankSidebar.

**Явно вне объёма:** мультивыделение рамкой, z-order UI, перенос блоков между сценами сверх
текущего Ctrl+C/V, mobile-fallback ученика (roadmap LAYOUT_PLAN).

---

## Фазы

| Фаза | Содержимое | Размер | Зависимости |
|------|-----------|--------|-------------|
| Ф1 | миграция 028 + эндпоинты list/clone + pytest | S | — |
| Ф2 | seed 6 шаблонов + TemplateGalleryModal | M | Ф1 |
| Ф3 | доводка B.1–B.4 (бэкенд + StudentSession + blockStyles.ts) | M | — (не пересекать по времени с бэкенд-работой MATERIALS_PLAN: оба трогают lesson_mode.py) |
| Ф4 | пресеты раскладки B.5 | S | — |

## Риски / краевые случаи

- Клонирование урока, у которого виджеты ссылаются на удалённые из банка task_id — materialize уже
  молча пропускает (lesson_mode.py:544–546), поведение приемлемо.
- Рассинхрон style-рендера в 4 местах — единственная защита: общий модуль blockStyles.ts, никаких
  локальных копий классов.
- Зачистка снапшота (B.3) не должна сломать legacy-уроки — тест на урок без task-узлов.
- Системный учитель `__gallery__` не должен появляться в списках/статистике школы — проверить
  admin-эндпоинты (фильтр по флагу или по имени).

## Критичные файлы

- `server/migrations/versions/028_lesson_gallery.py` — **новая**
- `server/seed_lesson_templates.py` — **новый**
- `server/main.py` — эндпоинты `/lesson-templates*`; фикс снапшота (1488)
- `server/lesson_mode.py` — `serialize_scene` / `materialize_scenes_from_board` (size/style/image_blocks)
- `web/src/components/library/TemplateGalleryModal.tsx` — **новый**
- `web/src/components/lesson/blockStyles.ts` — **новый** (общие style-классы)
- `web/src/pages/StudentSession.tsx` — ширины из size, image_blocks, style-классы
- `web/src/components/lesson/PreviewArea.tsx` — image_blocks
- `web/src/components/lesson/sceneLayout.ts` — `SCENE_PRESETS`
- `web/src/pages/TeacherBoard.tsx` — drop-в-точку, кнопка «Раскладка»
- `web/src/api/index.ts` — `lessonTemplateApi`

## Проверка

1. pytest `tests/test_lesson_templates.py`: clone копирует сцены/блобы и принадлежит клонировавшему;
   шаблоны не видны в обычном `GET /lessons` чужого учителя, но видны в `GET /lesson-templates`;
   `serialize_scene` отдаёт size/style/fontSize/image_blocks; снапшот run не содержит
   `kind == "comment"` нигде (урок с task-узлами и без них).
2. Ручной: «Создать из шаблона» → редактирование → запуск → у ученика ширины/стили/картинки как в
   редакторе (сверить редактор ↔ play-превью ↔ экран ученика).
3. Пресет «Текст слева + задача справа» вставляет блоки в названные позиции; дроп задачи из банка
   падает в точку курсора.
