"""Seeds gallery lesson templates for the Template Gallery (LESSON_TEMPLATES_PLAN).

Idempotent: keyed by lesson title.  Run with:
    python -m server.seed_lesson_templates
"""
from __future__ import annotations

import json
import secrets

from server.auth import hash_secret
from server.lesson_mode import create_lesson_from_blueprint, dump_json
from server.models import Lesson, SessionLocal, Teacher


GALLERY_TEACHER_NAME = "__gallery__"

CANVAS_W = 1280
NODE_GAP_Y = 160
X_LEFT = 40
X_RIGHT = 660
Y_START = 40


def _text_node(node_id: str, x: int, y: int, text: str, variant: str = "paragraph",
               style: str = "plain", font_size: str = "md", w: int = 560) -> dict:
    return {
        "id": node_id,
        "type": "text",
        "position": {"x": x, "y": y},
        "data": {
            "kind": "text",
            "text": text,
            "variant": variant,
            "style": style,
            "fontSize": font_size,
            "size": {"w": w},
            "reveal": False,
        },
    }


def _task_slot_node(node_id: str, x: int, y: int) -> dict:
    return {
        "id": node_id,
        "type": "text",
        "position": {"x": x, "y": y},
        "data": {
            "kind": "text",
            "text": "\u27f5 \u043f\u0435\u0440\u0435\u0442\u0430\u0449\u0438\u0442\u0435 \u0437\u0430\u0434\u0430\u0447\u0443 \u0438\u0437 \u0431\u0430\u043d\u043a\u0430",
            "variant": "paragraph",
            "style": "info",
            "fontSize": "sm",
            "size": {"w": 320},
            "reveal": False,
        },
    }


def _scene(title: str, nodes: list[dict], edges: list[dict] | None = None) -> dict:
    return {
        "title": title,
        "scene_type": "board",
        "widgets": [],
        "layout": {"board": {"nodes": nodes, "edges": edges or []}},
    }


def _y(row: int) -> int:
    return Y_START + row * NODE_GAP_Y


TEMPLATES: list[dict] = [
    {
        "title": "\u041e\u0431\u044a\u044f\u0441\u043d\u0435\u043d\u0438\u0435 \u2192 \u043e\u0442\u0440\u0430\u0431\u043e\u0442\u043a\u0430 \u2192 \u043c\u0438\u043d\u0438-\u0442\u0435\u0441\u0442",
        "grade_band": "5-9",
        "topic": "",
        "summary": "\u041a\u043b\u0430\u0441\u0441\u0438\u0447\u0435\u0441\u043a\u0430\u044f \u0442\u0440\u043e\u0439\u043a\u0430: \u0440\u0430\u0437\u0431\u043e\u0440 \u0442\u0435\u043c\u044b, \u043f\u0440\u0430\u043a\u0442\u0438\u043a\u0430 \u0438 \u043a\u043e\u0440\u043e\u0442\u043a\u0438\u0439 \u0442\u0435\u0441\u0442.",
        "scenes": [
            _scene("\u041e\u0431\u044a\u044f\u0441\u043d\u0435\u043d\u0438\u0435", [
                _text_node("t1-1", X_LEFT, _y(0), "\u270f\ufe0f \u0417\u0430\u043c\u0435\u043d\u0438\u0442\u0435 \u043d\u0430 \u0441\u0432\u043e\u0439 \u0442\u0435\u043a\u0441\u0442: \u0432\u0432\u0435\u0434\u0435\u043d\u0438\u0435 \u0432 \u0442\u0435\u043c\u0443", "heading", "plain", "lg"),
                _text_node("t1-2", X_LEFT, _y(1), "\u270f\ufe0f \u041e\u0441\u043d\u043e\u0432\u043d\u043e\u0439 \u043c\u0430\u0442\u0435\u0440\u0438\u0430\u043b \u043b\u0435\u043a\u0446\u0438\u0438", "paragraph", "info", "md"),
            ]),
            _scene("\u041e\u0442\u0440\u0430\u0431\u043e\u0442\u043a\u0430", [
                _text_node("t2-1", X_LEFT, _y(0), "\u270f\ufe0f \u0420\u0430\u0437\u0431\u0435\u0440\u0451\u043c \u043f\u0440\u0438\u043c\u0435\u0440 \u0432\u043c\u0435\u0441\u0442\u0435", "heading", "plain", "lg"),
                _task_slot_node("t2-slot", X_RIGHT, _y(0)),
                _text_node("t2-2", X_LEFT, _y(2), "\u270f\ufe0f \u0421\u0430\u043c\u043e\u0441\u0442\u043e\u044f\u0442\u0435\u043b\u044c\u043d\u043e\u0435 \u0440\u0435\u0448\u0435\u043d\u0438\u0435", "paragraph", "plain", "md"),
                _task_slot_node("t2-slot2", X_RIGHT, _y(2)),
            ]),
            _scene("\u041c\u0438\u043d\u0438-\u0442\u0435\u0441\u0442", [
                _text_node("t3-1", X_LEFT, _y(0), "\u270f\ufe0f \u041a\u043e\u0440\u043e\u0442\u043a\u0438\u0439 \u0442\u0435\u0441\u0442 \u043d\u0430 3\u20135 \u0432\u043e\u043f\u0440\u043e\u0441\u043e\u0432", "heading", "success", "lg"),
                _task_slot_node("t3-slot", X_RIGHT, _y(0)),
                _task_slot_node("t3-slot2", X_RIGHT, _y(1)),
                _task_slot_node("t3-slot3", X_RIGHT, _y(2)),
            ]),
        ],
    },
    {
        "title": "\u0420\u0430\u0437\u0431\u043e\u0440 \u0437\u0430\u0434\u0430\u043d\u0438\u044f \u041e\u0413\u042d",
        "grade_band": "9",
        "topic": "\u041e\u0413\u042d",
        "summary": "\u0420\u0430\u0437\u043e\u0433\u0440\u0435\u0432, \u0442\u0435\u043e\u0440\u0438\u044f, \u0440\u0430\u0437\u0431\u043e\u0440 \u0438 \u0441\u0430\u043c\u043e\u0441\u0442\u043e\u044f\u0442\u0435\u043b\u044c\u043d\u0430\u044f \u043f\u043e \u043e\u0434\u043d\u043e\u043c\u0443 \u0437\u0430\u0434\u0430\u043d\u0438\u044e \u041e\u0413\u042d.",
        "scenes": [
            _scene("\u0420\u0430\u0437\u043e\u0433\u0440\u0435\u0432", [
                _text_node("w1-1", X_LEFT, _y(0), "\u270f\ufe0f \u0411\u044b\u0441\u0442\u0440\u0430\u044f \u043f\u043e\u0432\u0442\u043e\u0440\u043a\u0430 \u043f\u0440\u043e\u0448\u043b\u043e\u0433\u043e \u043c\u0430\u0442\u0435\u0440\u0438\u0430\u043b\u0430", "heading", "plain", "lg"),
                _task_slot_node("w1-slot", X_RIGHT, _y(0)),
            ]),
            _scene("\u0422\u0435\u043e\u0440\u0438\u044f", [
                _text_node("w2-1", X_LEFT, _y(0), "\u270f\ufe0f \u041a\u043b\u044e\u0447\u0435\u0432\u044b\u0435 \u0444\u043e\u0440\u043c\u0443\u043b\u044b / \u043e\u043f\u0440\u0435\u0434\u0435\u043b\u0435\u043d\u0438\u044f", "heading", "info", "lg"),
                _text_node("w2-2", X_LEFT, _y(1), "\u270f\ufe0f \u0422\u0438\u043f\u0438\u0447\u043d\u044b\u0435 \u043e\u0448\u0438\u0431\u043a\u0438 \u043d\u0430 \u044d\u0442\u043e \u0437\u0430\u0434\u0430\u043d\u0438\u0435", "paragraph", "warning", "md"),
            ]),
            _scene("\u0420\u0430\u0437\u0431\u043e\u0440", [
                _text_node("w3-1", X_LEFT, _y(0), "\u270f\ufe0f \u0420\u0430\u0437\u0431\u0438\u0440\u0430\u0435\u043c \u0440\u0435\u0448\u0435\u043d\u0438\u0435 \u043f\u043e \u0448\u0430\u0433\u0430\u043c", "heading", "plain", "lg"),
                _task_slot_node("w3-slot", X_RIGHT, _y(0)),
            ]),
            _scene("\u0421\u0430\u043c\u043e\u0441\u0442\u043e\u044f\u0442\u0435\u043b\u044c\u043d\u0430\u044f", [
                _text_node("w4-1", X_LEFT, _y(0), "\u270f\ufe0f \u0420\u0435\u0448\u0438\u0442\u0435 \u0441\u0430\u043c\u043e\u0441\u0442\u043e\u044f\u0442\u0435\u043b\u044c\u043d\u043e", "heading", "success", "lg"),
                _task_slot_node("w4-slot", X_RIGHT, _y(0)),
                _task_slot_node("w4-slot2", X_RIGHT, _y(1)),
            ]),
        ],
    },
    {
        "title": "\u041f\u043e\u0432\u0442\u043e\u0440\u0435\u043d\u0438\u0435 + \u0438\u0433\u0440\u0430",
        "grade_band": "5-8",
        "topic": "",
        "summary": "\u041f\u043e\u0432\u0442\u043e\u0440\u0435\u043d\u0438\u0435 \u043f\u0440\u043e\u0439\u0434\u0435\u043d\u043d\u043e\u0433\u043e \u0441 \u044d\u043b\u0435\u043c\u0435\u043d\u0442\u0430\u043c\u0438 \u043a\u0432\u0438\u0437\u0430-\u0438\u0433\u0440\u044b.",
        "scenes": [
            _scene("\u041f\u043e\u0432\u0442\u043e\u0440\u0435\u043d\u0438\u0435", [
                _text_node("g1-1", X_LEFT, _y(0), "\u270f\ufe0f \u041e\u0441\u043d\u043e\u0432\u043d\u044b\u0435 \u0442\u0435\u0440\u043c\u0438\u043d\u044b \u0438 \u0444\u043e\u0440\u043c\u0443\u043b\u044b", "heading", "plain", "lg"),
                _text_node("g1-2", X_LEFT, _y(1), "\u270f\ufe0f \u0412\u043e\u043f\u0440\u043e\u0441\u044b \u0434\u043b\u044f \u0441\u0430\u043c\u043e\u043f\u0440\u043e\u0432\u0435\u0440\u043a\u0438", "paragraph", "info", "md"),
            ]),
            _scene("\u041a\u0432\u0438\u0437", [
                _text_node("g2-1", X_LEFT, _y(0), "\u270f\ufe0f \u0412\u043e\u043f\u0440\u043e\u0441\u044b \u043a\u0432\u0438\u0437\u0430 (\u0432\u0441\u0442\u0430\u0432\u044c\u0442\u0435 \u0437\u0430\u0434\u0430\u0447\u0438 \u0438\u0437 \u0431\u0430\u043d\u043a\u0430)", "heading", "success", "lg"),
                _task_slot_node("g2-slot", X_RIGHT, _y(0)),
                _task_slot_node("g2-slot2", X_RIGHT, _y(1)),
                _task_slot_node("g2-slot3", X_RIGHT, _y(2)),
            ]),
            _scene("\u0418\u0442\u043e\u0433\u0438", [
                _text_node("g3-1", X_LEFT, _y(0), "\u270f\ufe0f \u041f\u043e\u0434\u0432\u0435\u0434\u0438\u0442\u0435 \u0438\u0442\u043e\u0433\u0438, \u043e\u0431\u0441\u0443\u0434\u0438\u0442\u0435 \u0440\u0435\u0437\u0443\u043b\u044c\u0442\u0430\u0442\u044b", "heading", "plain", "lg"),
            ]),
        ],
    },
    {
        "title": "\u041d\u043e\u0432\u0430\u044f \u0442\u0435\u043c\u0430 \u043f\u043e \u0443\u0447\u0435\u0431\u043d\u0438\u043a\u0443",
        "grade_band": "5-9",
        "topic": "",
        "summary": "\u0422\u0438\u0442\u0443\u043b, \u0442\u0435\u043e\u0440\u0438\u044f \u0438\u0437 \u0443\u0447\u0435\u0431\u043d\u0438\u043a\u0430, \u0432\u043e\u043f\u0440\u043e\u0441\u044b \u0438 \u0437\u0430\u043a\u0440\u0435\u043f\u043b\u0435\u043d\u0438\u0435.",
        "scenes": [
            _scene("\u0422\u0438\u0442\u0443\u043b", [
                _text_node("n1-1", X_LEFT, _y(0), "\u270f\ufe0f \u041d\u0430\u0437\u0432\u0430\u043d\u0438\u0435 \u0442\u0435\u043c\u044b", "heading", "plain", "lg", 800),
                _text_node("n1-2", X_LEFT, _y(1), "\u270f\ufe0f \u0426\u0435\u043b\u0438 \u0443\u0440\u043e\u043a\u0430: \u0447\u0442\u043e \u0443\u0437\u043d\u0430\u0435\u043c, \u0447\u0435\u043c\u0443 \u043d\u0430\u0443\u0447\u0438\u043c\u0441\u044f", "paragraph", "info", "md"),
            ]),
            _scene("\u0422\u0435\u043e\u0440\u0438\u044f", [
                _text_node("n2-1", X_LEFT, _y(0), "\u270f\ufe0f \u041e\u0441\u043d\u043e\u0432\u043d\u043e\u0439 \u0442\u0435\u043a\u0441\u0442 \u0438\u0437 \u0443\u0447\u0435\u0431\u043d\u0438\u043a\u0430 (\u00a7N)", "heading", "plain", "lg"),
                _text_node("n2-2", X_LEFT, _y(1), "\u270f\ufe0f \u041a\u043b\u044e\u0447\u0435\u0432\u044b\u0435 \u043e\u043f\u0440\u0435\u0434\u0435\u043b\u0435\u043d\u0438\u044f", "paragraph", "info", "md"),
                _text_node("n2-3", X_LEFT, _y(2), "\u270f\ufe0f \u041f\u0440\u0438\u043c\u0435\u0440 / \u0438\u043b\u043b\u044e\u0441\u0442\u0440\u0430\u0446\u0438\u044f", "paragraph", "plain", "md"),
            ]),
            _scene("\u0412\u043e\u043f\u0440\u043e\u0441\u044b", [
                _text_node("n3-1", X_LEFT, _y(0), "\u270f\ufe0f \u0412\u043e\u043f\u0440\u043e\u0441\u044b \u043a \u0442\u0435\u043a\u0441\u0442\u0443 \u0443\u0447\u0435\u0431\u043d\u0438\u043a\u0430", "heading", "plain", "lg"),
                _task_slot_node("n3-slot", X_RIGHT, _y(0)),
                _task_slot_node("n3-slot2", X_RIGHT, _y(1)),
            ]),
            _scene("\u0417\u0430\u043a\u0440\u0435\u043f\u043b\u0435\u043d\u0438\u0435", [
                _text_node("n4-1", X_LEFT, _y(0), "\u270f\ufe0f \u0417\u0430\u0434\u0430\u043d\u0438\u044f \u0434\u043b\u044f \u0437\u0430\u043a\u0440\u0435\u043f\u043b\u0435\u043d\u0438\u044f", "heading", "success", "lg"),
                _task_slot_node("n4-slot", X_RIGHT, _y(0)),
                _task_slot_node("n4-slot2", X_RIGHT, _y(1)),
            ]),
        ],
    },
    {
        "title": "\u0421\u0430\u043c\u043e\u0441\u0442\u043e\u044f\u0442\u0435\u043b\u044c\u043d\u0430\u044f \u0440\u0430\u0431\u043e\u0442\u0430",
        "grade_band": "7-11",
        "topic": "",
        "summary": "\u0418\u043d\u0441\u0442\u0440\u0443\u043a\u0442\u0430\u0436, \u0434\u0432\u0435 \u0441\u0446\u0435\u043d\u044b \u0437\u0430\u0434\u0430\u0447 \u0438 \u0440\u0435\u0444\u043b\u0435\u043a\u0441\u0438\u044f.",
        "scenes": [
            _scene("\u0418\u043d\u0441\u0442\u0440\u0443\u043a\u0442\u0430\u0436", [
                _text_node("s1-1", X_LEFT, _y(0), "\u270f\ufe0f \u0418\u043d\u0441\u0442\u0440\u0443\u043a\u0446\u0438\u044f: \u0432\u0440\u0435\u043c\u044f, \u043a\u0440\u0438\u0442\u0435\u0440\u0438\u0438, \u043f\u0440\u0430\u0432\u0438\u043b\u0430", "heading", "warning", "lg"),
                _text_node("s1-2", X_LEFT, _y(1), "\u270f\ufe0f \u041c\u043e\u0436\u043d\u043e \u043f\u043e\u043b\u044c\u0437\u043e\u0432\u0430\u0442\u044c\u0441\u044f \u2026 / \u041d\u0435\u043b\u044c\u0437\u044f \u2026", "paragraph", "plain", "md"),
            ]),
            _scene("\u0417\u0430\u0434\u0430\u043d\u0438\u044f \u2014 \u0447\u0430\u0441\u0442\u044c 1", [
                _text_node("s2-1", X_LEFT, _y(0), "\u270f\ufe0f \u0411\u0430\u0437\u043e\u0432\u044b\u0439 \u0443\u0440\u043e\u0432\u0435\u043d\u044c", "heading", "plain", "lg"),
                _task_slot_node("s2-slot", X_RIGHT, _y(0)),
                _task_slot_node("s2-slot2", X_RIGHT, _y(1)),
            ]),
            _scene("\u0417\u0430\u0434\u0430\u043d\u0438\u044f \u2014 \u0447\u0430\u0441\u0442\u044c 2", [
                _text_node("s3-1", X_LEFT, _y(0), "\u270f\ufe0f \u041f\u0440\u043e\u0434\u0432\u0438\u043d\u0443\u0442\u044b\u0439 \u0443\u0440\u043e\u0432\u0435\u043d\u044c", "heading", "info", "lg"),
                _task_slot_node("s3-slot", X_RIGHT, _y(0)),
                _task_slot_node("s3-slot2", X_RIGHT, _y(1)),
            ]),
            _scene("\u0420\u0435\u0444\u043b\u0435\u043a\u0441\u0438\u044f", [
                _text_node("s4-1", X_LEFT, _y(0), "\u270f\ufe0f \u0427\u0442\u043e \u043f\u043e\u043b\u0443\u0447\u0438\u043b\u043e\u0441\u044c? \u0427\u0442\u043e \u0431\u044b\u043b\u043e \u0442\u0440\u0443\u0434\u043d\u043e?", "heading", "success", "lg"),
            ]),
        ],
    },
    {
        "title": "\u041f\u0440\u0430\u043a\u0442\u0438\u043a\u0443\u043c \u0437\u0430 \u043a\u043e\u043c\u043f\u044c\u044e\u0442\u0435\u0440\u043e\u043c",
        "grade_band": "7-11",
        "topic": "",
        "summary": "\u0418\u043d\u0441\u0442\u0440\u0443\u043a\u0442\u0430\u0436, \u0437\u0430\u0434\u0430\u043d\u0438\u0435, \u043a\u043e\u0434 / \u0441\u043a\u0440\u0438\u043d\u0448\u043e\u0442\u044b, \u0438\u0442\u043e\u0433.",
        "scenes": [
            _scene("\u0418\u043d\u0441\u0442\u0440\u0443\u043a\u0442\u0430\u0436", [
                _text_node("p1-1", X_LEFT, _y(0), "\u270f\ufe0f \u0426\u0435\u043b\u044c \u043f\u0440\u0430\u043a\u0442\u0438\u043a\u0443\u043c\u0430: \u0447\u0442\u043e \u0434\u0435\u043b\u0430\u0435\u043c", "heading", "plain", "lg"),
                _text_node("p1-2", X_LEFT, _y(1), "\u270f\ufe0f \u041f\u043e\u0440\u044f\u0434\u043e\u043a \u0434\u0435\u0439\u0441\u0442\u0432\u0438\u0439 \u0448\u0430\u0433 \u0437\u0430 \u0448\u0430\u0433\u043e\u043c", "paragraph", "info", "md"),
            ]),
            _scene("\u0417\u0430\u0434\u0430\u043d\u0438\u0435", [
                _text_node("p2-1", X_LEFT, _y(0), "\u270f\ufe0f \u041e\u043f\u0438\u0441\u0430\u043d\u0438\u0435 \u0437\u0430\u0434\u0430\u043d\u0438\u044f", "heading", "plain", "lg"),
                _text_node("p2-2", X_LEFT, _y(1), "\u270f\ufe0f \u041a\u043e\u0434-\u0437\u0430\u0433\u043e\u0442\u043e\u0432\u043a\u0430 / \u0438\u043d\u0441\u0442\u0440\u0443\u043a\u0446\u0438\u044f", "paragraph", "plain", "md", 800),
            ]),
            _scene("\u041a\u043e\u0434 / \u0441\u043a\u0440\u0438\u043d\u0448\u043e\u0442\u044b", [
                _text_node("p3-1", X_LEFT, _y(0), "\u270f\ufe0f \u0412\u0441\u0442\u0430\u0432\u044c\u0442\u0435 \u0441\u043a\u0440\u0438\u043d\u0448\u043e\u0442\u044b / \u0440\u0435\u0437\u0443\u043b\u044c\u0442\u0430\u0442\u044b", "heading", "plain", "lg"),
            ]),
            _scene("\u0418\u0442\u043e\u0433", [
                _text_node("p4-1", X_LEFT, _y(0), "\u270f\ufe0f \u041f\u043e\u0434\u0432\u0435\u0434\u0438\u0442\u0435 \u0438\u0442\u043e\u0433\u0438: \u0447\u0442\u043e \u043f\u043e\u043b\u0443\u0447\u0438\u043b\u043e\u0441\u044c", "heading", "success", "lg"),
            ]),
        ],
    },
]


def _ensure_gallery_teacher(db) -> Teacher:
    teacher = db.query(Teacher).filter(Teacher.name == GALLERY_TEACHER_NAME).first()
    if teacher:
        return teacher
    pw_hash, pw_salt = hash_secret(secrets.token_urlsafe(32))
    teacher = Teacher(
        name=GALLERY_TEACHER_NAME,
        password_hash=pw_hash,
        password_salt=pw_salt,
        is_admin=False,
    )
    db.add(teacher)
    db.flush()
    return teacher


def seed_lesson_templates() -> None:
    db = SessionLocal()
    try:
        gallery_teacher = _ensure_gallery_teacher(db)

        for tpl in TEMPLATES:
            existing = (
                db.query(Lesson)
                .filter(
                    Lesson.title == tpl["title"],
                    Lesson.teacher_id == gallery_teacher.id,
                )
                .first()
            )
            if existing:
                continue

            blueprint = {
                "title": tpl["title"],
                "teacher_id": gallery_teacher.id,
                "grade_band": tpl["grade_band"],
                "topic": tpl["topic"],
                "summary": tpl["summary"],
                "status": "published",
                "is_template": True,
                "scenes": [
                    {
                        "title": scene["title"],
                        "scene_type": scene.get("scene_type", "board"),
                        "order_index": idx,
                        "layout": scene.get("layout", {}),
                        "widgets": scene.get("widgets", []),
                    }
                    for idx, scene in enumerate(tpl["scenes"])
                ],
            }
            lesson = create_lesson_from_blueprint(db, blueprint)
            lesson.is_gallery_template = True

        db.commit()
        print(f"[seed_lesson_templates] {len(TEMPLATES)} lesson templates processed.")
    finally:
        db.close()


if __name__ == "__main__":
    seed_lesson_templates()
