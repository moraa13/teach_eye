# [VIBE-CONTEXT]
# Role: DB bootstrap script for Teacher's Eye — creates all tables and seeds reference data.
# State: Session 19 — still no task content is seeded (teachers upload that), but the OGE topic
#        taxonomy IS seeded so the task bank has a usable tree out of the box.
# Why: The taxonomy is reference data, not user content; seeding it idempotently keeps the bank
#      structured while teachers fill the actual tasks at runtime via the ingestion pipeline.

"""
Usage (run once from the project root before starting the server):

    python -m server.seed

Safe to re-run — create_all and the taxonomy upsert are both idempotent.
"""

import json

from server.models import Base, SessionLocal, TaskTopic, engine
from shared import oge_taxonomy


def seed_taxonomy() -> int:
    """Upserts the provisional OGE topic tree by slug; returns the number of topics present.

    Idempotent: existing topics are updated in place (title/number/order/meta/parent), new ones
    inserted. TOPIC_TREE lists every parent before its children, so a single forward pass can
    resolve parent_slug → parent_id from the slug map it builds as it goes.
    """
    problems = oge_taxonomy.validate_tree()
    if problems:
        raise ValueError(f"oge_taxonomy is malformed: {problems}")

    db = SessionLocal()
    try:
        slug_to_id: dict[str, int] = {
            topic.slug: topic.id for topic in db.query(TaskTopic).all()
        }
        for item in oge_taxonomy.iter_topics():
            parent_slug = item.get("parent_slug")
            parent_id = slug_to_id.get(parent_slug) if parent_slug else None
            meta_json = json.dumps(item.get("meta", {}), ensure_ascii=False)

            topic = db.query(TaskTopic).filter(TaskTopic.slug == item["slug"]).first()
            if topic is None:
                topic = TaskTopic(slug=item["slug"])
                db.add(topic)
            topic.title = item["title"]
            topic.parent_id = parent_id
            topic.oge_task_number = item.get("oge_task_number")
            topic.sort_order = item.get("sort_order", 0)
            topic.meta_json = meta_json
            db.flush()  # assign id so children in this same pass can resolve the parent
            slug_to_id[topic.slug] = topic.id

        # Prune provisional topics that were removed/renamed in the taxonomy — but never delete a
        # topic that already has tasks linked to it (those need a manual re-home, not a silent drop).
        current_slugs = {item["slug"] for item in oge_taxonomy.iter_topics()}
        for stale in db.query(TaskTopic).filter(~TaskTopic.slug.in_(current_slugs)).all():
            if stale.task_links or stale.children:
                print(f"  [taxonomy] keeping stale topic '{stale.slug}' (has tasks/children — re-home manually)")
                continue
            db.delete(stale)

        db.commit()
        return db.query(TaskTopic).count()
    finally:
        db.close()


def seed() -> None:
    Base.metadata.create_all(bind=engine)
    count = seed_taxonomy()
    print(
        f"DB tables created (or already exist). Seeded OGE taxonomy: {count} topics. "
        "No tasks seeded — fill the bank via the ingestion pipeline."
    )


if __name__ == "__main__":
    seed()
