from shared.phrase_bank import (
    feedback_event,
    load,
    pick,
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
