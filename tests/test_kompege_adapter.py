"""Tests for the kompege.ru ingestion adapter and full ingest → commit pipeline."""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from server.ingestion.kompege_adapter import EGE_FAMILY_BY_NUMBER, KompegeAdapter
from server.ingestion.pipeline import commit_draft, ingest
from server.models import ExamTrack, Task


FIXTURE_PATH = Path(__file__).parent.parent / "data" / "raw" / "kompege" / "task_13" / "10095.json"


@pytest.fixture
def kompege_task_13(tmp_path: Path) -> Path:
    """Returns a path to a kompege task_13 JSON. Uses the real corpus fixture when present,
    falls back to a synthetic copy in tmp_path so the test runs in clean checkouts."""
    if FIXTURE_PATH.exists():
        return FIXTURE_PATH
    task_dir = tmp_path / "task_13"
    task_dir.mkdir()
    target = task_dir / "10095.json"
    target.write_text(json.dumps({
        "task_number": 13,
        "external_id": "10095",
        "label": "Демоверсия 2024",
        "difficulty": "Повышенный",
        "stem_html": "<p>Маска 255.255.255.240.</p>",
        "stem_text": "Сеть задана IP-адресом 192.168.32.160 и маской сети 255.255.255.240. "
                     "Сколько в этой сети IP-адресов, для которых сумма единиц в двоичной "
                     "записи IP-адреса чётна?",
        "answer": "8",
        "solution_html": "",
        "source_url": "https://kompege.ru/api/v1/task/number/13",
        "assets": [],
    }, ensure_ascii=False), encoding="utf-8")
    return target


def test_adapter_parses_single_file(kompege_task_13: Path):
    drafts = KompegeAdapter().parse(kompege_task_13)
    assert len(drafts) == 1
    d = drafts[0]
    assert d.exam_task_number == 13
    assert d.oge_task_number == 13  # backwards-compat alias still filled
    assert d.exam_track == "EGE"
    assert d.task_family == "ege-network-mask"
    assert d.canonical_answer == "8"
    assert d.verify_kind == "numeric"
    assert d.answer_format == "целое_число"
    assert d.difficulty == "medium"  # "Повышенный" → medium
    assert "192.168.32.160" in d.stem
    assert d.source_external_id == "10095"
    assert d.topic_slugs == ["ege-task-13"]
    assert d.payload["source_url"] == "https://kompege.ru/api/v1/task/number/13"
    assert d.title.startswith("ЕГЭ №13")
    assert d.warnings == []


def test_adapter_handles_directory(kompege_task_13: Path):
    """Passing a directory should pick up all *.json inside."""
    task_dir = kompege_task_13.parent
    drafts = KompegeAdapter().parse(task_dir)
    assert len(drafts) >= 1
    assert all(d.exam_task_number == 13 for d in drafts)


def test_adapter_warns_on_missing_answer(tmp_path: Path):
    target = tmp_path / "task_2" / "999.json"
    target.parent.mkdir()
    target.write_text(json.dumps({
        "task_number": 2,
        "external_id": "999",
        "stem_text": "stub",
        "answer": None,
    }, ensure_ascii=False), encoding="utf-8")
    [draft] = KompegeAdapter().parse(target)
    assert "empty_answer" in draft.warnings
    assert draft.task_family == "ege-truth-table"


def test_family_map_covers_all_27():
    assert set(EGE_FAMILY_BY_NUMBER.keys()) == set(range(1, 28))


def test_ingest_and_commit_end_to_end(db_session, kompege_task_13: Path):
    """Adapter → pipeline.ingest → commit_draft creates a real Task with EGE track linked."""
    db_session.add(ExamTrack(
        slug="ege", title="ЕГЭ", short_title="ЕГЭ",
        task_count=27, is_exam=True, sort_order=20,
    ))
    db_session.commit()

    drafts = ingest(KompegeAdapter(), [kompege_task_13], db_session)
    assert len(drafts) == 1
    draft = drafts[0]
    assert draft.status == "needs_review"
    assert draft.content_hash is not None

    task = commit_draft(draft, db_session)
    assert task.id is not None
    assert task.exam_task_number == 13
    assert task.oge_task_number == 13  # alias still populated
    assert task.canonical_answer == "8"
    assert task.task_source == "kompege"
    assert task.bank_status == "published"
    assert task.content_hash == draft.content_hash

    track = db_session.query(ExamTrack).filter_by(slug="ege").first()
    assert task.track_id == track.id


def test_ingest_deduplicates_on_rerun(db_session, kompege_task_13: Path):
    """Re-ingesting the same file should mark the second draft as duplicate, no new Task."""
    db_session.add(ExamTrack(
        slug="ege", title="ЕГЭ", short_title="ЕГЭ",
        task_count=27, is_exam=True, sort_order=20,
    ))
    db_session.commit()

    first = ingest(KompegeAdapter(), [kompege_task_13], db_session)
    commit_draft(first[0], db_session)

    second = ingest(KompegeAdapter(), [kompege_task_13], db_session)
    assert second[0].status == "duplicate"
    assert second[0].dup_of_task_id is not None

    assert db_session.query(Task).filter(Task.task_source == "kompege").count() == 1
