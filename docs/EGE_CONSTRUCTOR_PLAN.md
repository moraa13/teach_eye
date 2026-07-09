# План: конструктор заданий КЕГЭ (и других треков)

> Живой документ. Сессия: июнь 2026. Связано с `docs/oge_task_families.md`,
> `docs/INGEST_PIPELINE_PLAN.md`, `server/template_engine.py`,
> `web/src/components/task-editor/OgeTab.tsx`.

## Зачем

ОГЭ-конструктор уже умеет: учитель выбирает номер задания, крутит слоты,
получает текст + ответ + варианты. Хотим масштабировать это на ЕГЭ (27 номеров)
и потенциально другие треки (7 кл, 8 кл, 10 кл, …). Парсим эталонные задания
с `kompege.ru` (по 20 на номер), извлекаем «инвариант + параметры + ветки»,
кладём в банк через ingestion-пайплайн, а конструктор плодит варианты.

Главная фича ЕГЭ-конструктора — **режим Generate**: для всех заданий с файлом
(№9, 10, 17, 24, 25, 26, 27) учитель тыкает «Generate» и движок сам генерирует
датасет в заданном диапазоне со скрытыми constraints («гарантировать ответ»,
«гарантировать ровно k подходящих строк»).

## Принципы (наследуем из ОГЭ)

1. **Никогда не показываем ученику ответ — только подсказки.**
2. **Ответ всегда вычисляется кодом из параметров** — самопроверяемо.
3. Каждый шаблон даёт `intro` / `practice` тиры.
4. Метод объяснения учителя → solver-подсказки в `payload`.

К этому добавляется:

5. **«Что найти» и «как записать» — отдельные enum-слоты.** Это и есть «выбор
   условия для ответа», которого ждёт учитель.
6. **Композитные условия** (например, «слова, не начинающиеся на А или Л + хотя
   бы 2 буквы П + нечётный номер») собираются в `condition_builder` — общем
   React-компоненте с разным реестром атомов на семейство.
7. **Один трек ≠ один tab.** Треков много (ОГЭ, ЕГЭ, классы) — UI track-driven,
   а не хардкод.

## Архитектура — 4 слоя

```
[Layer 1] scripts/scrape_kompege.py      → JSON-дампы по номерам (dev-only)
[Layer 2] scripts/analyse_task_corpus.py → черновики шаблонов (dev-only)
[Layer 3] server/ingestion/kompege_adapter.py → CanonicalTaskDraft → пайплайн
[Layer 4] template_engine.py + builders  → конструктор крутит ручки и плодит варианты
```

`scripts/*` в прод-образ не идут.

## Модель данных

### Новая таблица `exam_tracks`

```python
class ExamTrack(Base):
    __tablename__ = "exam_tracks"
    id          = Column(Integer, primary_key=True)
    slug        = Column(String, unique=True, nullable=False)
    title       = Column(String, nullable=False)       # "ОГЭ информатика"
    short_title = Column(String, nullable=False)       # "ОГЭ"
    task_count  = Column(Integer, nullable=True)       # 15 / 27; NULL = свободная нумерация
    sort_order  = Column(Integer, default=0)
    icon        = Column(String, nullable=True)        # "📋"
    color       = Column(String, nullable=True)        # "#3b82f6"
    is_exam     = Column(Boolean, default=False)       # фикс. нумерация vs свободная
```

Seed (миграция):

| slug | short_title | task_count | is_exam | sort_order |
|------|-------------|------------|---------|------------|
| `oge` | ОГЭ | 15 | True | 10 |
| `ege` | ЕГЭ | 27 | True | 20 |
| `grade-7`  | 7 кл  | NULL | False | 70 |
| `grade-8`  | 8 кл  | NULL | False | 80 |
| `grade-9`  | 9 кл  | NULL | False | 90 |
| `grade-10` | 10 кл | NULL | False | 100 |
| `grade-11` | 11 кл | NULL | False | 110 |

### Изменения существующих таблиц

- `Task.oge_task_number → Task.exam_task_number`, добавить `Task.track_id`.
- `TaskTemplate.oge_task_number → exam_task_number`, добавить `TaskTemplate.track_id`.
- `TaskTopic.oge_task_number → exam_task_number`, добавить `TaskTopic.track_id`.
- `TaskAttempt.oge_task_number → exam_task_number` (денормализованное поле — поддерживаем).

Бэкфилл: всё с заполненным `oge_task_number` → `track_id = ExamTrack(slug='oge').id`.

API: для совместимости внешних клиентов оставляем алиас `oge_task_number` в
сериализаторах в одном релизе, потом убираем.

## 27 семейств КЕГЭ — карта реюза

| № | task_family | Builder | Резолвер реюзает |
|---|---|---|---|
| 1 | `ege-graph-shortest` | `graph_builder` ext | `_dijkstra` ОГЭ-4 |
| 2 | `ege-truth-table` | `logic_builder` + `→`, `table_builder` | `_eval_terms` |
| 3 | `ege-db-multi` | `condition_builder` + xlsx | новое |
| 4 | `ege-fano-unknown-code` | `code_table_builder` ОГЭ-2 | `_is_fano` |
| 5 | `ege-cond-executor` | `executor_builder v2` | новое (extends `_apply_op`) |
| 6 | `ege-turtle` | `turtle_builder` (новый) | `turtle_sim` (новый) |
| 7 | `ege-encoding-volume` | стандартные слоты + visible_if | формулы |
| 8 | `ege-word-list` | `condition_builder` + `source_word` | перебор |
| 9 | `ege-xlsx-rows` | `condition_builder` + xlsx + GeneratePanel | in-memory |
| 10 | `ege-text-search` | пресеты текстов + `condition_builder` | regex |
| 11 | `ege-bit-encoding` | стандартные слоты | формулы |
| 12 | `ege-editor-executor` | `executor_builder v2` (text-режим) | `editor_sim` |
| 13 | `ege-network-mask` | стандартные слоты | побитово |
| 14 | `ege-bases-poly` | `table_builder` | bigint Python |
| 15 | `ege-logic-segments` | `logic_builder` + `→`, `table_builder` | дискретный перебор |
| 16 | `ege-recursion` | `executor_builder v3` (recurse) | интерпретатор |
| 17 | `ege-file-tuples` | `condition_builder` + `GeneratePanel` | in-memory |
| 18 | `ege-grid-dp` | `grid_builder` (новый) | DP |
| 19–21 | `ege-game-theory` | `table_builder` + question_kind | minimax retrograde |
| 22 | `ege-multivar-trace` | `executor_builder v2` (vars + while/for) | интерпретатор |
| 23 | `ege-count-programs` | `executor_builder v2` + `condition_builder` | BFS состояний |
| 24 | `ege-string-search` | `GeneratePanel` | one-pass |
| 25 | `ege-divisors-search` | `condition_builder` | перебор |
| 26 | `ege-file-sort` | `GeneratePanel` | sort/select |
| 27 | `ege-two-file-param` | `GeneratePanel` + `condition_builder` | bruteforce параметр |

## Net-new shared-куски (делать один раз — переиспользуют многие)

1. **`executor_builder v2`** — закрывает №5, 12, 16, 22, 23. Расширения:
   - условные команды (`if cond then op else op`),
   - циклы `while cond [...]`, `for i in range [...]`,
   - текстовый режим (`replace(v, w)`, `нашлось(v)`),
   - рекурсивные вызовы (`F(n-k)`),
   - несколько переменных.

2. **`condition_builder`** — общий React-компонент с параметром
   `atomRegistry: AtomKind[]`. Используется в №3, 8, 9, 10, 17, 23, 25, 27.
   Структура атома:
   ```ts
   type ConditionAtom = {
     kind: string;          // ключ в реестре
     params: Record<string, unknown>;
     negate?: boolean;
   };
   ```
   В реестре под каждый `kind` — UI-форма параметров + сериализация в backend.

3. **`GeneratePanel` + бэк-генератор** — закрывает №9, 10, 17, 24, 25, 26, 27.
   ```
   dataset_spec: {
     range_min, range_max, count, distribution, seed, forbidden_values,
     constraints: [
       {kind: "answer_in", min, max},
       {kind: "min_count_matching", k},
       {kind: "unique_answer"},
     ],
     format: "txt" | "xlsx" | "csv",
   }
   ```
   Backend: `server/dataset_gen.py` — цикл retry до 50 попыток, кладёт файл в
   `MaterialFile`, возвращает URL.

4. **`turtle_sim`** + `turtle_builder` (№6) — отдельная история.

5. **`editor_sim`** (№12) — strict substring replace c watchdog.

6. **`grid_builder`** (№18) — простая N×N таблица + `Generate` через `dataset_spec`.

7. **Импликация `→` в `logic_builder`** (№2, 15) — мелочь, но нужна.

## Скрейпинг и анализ корпуса

### `scripts/scrape_kompege.py`

Параметры: `--task N --limit 20 [--track ege]`. Поведение:
- httpx, retry-with-backoff,
- on-disk cache в `data/cache/kompege/`,
- rate-limit 1 req / 1 sec, дружелюбный User-Agent с контактом,
- robots.txt проверка перед стартом,
- per-task dump в `data/raw/kompege/task_{N}/{id}.json` с полями:
  `id`, `task_number`, `stem_html`, `answer`, `solution_html`, `difficulty`,
  `source_url`, `assets[]` (путь к скачанным картинкам/файлам).

`.gitignore`: `data/raw/`, `data/cache/` уже там — добавим `data/templates/` (drafts).

### `scripts/analyse_task_corpus.py`

Параметры: `--task N`. Поведение:
- Загружает все `data/raw/kompege/task_{N}/*.json`.
- Дробит `stem_html` на абзацы.
- **Инвариантные блоки**: абзацы, встретившиеся ≥ 80% корпуса дословно (после
  нормализации пробелов).
- **Вариативные слоты**: regex-сканер по оставшимся абзацам — IPv4, маски,
  целые ≥ 100, двоичные строки, LaTeX-выражения.
- **Кластеризация концовок**: последние 2–3 предложения каждой задачи через
  `difflib.SequenceMatcher.ratio()` с порогом 0.7 → группы формулировок.
  Группа ≥ 3 примеров — кандидат в enum `question_kind` / `answer_format`.
- Выход — черновик `data/templates/task_{N}.json` со слотами, каркасом
  `stem_template` и списком обнаруженных enum-значений. Дальше ручная доводка.

## EGE-адаптер ингеста

`server/ingestion/kompege_adapter.py` — наследник `IngestionAdapter`. Берёт
dump JSON, мапит в `CanonicalTaskDraft`:
- `exam_track_slug="ege"`,
- `exam_task_number=N`,
- `stem`, `canonical_answer`, `topic_slugs`,
- `payload.attachments[]` — оригинальные xlsx/txt.

Пайплайн стейджит → ревью → коммит в банк (`server/ingestion/pipeline.py`).
Дальше эти «эталоны» доступны учителю в `MyTasksTab` и как референс для
конструктора.

## UI

`OgeTab.tsx` обобщается в `TrackTab.tsx`:
- принимает `trackSlug` пропом,
- грузит `templateApi.list({ track: trackSlug })`,
- если `track.is_exam` — рисует сетку номеров 1..task_count,
- если `is_exam=false` — список категорий/тем.

`TaskConstructor.tsx` строит табы из `examTrackApi.list()` + статические
(«Своё», «Учебник», «Мои»). Добавить новый трек = одна строка в сиде.

## Приоритизация (в этом порядке)

1. ✅ Этот документ.
2. **Миграция `ExamTrack`** + рефактор `oge_task_number → exam_task_number`.
3. **`scripts/scrape_kompege.py`** — 20 примеров для №№ 1, 4, 7, 8, 9, 11, 13, 14, 17.
4. **`scripts/analyse_task_corpus.py`** — генератор черновиков шаблонов.
5. **EGE-адаптер ингеста** + сид трека `ege` в `seed_templates.py`.
6. **`TrackTab` рефактор** (UI — track-driven).
7. **Общий `condition_builder` + `GeneratePanel`** (shared).
8. Семейства по нарастанию сложности:
   - `ege-network-mask` (№13) — пилот, без net-new builders.
   - `ege-bases-poly` (№14) — таблица слагаемых, big-int.
   - `ege-fano-unknown-code` (№4) — реюз ОГЭ-2.
   - `ege-encoding-volume` (№7).
   - `ege-bit-encoding` (№11).
   - `ege-word-list` (№8) — boot для `condition_builder`.
   - `ege-xlsx-rows` (№9) — boot для `GeneratePanel`.
9. **`executor_builder v2`** — open пачку 5, 12, 16, 22, 23.
10. Остальные номера по убыванию ROI.

## Открытые вопросы

- Импликация `→` в `logic_builder`: какой UI-токен использовать? «`→`»
  читается; «`импл`» как кнопка — длиннее. Возьмём «`→`».
- Для №14 `find_x_for_count` нужно ограничить `x ≤ 3000` (типичный КЕГЭ),
  иначе перебор лагает. Жёстко в резолвере, не слот.
- `dataset_spec.constraints` — синхронный (учитель ждёт пока сгенерится) или
  с прогрессом? MVP — синхронный, cap 5 сек.
