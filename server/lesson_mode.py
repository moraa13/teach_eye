# [VIBE-CONTEXT]
# Role: Holds Lesson Mode domain helpers for Teacher's Eye: demo-lesson creation, JSON
#        serialization, and API-facing state shaping for lessons, scenes, widgets, and runs.
# State: Session 11 — first backend foundation for Lesson Mode; powers-of-two / IP demo lesson,
#        run state, and participant previews are now represented as structured JSON-backed data.
# Why: Keeping lesson serialization and demo content outside main.py makes the next frontend
#      migration (Tauri + React + Konva) easier because the API contract stays centralized.

from __future__ import annotations

import json
from typing import Any

from server.models import (
    CodeRun,
    Lesson,
    LessonParticipantState,
    LessonRun,
    LessonScene,
    LessonWidget,
    Session as SessionModel,
    Student,
)


def dump_json(value: Any) -> str:
    """Stores Python structures as compact JSON strings in SQLite-backed text columns."""
    return json.dumps(value, ensure_ascii=False)


def load_json(raw: str | None, fallback: Any) -> Any:
    """Loads JSON text safely, returning a fallback when the value is empty or malformed."""
    if not raw:
        return fallback
    try:
        return json.loads(raw)
    except Exception:
        return fallback


def build_demo_lesson_blueprint() -> dict[str, Any]:
    """Returns the first Lesson Mode demo lesson for IP and powers-of-two practice."""
    return {
        "title": "IP и степени двойки — demo lesson",
        "grade_band": "8-9",
        "topic": "IP и двоичная система",
        "level": "core",
        "author_name": "TeachEye",
        "summary": (
            "Пилотный урок для нового Lesson Mode: степени двойки, двоичное разложение, "
            "IP-мышление, сопоставления, порядок алгоритма и короткий код-пазл."
        ),
        "tags": ["informatics", "ip", "binary", "powers_of_two", "demo"],
        "status": "ready",
        "is_template": True,
        "scenes": [
            {
                "title": "Зачем это нужно",
                "scene_type": "board",
                "order_index": 0,
                "layout": {"preset": "hero"},
                "notes_text": "Короткий заход: где в реальности встречаются байты, IP и степени двойки.",
                "widgets": [
                    {
                        "widget_type": "multiple_choice",
                        "title": "Где встречается 255?",
                        "order_index": 0,
                        "layout": {"x": 72, "y": 120, "w": 500, "h": 220},
                        "config": {
                            "question": "Какое из этих утверждений ближе всего к теме урока?",
                            "options": [
                                "255 связано с максимальным значением одного байта",
                                "255 — случайное число без связи с информатикой",
                                "255 — это всегда IP-адрес целиком",
                                "255 появляется только в Python",
                            ],
                            "correct_index": 0,
                            "reward_tenths": 2,
                        },
                    }
                ],
            },
            {
                "title": "Степени двойки",
                "scene_type": "interactive",
                "order_index": 1,
                "layout": {"preset": "split"},
                "notes_text": "Ученики собирают число руками через степени двойки и сразу видят двоичную запись.",
                "widgets": [
                    {
                        "widget_type": "powers_of_two_picker",
                        "title": "Собери число 11",
                        "order_index": 0,
                        "layout": {"x": 56, "y": 96, "w": 620, "h": 260},
                        "config": {
                            "target_value": 11,
                            "values": [128, 64, 32, 16, 8, 4, 2, 1],
                            "reward_tenths": 4,
                            "context_title": "Адрес узла и маска",
                            "task_text": (
                                "Собери значение октета 11 через степени двойки. "
                                "Нажимай нужные биты и следи, как меняется двоичная запись."
                            ),
                            "node_address": "191.89.109.206",
                            "mask_address": "255.255.224.0",
                            "answer_label": "Текущий октет",
                            "teacher_board_text": (
                                "Доска учителя: объяснение того, как число собирается из битов "
                                "и почему 8 + 2 + 1 дает 11."
                            ),
                        },
                    }
                ],
            },
            {
                "title": "Двоичное разложение",
                "scene_type": "interactive",
                "order_index": 2,
                "layout": {"preset": "split"},
                "notes_text": "Разложение 255 и 240 в биты с сохранением локального прогресса ученика.",
                "widgets": [
                    {
                        "widget_type": "binary_decomposition",
                        "title": "Разложи 255 и 240",
                        "order_index": 0,
                        "layout": {"x": 64, "y": 88, "w": 640, "h": 300},
                        "config": {
                            "tasks": [
                                {"target_value": 255, "bit_count": 8},
                                {"target_value": 240, "bit_count": 8},
                            ],
                            "reward_tenths": 4,
                        },
                    }
                ],
            },
            {
                "title": "Быстрая проверка",
                "scene_type": "quiz",
                "order_index": 3,
                "layout": {"preset": "center"},
                "notes_text": "Финальная сцена перед кодом: короткий тест на понимание.",
                "widgets": [
                    {
                        "widget_type": "multiple_choice",
                        "title": "Что ближе всего к 240?",
                        "order_index": 0,
                        "layout": {"x": 110, "y": 110, "w": 520, "h": 260},
                        "config": {
                            "question": "Какой двоичный шаблон соответствует 240?",
                            "options": [
                                "11110000",
                                "00001111",
                                "10101010",
                                "11001100",
                            ],
                            "correct_index": 0,
                            "reward_tenths": 2,
                        },
                    }
                ],
            },
            {
                "title": "Сопоставление понятий",
                "scene_type": "interactive",
                "order_index": 4,
                "layout": {"preset": "center"},
                "notes_text": "Ученики связывают IP-термины с их практическим смыслом перед тем, как идти в алгоритм.",
                "widgets": [
                    {
                        "widget_type": "match_pairs",
                        "title": "Собери правильные пары",
                        "order_index": 0,
                        "layout": {"x": 80, "y": 96, "w": 620, "h": 320},
                        "config": {
                            "pairs": [
                                {"left": "255.255.255.0", "right": "маска подсети /24"},
                                {"left": "11110000", "right": "двоичная запись 240"},
                                {"left": "8 + 2 + 1", "right": "собирает число 11"},
                                {"left": "Октет", "right": "8 бит в IP-адресе"},
                            ],
                            "right_options": [
                                "собирает число 11",
                                "маска подсети /24",
                                "двоичная запись 240",
                                "8 бит в IP-адресе",
                            ],
                            "reward_tenths": 3,
                        },
                    }
                ],
            },
            {
                "title": "Порядок вычисления",
                "scene_type": "interactive",
                "order_index": 5,
                "layout": {"preset": "split"},
                "notes_text": "Теперь класс раскладывает сам алгоритм: как дойти от адреса и маски до сети.",
                "widgets": [
                    {
                        "widget_type": "algorithm_steps",
                        "title": "Расставь шаги алгоритма",
                        "order_index": 0,
                        "layout": {"x": 72, "y": 96, "w": 640, "h": 320},
                        "config": {
                            "steps": [
                                "Перевести нужный октет адреса в двоичный вид",
                                "Перевести маску в двоичный вид",
                                "Сравнить биты адреса и маски поразрядно",
                                "Собрать адрес сети из оставшихся битов",
                            ],
                            "initial_order": [
                                "Сравнить биты адреса и маски поразрядно",
                                "Перевести маску в двоичный вид",
                                "Собрать адрес сети из оставшихся битов",
                                "Перевести нужный октет адреса в двоичный вид",
                            ],
                            "reward_tenths": 3,
                        },
                    }
                ],
            },
            {
                "title": "Код-пазл",
                "scene_type": "interactive",
                "order_index": 6,
                "layout": {"preset": "split"},
                "notes_text": "Финальная мини-сцена: ученик собирает короткий Python-фрагмент перед запуском кода в раннере.",
                "widgets": [
                    {
                        "widget_type": "code_puzzle",
                        "title": "Собери код для вывода адреса сети",
                        "order_index": 0,
                        "layout": {"x": 72, "y": 96, "w": 640, "h": 320},
                        "config": {
                            "lines": [
                                "octet = 11",
                                "binary = bin(octet)[2:].zfill(8)",
                                "print(binary)",
                            ],
                            "initial_order": [
                                "print(binary)",
                                "octet = 11",
                                "binary = bin(octet)[2:].zfill(8)",
                            ],
                            "reward_tenths": 2,
                        },
                    }
                ],
            },
        ],
    }


def create_lesson_from_blueprint(db, blueprint: dict[str, Any]) -> Lesson:
    """Builds a lesson tree (lesson -> scenes -> widgets) from a JSON-like blueprint."""
    lesson = Lesson(
        title=blueprint["title"],
        teacher_id=blueprint.get("teacher_id"),
        subject_id=blueprint.get("subject_id"),
        grade_band=blueprint.get("grade_band", ""),
        topic=blueprint.get("topic", ""),
        level=blueprint.get("level", ""),
        author_name=blueprint.get("author_name", ""),
        summary=blueprint.get("summary", ""),
        tags_json=dump_json(blueprint.get("tags", [])),
        status=blueprint.get("status", "draft"),
        is_template=bool(blueprint.get("is_template", True)),
    )
    db.add(lesson)
    db.flush()

    for scene_data in blueprint.get("scenes", []):
        scene = LessonScene(
            lesson_id=lesson.id,
            title=scene_data["title"],
            scene_type=scene_data.get("scene_type", "board"),
            order_index=scene_data.get("order_index", 0),
            layout_json=dump_json(scene_data.get("layout", {})),
            notes_text=scene_data.get("notes_text", ""),
        )
        db.add(scene)
        db.flush()

        for widget_data in scene_data.get("widgets", []):
            widget = LessonWidget(
                scene_id=scene.id,
                widget_type=widget_data["widget_type"],
                title=widget_data.get("title", ""),
                order_index=widget_data.get("order_index", 0),
                layout_json=dump_json(widget_data.get("layout", {})),
                config_json=dump_json(widget_data.get("config", {})),
            )
            db.add(widget)

    db.flush()
    return lesson


def _sync_widgets_in_place(db, scene: LessonScene, widgets_data: list[dict[str, Any]]) -> None:
    """Updates a scene's widgets without replacing every row and breaking active references."""
    existing_widgets = sorted(scene.widgets, key=lambda item: (item.order_index, item.id))

    for index, widget_data in enumerate(widgets_data):
        widget = existing_widgets[index] if index < len(existing_widgets) else LessonWidget(scene_id=scene.id)
        widget.widget_type = widget_data["widget_type"]
        widget.title = widget_data.get("title", "")
        widget.order_index = widget_data.get("order_index", index)
        widget.layout_json = dump_json(widget_data.get("layout", {}))
        widget.config_json = dump_json(widget_data.get("config", {}))
        db.add(widget)

    for widget in existing_widgets[len(widgets_data):]:
        db.delete(widget)


def sync_lesson_from_blueprint(db, lesson: Lesson, blueprint: dict[str, Any]) -> Lesson:
    """Refreshes an existing lesson so the demo template can evolve without stale content."""
    lesson.title = blueprint["title"]
    lesson.grade_band = blueprint.get("grade_band", "")
    lesson.topic = blueprint.get("topic", "")
    lesson.level = blueprint.get("level", "")
    lesson.author_name = blueprint.get("author_name", "")
    lesson.summary = blueprint.get("summary", "")
    lesson.tags_json = dump_json(blueprint.get("tags", []))
    lesson.status = blueprint.get("status", "draft")
    lesson.is_template = bool(blueprint.get("is_template", True))
    existing_scenes = sorted(lesson.scenes, key=lambda item: (item.order_index, item.id))

    for index, scene_data in enumerate(blueprint.get("scenes", [])):
        scene = existing_scenes[index] if index < len(existing_scenes) else LessonScene(lesson_id=lesson.id)
        scene.title = scene_data["title"]
        scene.scene_type = scene_data.get("scene_type", "board")
        scene.order_index = scene_data.get("order_index", index)
        scene.layout_json = dump_json(scene_data.get("layout", {}))
        scene.notes_text = scene_data.get("notes_text", "")
        db.add(scene)
        db.flush()
        _sync_widgets_in_place(db, scene, scene_data.get("widgets", []))

    for scene in existing_scenes[len(blueprint.get("scenes", [])):]:
        db.delete(scene)

    db.flush()
    return lesson


def ensure_demo_lesson(db, teacher_id: int | None = None) -> Lesson:
    """Creates the IP/powers-of-two demo lesson once per teacher and reuses it afterwards."""
    blueprint = build_demo_lesson_blueprint()
    query = db.query(Lesson).filter(Lesson.title == blueprint["title"])
    if teacher_id is not None:
        query = query.filter(Lesson.teacher_id == teacher_id)
    existing = query.order_by(Lesson.id.desc()).first()
    if existing:
        return sync_lesson_from_blueprint(db, existing, blueprint)
    if teacher_id is not None:
        blueprint["teacher_id"] = teacher_id
    return create_lesson_from_blueprint(db, blueprint)


def serialize_widget(widget: LessonWidget) -> dict[str, Any]:
    """Shapes a widget row into the frontend-facing contract for Lesson Mode clients."""
    return {
        "id": widget.id,
        "widget_type": widget.widget_type,
        "title": widget.title,
        "order_index": widget.order_index,
        "layout": load_json(widget.layout_json, {}),
        "config": load_json(widget.config_json, {}),
    }


def serialize_scene(scene: LessonScene) -> dict[str, Any]:
    """Serializes a lesson scene with all widgets sorted in authoring order."""
    widgets = sorted(scene.widgets, key=lambda w: (w.order_index, w.id))

    # Extract text_blocks from layout (board nodes with kind="text")
    layout = load_json(scene.layout_json, {})
    board = layout.get("board", {}) if isinstance(layout, dict) else {}
    nodes = board.get("nodes", []) if isinstance(board, dict) else []
    edges = board.get("edges", []) if isinstance(board, dict) else []

    # Build mapping from task node id to widget id
    # Widgets are created from task nodes during materialization
    # We need to match them by checking widget config for task_id
    node_to_widget_id: dict[str, int] = {}

    # Find task nodes and match with widgets
    task_nodes = [
        n for n in nodes
        if isinstance(n, dict)
        and (n.get("data") or {}).get("kind") == "task"
    ]

    for task_node in task_nodes:
        task_data = (task_node.get("data") or {}).get("task", {})
        task_id = task_data.get("id") if isinstance(task_data, dict) else None
        if not task_id:
            continue
        # Find widget with this task_id
        for w in widgets:
            w_config = load_json(w.config_json, {}) if w.config_json else (w.config or {})
            if isinstance(w_config, dict) and w_config.get("task_id") == task_id:
                node_to_widget_id[task_node["id"]] = w.id
                break

    node_positions: dict[str, dict[str, float]] = {}
    for n in nodes:
        if isinstance(n, dict) and n.get("id"):
            node_positions[n["id"]] = n.get("position", {"x": 0, "y": 0})

    text_blocks = []
    for idx, node in enumerate(nodes):
        if not isinstance(node, dict):
            continue
        node_data = node.get("data") or {}
        if node_data.get("kind") != "text":
            continue
        if node_data.get("kind") == "comment":
            continue

        connected_widget_ids = []
        node_id = node.get("id", "")
        for edge in edges:
            if not isinstance(edge, dict):
                continue
            if edge.get("source") == node_id:
                target_id = edge.get("target", "")
                if target_id in node_to_widget_id:
                    connected_widget_ids.append(node_to_widget_id[target_id])

        pos = node.get("position", {"x": 0, "y": 0})
        block = {
            "id": node_id,
            "text": node_data.get("text", ""),
            "variant": node_data.get("variant", "paragraph"),
            "order_index": idx,
            "widget_ids": connected_widget_ids,
            "reveal": node_data.get("reveal", False),
            "reveal_delay_ms": node_data.get("reveal_delay_ms", 2000),
            "position": pos,
        }
        if node_data.get("size"):
            block["size"] = node_data["size"]
        if node_data.get("style"):
            block["style"] = node_data["style"]
        if node_data.get("fontSize"):
            block["fontSize"] = node_data["fontSize"]
        text_blocks.append(block)

    text_blocks.sort(key=lambda tb: (tb["position"].get("y", 0), tb["position"].get("x", 0)))
    for i, tb in enumerate(text_blocks):
        tb["order_index"] = i

    widget_positions: dict[str, dict[str, float]] = {}
    for node_id, widget_id in node_to_widget_id.items():
        if node_id in node_positions:
            widget_positions[str(widget_id)] = node_positions[node_id]

    serialized_widgets = [serialize_widget(widget) for widget in widgets]
    for sw in serialized_widgets:
        wid = str(sw["id"])
        if wid in widget_positions:
            sw["position"] = widget_positions[wid]

    return {
        "id": scene.id,
        "title": scene.title,
        "scene_type": scene.scene_type,
        "order_index": scene.order_index,
        "layout": layout,
        "notes_text": scene.notes_text or "",
        "widgets": serialized_widgets,
        "text_blocks": text_blocks,
    }


def serialize_lesson(lesson: Lesson) -> dict[str, Any]:
    """Returns a full lesson payload, including scenes and widget metadata."""
    scenes = sorted(lesson.scenes, key=lambda s: (s.order_index, s.id))
    return {
        "id": lesson.id,
        "title": lesson.title,
        "grade_band": lesson.grade_band or "",
        "topic": lesson.topic or "",
        "level": lesson.level or "",
        "author_name": lesson.author_name or "",
        "summary": lesson.summary or "",
        "tags": load_json(lesson.tags_json, []),
        "status": lesson.status or "draft",
        "is_template": bool(lesson.is_template),
        "created_at": lesson.created_at.isoformat() if lesson.created_at else None,
        "updated_at": lesson.updated_at.isoformat() if lesson.updated_at else None,
        "scenes": [serialize_scene(scene) for scene in scenes],
    }


def materialize_scenes_from_board(lesson: Lesson, db) -> list[dict[str, Any]]:
    """Projects the teacher's board canvas into lesson scenes with widgets.

    Supports two formats:
    - New (per-scene blobs): each scene has its own layout.board with task nodes.
    - Legacy (single blob): all nodes in scenes[0].layout.board, grouped by sceneId.

    Returns a list of scene payloads ready for the run snapshot.
    """
    from server.task_bank import task_to_widget
    from server.models import Task

    if not lesson.scenes:
        return []

    sorted_scenes = sorted(lesson.scenes, key=lambda s: (s.order_index, s.id))

    # Check if new format: each scene has its own board blob with task nodes
    is_new_format = False
    for scene in sorted_scenes:
        layout = load_json(scene.layout_json, {})
        board = layout.get("board", {}) if isinstance(layout, dict) else {}
        nodes = board.get("nodes", []) if isinstance(board, dict) else []
        if any((n.get("data") or {}).get("kind") == "task" for n in nodes if isinstance(n, dict)):
            is_new_format = True
            break

    widget_id_counter = 1
    result = []

    if is_new_format:
        # New format: per-scene blobs
        for scene in sorted_scenes:
            layout = load_json(scene.layout_json, {})
            board = layout.get("board", {}) if isinstance(layout, dict) else {}
            nodes = board.get("nodes", []) if isinstance(board, dict) else []
            edges = board.get("edges", []) if isinstance(board, dict) else []

            task_nodes = [
                n for n in nodes
                if isinstance(n, dict)
                and (n.get("data") or {}).get("kind") == "task"
                and (n.get("data") or {}).get("target") != "board"
            ]

            widgets = []
            node_to_widget_id: dict[str, int] = {}
            # Build node_positions map from ALL nodes (text/task/image alike) — needed below to
            # backfill widget/text/image positions into the materialized scene. Mirrors the
            # same map in `serialize_scene`; previously missing here, causing NameError on launch.
            node_positions: dict[str, dict[str, float]] = {}
            for n in nodes:
                if isinstance(n, dict) and n.get("id"):
                    node_positions[n["id"]] = n.get("position", {"x": 0, "y": 0})
            for task_node in task_nodes:
                task_data = (task_node.get("data") or {}).get("task", {})
                task_id = task_data.get("id") if isinstance(task_data, dict) else None
                if not task_id:
                    continue
                task = db.get(Task, int(task_id))
                if not task:
                    continue
                widget = task_to_widget(task)
                widget["id"] = widget_id_counter
                node_to_widget_id[task_node["id"]] = widget["id"]
                widget_id_counter += 1
                widgets.append(widget)

            text_nodes = [
                n for i, n in enumerate(nodes)
                if isinstance(n, dict)
                and (n.get("data") or {}).get("kind") == "text"
                and (n.get("data") or {}).get("kind") != "comment"
            ]
            text_nodes_with_index = [
                (i, n) for i, n in enumerate(nodes)
                if isinstance(n, dict)
                and (n.get("data") or {}).get("kind") == "text"
                and (n.get("data") or {}).get("kind") != "comment"
            ]

            text_blocks = []
            for order_i, text_node in text_nodes_with_index:
                text_node_id = text_node.get("id", "") or f"tb-{order_i}"
                text_data = text_node.get("data") or {}
                connected_widget_ids = []
                for edge in edges:
                    if not isinstance(edge, dict):
                        continue
                    if edge.get("source") == text_node_id:
                        target_id = edge.get("target", "")
                        if target_id in node_to_widget_id:
                            edge_data = edge.get("data") or {}
                            connected_widget_ids.append((edge_data.get("order_in_scene", 999), node_to_widget_id[target_id]))
                connected_widget_ids.sort(key=lambda x: x[0])

                connected_image_urls = []
                for edge in edges:
                    if not isinstance(edge, dict):
                        continue
                    if edge.get("source") == text_node_id:
                        target_id = edge.get("target", "")
                        target_node = next((n for n in nodes if isinstance(n, dict) and n.get("id") == target_id), None)
                        if target_node and (target_node.get("data") or {}).get("kind") == "image":
                            img_data = target_node.get("data") or {}
                            url = img_data.get("url", "")
                            if url:
                                connected_image_urls.append(url)

                block = {
                    "id": text_node_id,
                    "text": text_data.get("text", ""),
                    "variant": text_data.get("variant", "paragraph"),
                    "order_index": order_i,
                    "widget_ids": [wid for _, wid in connected_widget_ids],
                    "position": text_node.get("position", {"x": 0, "y": 0}),
                }
                if text_data.get("reveal"):
                    block["reveal"] = True
                    block["reveal_delay_ms"] = text_data.get("reveal_delay_ms", 2000)
                if connected_image_urls:
                    block["images"] = connected_image_urls
                if text_data.get("size"):
                    block["size"] = text_data["size"]
                if text_data.get("style"):
                    block["style"] = text_data["style"]
                if text_data.get("fontSize"):
                    block["fontSize"] = text_data["fontSize"]
                text_blocks.append(block)

            image_nodes = [
                n for n in nodes
                if isinstance(n, dict)
                and (n.get("data") or {}).get("kind") == "image"
            ]
            connected_image_ids = set()
            for edge in edges:
                if isinstance(edge, dict) and (edge.get("data") or {}).get("kind") != "image":
                    target_id = edge.get("target", "")
                    target_node = next((n for n in nodes if isinstance(n, dict) and n.get("id") == target_id), None)
                    if target_node and (target_node.get("data") or {}).get("kind") == "image":
                        connected_image_ids.add(target_id)
            for edge in edges:
                if isinstance(edge, dict):
                    target_id = edge.get("target", "")
                    target_node = next((n for n in nodes if isinstance(n, dict) and n.get("id") == target_id), None)
                    if target_node and (target_node.get("data") or {}).get("kind") == "image":
                        connected_image_ids.add(target_id)

            image_blocks = []
            for img_node in image_nodes:
                img_id = img_node.get("id", "")
                if img_id in connected_image_ids:
                    continue
                img_data = img_node.get("data") or {}
                url = img_data.get("url", "")
                if not url:
                    continue
                image_blocks.append({
                    "id": img_id,
                    "url": url,
                    "caption": img_data.get("caption", ""),
                    "position": img_node.get("position", {"x": 0, "y": 0}),
                    "size": img_data.get("size", {}),
                })

            scene_widgets = []
            for w in widgets:
                task_node_id = next((tid for tid, wid in node_to_widget_id.items() if wid == w["id"]), None)
                pos = node_positions.get(task_node_id, {"x": 0, "y": 0}) if task_node_id else {"x": 0, "y": 0}
                task_node = next((n for n in nodes if isinstance(n, dict) and n.get("id") == task_node_id), None) if task_node_id else None
                task_size = (task_node.get("data") or {}).get("size", {}) if task_node else {}
                sw = dict(w)
                sw["position"] = pos
                if task_size:
                    sw["size"] = task_size
                scene_widgets.append(sw)

            # Tables and code listings — kind:"table" / kind:"code" board nodes flow into their own
            # arrays on the materialized scene, mirroring `image_blocks`. Student renderer reads them
            # directly; no edges or attachments — they're standalone blocks like images.
            table_blocks = []
            for tn in nodes:
                if not (isinstance(tn, dict) and (tn.get("data") or {}).get("kind") == "table"):
                    continue
                td = tn.get("data") or {}
                rows = td.get("rows") or []
                if not rows:
                    continue
                table_blocks.append({
                    "id": tn.get("id", ""),
                    "headers": td.get("headers") or [],
                    "rows": rows,
                    "caption": td.get("caption") or "",
                    "variant": td.get("variant") or "data",
                    "position": tn.get("position", {"x": 0, "y": 0}),
                    "size": td.get("size", {}),
                })

            code_blocks = []
            for cn in nodes:
                if not (isinstance(cn, dict) and (cn.get("data") or {}).get("kind") == "code"):
                    continue
                cd = cn.get("data") or {}
                if not cd.get("code"):
                    continue
                code_blocks.append({
                    "id": cn.get("id", ""),
                    "code": cd.get("code") or "",
                    "lang": cd.get("lang") or "",
                    "caption": cd.get("caption") or "",
                    "position": cn.get("position", {"x": 0, "y": 0}),
                    "size": cd.get("size", {}),
                })

            result.append({
                "id": scene.id,
                "title": scene.title,
                "scene_type": scene.scene_type or "board",
                "order_index": scene.order_index,
                "layout": {},
                "notes_text": scene.notes_text or "",
                "widgets": scene_widgets,
                "text_blocks": text_blocks,
                "image_blocks": image_blocks,
                "table_blocks": table_blocks,
                "code_blocks": code_blocks,
            })
    else:
        # Legacy format: single blob in scenes[0]
        first_scene = sorted_scenes[0]
        layout = load_json(first_scene.layout_json, {})
        board = layout.get("board", {}) if isinstance(layout, dict) else {}
        nodes = board.get("nodes", []) if isinstance(board, dict) else []

        scene_nodes = [n for n in nodes if isinstance(n, dict) and (n.get("data") or {}).get("kind") == "scene"]
        task_nodes = [
            n for n in nodes
            if isinstance(n, dict)
            and (n.get("data") or {}).get("kind") == "task"
            and (n.get("data") or {}).get("sceneId")
            and (n.get("data") or {}).get("target") != "board"
        ]

        scene_nodes_sorted = sorted(
            scene_nodes,
            key=lambda n: ((n.get("data") or {}).get("order_index", 0), n.get("id", "")),
        )

        for scene_node in scene_nodes_sorted:
            scene_data = scene_node.get("data", {})
            scene_id_str = scene_node.get("id", "")
            tasks_for_scene = [t for t in task_nodes if (t.get("data") or {}).get("sceneId") == scene_id_str]

            widgets = []
            for task_node in tasks_for_scene:
                task_data = (task_node.get("data") or {}).get("task", {})
                task_id = task_data.get("id") if isinstance(task_data, dict) else None
                if not task_id:
                    continue
                task = db.get(Task, int(task_id))
                if not task:
                    continue
                widget = task_to_widget(task)
                widget["id"] = widget_id_counter
                widget_id_counter += 1
                widgets.append(widget)

            result.append({
                "id": hash(scene_id_str) % (10**9),
                "node_id": scene_id_str,
                "title": scene_data.get("label", "Сцена"),
                "scene_type": "board",
                "order_index": scene_data.get("order_index", 0),
                "layout": {},
                "notes_text": "",
                "widgets": widgets,
            })

    return result


def serialize_run_lesson(run: LessonRun) -> dict[str, Any]:
    """Returns the frozen lesson snapshot for a run, falling back to the current lesson rows."""
    snapshot = load_json(run.lesson_snapshot_json, None)
    if isinstance(snapshot, dict) and snapshot.get("scenes") is not None:
        return snapshot
    return serialize_lesson(run.lesson)


def serialize_code_run(code_run: CodeRun, lesson_payload: dict[str, Any] | None = None) -> dict[str, Any]:
    """Returns one persisted code-run attempt with optional scene title from the run snapshot."""
    scene_title = ""
    if lesson_payload and code_run.scene_id is not None:
        for scene in lesson_payload.get("scenes", []):
            if scene.get("id") == code_run.scene_id:
                scene_title = scene.get("title", "")
                break
    return {
        "id": code_run.id,
        "scene_id": code_run.scene_id,
        "scene_title": scene_title,
        "source_code": code_run.source_code,
        "status": code_run.status,
        "exit_code": code_run.exit_code,
        "stdout_text": code_run.stdout_text or "",
        "stderr_text": code_run.stderr_text or "",
        "friendly_error": code_run.friendly_error or "",
        "duration_ms": code_run.duration_ms,
        "created_at": code_run.created_at.isoformat() if code_run.created_at else None,
    }


def _calculate_homework_bonus(db: Any, student_id: int, current_run_id: int) -> int:
    """Calculates display-only homework bonus tenths for a student in the current run.

    Looks at all completed homework runs for the student's class that are NOT the current run,
    and sums up the stars earned from homework scenes.
    """
    student = db.get(Student, student_id)
    if not student:
        return 0

    class_name = student.class_name
    if not class_name:
        return 0

    homework_runs = (
        db.query(LessonRun)
        .filter(
            LessonRun.class_name == class_name,
            LessonRun.id != current_run_id,
            LessonRun.status == "ended",
        )
        .all()
    )

    total_bonus = 0
    for run in homework_runs:
        snapshot = load_json(run.lesson_snapshot_json, {})
        scenes = snapshot.get("scenes", [])
        homework_scenes = [s for s in scenes if isinstance(s, dict) and s.get("scene_type") == "homework"]
        if not homework_scenes:
            continue

        student_sessions = (
            db.query(SessionModel.id)
            .filter(SessionModel.student_id == student_id)
            .all()
        )
        session_ids = [s.id for s in student_sessions]
        if not session_ids:
            continue

        participant = (
            db.query(LessonParticipantState)
            .filter(
                LessonParticipantState.lesson_run_id == run.id,
                LessonParticipantState.session_id.in_(session_ids),
            )
            .first()
        )
        if not participant:
            continue

        progress = load_json(participant.progress_json, {})
        for hs in homework_scenes:
            scene_id = str(hs.get("id", ""))
            scene_progress = progress.get(scene_id, {})
            for w_state in scene_progress.values():
                if isinstance(w_state, dict) and w_state.get("completed"):
                    total_bonus += 2

    return total_bonus


def serialize_participant(participant: LessonParticipantState, db: Any = None, current_run_id: int | None = None) -> dict[str, Any]:
    """Returns the teacher-facing state snapshot for one student inside a lesson run."""
    session = participant.session
    student = session.student if session else None

    homework_bonus = 0
    if db and student and current_run_id:
        homework_bonus = _calculate_homework_bonus(db, student.id, current_run_id)

    return {
        "session_id": participant.session_id,
        "student_id": student.id if student else None,
        "student_name": student.name if student else "",
        "class_name": student.class_name if student else "",
        "current_scene_index": participant.current_scene_index,
        "highest_unlocked_scene_index": participant.highest_unlocked_scene_index,
        "stars_tenths": participant.stars_tenths,
        "homework_bonus_tenths": homework_bonus,
        "activity_points": participant.activity_points,
        "preview": load_json(participant.preview_json, {}),
        "progress": load_json(participant.progress_json, {}),
        "progress_version": participant.progress_version,
        "last_event_at": participant.last_event_at.isoformat() if participant.last_event_at else None,
        "last_preview_at": participant.last_preview_at.isoformat() if participant.last_preview_at else None,
        "is_guest": bool(participant.is_guest),
        "claimed_by_student_id": participant.claimed_by_student_id,
    }


def serialize_run(run: LessonRun, db: Any = None) -> dict[str, Any]:
    """Returns a run snapshot with lesson summary and all participant tiles."""
    participants = sorted(
        run.participants,
        key=lambda item: ((item.session.student.class_name if item.session and item.session.student else ""), item.id),
    )
    # Cheap aggregates from the frozen lesson snapshot so list views (e.g. the stats page)
    # can compute completion % without fetching every run's full scene tree.
    lesson_payload = serialize_run_lesson(run)
    scenes = lesson_payload.get("scenes", []) or []
    total_widgets = sum(len(scene.get("widgets", []) or []) for scene in scenes)
    return {
        "id": run.id,
        "lesson_id": run.lesson_id,
        "lesson_title": run.lesson.title if run.lesson else "",
        "class_name": run.class_name or "",
        "status": run.status,
        "current_scene_index": run.current_scene_index,
        "highest_unlocked_scene_index": run.highest_unlocked_scene_index,
        "scene_count": len(scenes),
        "total_widgets": total_widgets,
        "access_code": run.access_code or "",
        "teacher_state": load_json(run.teacher_state_json, {}),
        "started_at": run.started_at.isoformat() if run.started_at else None,
        "ended_at": run.ended_at.isoformat() if run.ended_at else None,
        "live_comment": run.live_comment,
        "quiz": load_json(run.quiz_json, None),
        "participants": [serialize_participant(p, db=db, current_run_id=run.id) for p in participants],
    }
