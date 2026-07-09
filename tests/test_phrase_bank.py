import copy
import json

import pytest

from shared.phrase_bank import (
    feedback_event,
    load,
    pick,
    save,
    topic_key_for_oge_task,
    validate,
)


def test_oge_phrase_bank_is_valid():
    bank = load()
    assert len(bank["topics"]) == 16
    assert "method548_oge" in bank["voice_profiles"]
    assert "primary_soft" in bank["voice_profiles"]
    assert validate(bank) == []


def test_topic_lookup_and_stable_pick():
    topic_key = topic_key_for_oge_task(10)
    assert topic_key == "oge_10_base_conversion"

    first = pick(topic_key, "incorrect", seed="student-1:task-1:1")
    second = pick(topic_key, "incorrect", seed="student-1:task-1:1")

    assert first
    assert first == second


def test_common_fallback_for_unknown_topic():
    assert pick("missing-topic", "correct", seed=1)
    assert pick(None, "incorrect_repeat", seed=1)


def test_feedback_event_names():
    assert feedback_event(True, 1) == "correct"
    assert feedback_event(True, 2) == "correct_struggle"
    assert feedback_event(False, 1) == "incorrect"
    assert feedback_event(False, 2) == "incorrect_repeat"


def test_save_round_trips_valid_bank(tmp_path):
    bank = copy.deepcopy(load())
    target = tmp_path / "oge.json"

    save(bank, target)

    saved = json.loads(target.read_text(encoding="utf-8"))
    assert saved["topics"].keys() == bank["topics"].keys()


def test_save_rejects_invalid_bank(tmp_path):
    bank = copy.deepcopy(load())
    bank["topics"]["oge_10_base_conversion"]["correct"] = []

    with pytest.raises(ValueError):
        save(bank, tmp_path / "bad.json")


def test_teacher_phrase_bank_endpoint_requires_teacher(client, teacher_headers):
    assert client.get("/teacher/phrase-bank").status_code == 401

    response = client.get("/teacher/phrase-bank", headers=teacher_headers)

    assert response.status_code == 200
    assert len(response.json()["topics"]) == 16


def test_teacher_phrase_bank_rejects_invalid_payload(client, teacher_headers):
    response = client.put(
        "/teacher/phrase-bank",
        json={"bank": {"common": {}, "streaks": {}, "topics": {}}},
        headers=teacher_headers,
    )

    assert response.status_code == 400
