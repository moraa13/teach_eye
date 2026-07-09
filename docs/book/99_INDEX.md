---
type: TeachEye Book
title: Index
description: Индекс решений, словарь, источники и открытые вопросы.
tags: [index, decisions, glossary, references]
timestamp: 2026-07-08
---

# Индекс

## Решения

- `internet-first` - TeachEye целится в публичный веб-доступ, локальный запуск только для разработки.
- `staging-vps` - первый сервер покупается заранее как репетиция production.
- `no-ai` - AI внутри продукта запрещен.
- `closed-looping` - разработка идет через циклы с критериями остановки.
- `okf-like-docs` - книга проекта хранится как markdown + YAML frontmatter.
- `pin-auth` - ученик входит быстро по PIN, вокруг входа нужна защита.
- `teacher-first-speed` - учителю важнее скорость и ясность, чем декоративность.
- `student-first-mobile` - ученический путь должен работать с телефона.
- `lottie-limited` - Lottie только для редких полезных моментов, не для каждой кнопки.
- `ponytail-native-first` - сначала нативный HTML/CSS и текущий код, потом зависимости.
- `legacy-session-join-closed` - анонимный join больше не может прикрепиться к существующей session по `session_id`.
- `tauri-cors-removed` - `tauri.localhost` не входит в разрешенные CORS origins.
- `pin-login-throttle` - student PIN login имеет process-local лимит попыток для первого VPS; при нескольких workers нужен общий limiter.
- `brand-method548` - наружное имя продукта Метод548, основной домен-кандидат Метод548.рф; TeachEye остается внутренним codename до отдельного rename-цикла.
- `dev-port-5300` - локальный фронтенд разработки закреплен на http://localhost:5300; Vite проксирует `/api/*` в FastAPI на 8000.
- `work-queue-active` - текущий фокус ведется в `14_WORK_QUEUE.md`: перепись фронта, парсинг книг, архитектура парсера, сверка с КТП.
- `parsed-lesson-data-first` - для первого книжного конструктора используем готовый датасет `parsed_lesson_data`: manifest -> book.json -> lesson/page JSON -> assets.

## Словарь

- `MVP freeze` - дата, после которой новые крупные фичи не добавляем, а стабилизируем.
- `Lesson builder` - конструктор урока из блоков.
- `Lesson run` - конкретный запуск урока для класса или ученика.
- `Live board` - экран учителя с текущим прогрессом класса.
- `Task bank` - библиотека задач с фильтрами, источниками и статусом качества.
- `Ingest` - импорт задач из внешних материалов.
- `Parser pipeline` - конвейер импорта книги: extract, segment, classify, review, commit.
- `LessonDraft` - единый черновой контракт урока из парсера: source, blocks, assets, parserWarnings, reviewState.
- `OKF` - подход к знаниям как к markdown-файлам с YAML-шапкой.
- `Closed loop` - цикл работы с фиксированной целью, проверкой и остановкой.
- `Open loop` - исследовательский цикл с большей свободой и обязательным лимитом.

## Открытые вопросы

- Какой вариант PIN выбираем: учитель видит текущий PIN или только сбрасывает?
- Какой VPS-провайдер берем для staging?
- Как юридически ограничиваем публичное использование задач из учебников?
- Какие 5-7 тем информатики первыми доводим до интерактивных механик?
- Какие экраны считаем обязательными для первой учительской пилот-группы?
- Какие старые AI-файлы удаляем сразу, а какие требуют миграции UI/API?

## Внешние источники

- Open Knowledge Format: https://cloud.google.com/blog/products/data-analytics/how-the-open-knowledge-format-can-improve-data-sharing/
- Loops catalog: https://loops.elorm.xyz/loops
- Ponytail: https://github.com/DietrichGebert/ponytail
- Text-to-Lottie: https://github.com/diffusionstudio/lottie
- Let's Encrypt: https://letsencrypt.org/getting-started/
- nginx rate limiting: https://nginx.org/en/docs/http/ngx_http_limit_req_module.html
- OWASP ASVS: https://owasp.org/www-project-application-security-verification-standard/

## Непрочитанные источники

- Founders Playbook PDF из CDN пока не разобран: среда не смогла открыть или скачать файл. Когда PDF будет доступен как файл, добавим выводы в эту книгу.
