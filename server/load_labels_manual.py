# [VIBE-CONTEXT]
# Role: Load pre-written UI labels from JSON into the database — no API calls, no cost.
#        Use this when labels are hand-written (e.g., by an AI assistant or human editor)
#        and just need to be inserted into the ui_labels table.
# State: Session 22 — manual label loading as an alternative to generate_labels.py.
# Why: Sometimes you have the content already and don't want to spend API credits.
#      This script reads a JSON file and inserts directly into the DB.
#
# Usage:
#   python -m server.load_labels_manual labels_manual.json --dry-run  # show what would load
#   python -m server.load_labels_manual labels_manual.json             # load into DB
#   python -m server.load_labels_manual labels_manual.json --force     # replace existing

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from server.models import SessionLocal, UiLabel


def load_labels(json_path: str, force: bool = False, dry_run: bool = False) -> int:
    """Load labels from JSON file into ui_labels table.

    JSON format: { "label_key": ["variant0", "variant1", ...], ... }
    Each key gets variants with variant_idx 0..N-1, status="active".

    Returns number of labels loaded.
    """
    path = Path(json_path)
    if not path.exists():
        print(f"File not found: {json_path}")
        return 0

    with open(path, "r", encoding="utf-8") as f:
        data = json.load(f)

    if not isinstance(data, dict):
        print("JSON must be an object: { \"key\": [\"variant0\", ...], ... }")
        return 0

    total = sum(len(variants) for variants in data.values() if isinstance(variants, list))

    if dry_run:
        print(f"[dry-run] Would load {len(data)} keys, {total} variants total.")
        for key, variants in list(data.items())[:5]:
            if isinstance(variants, list):
                print(f"  {key}: {len(variants)} variants")
        if len(data) > 5:
            print(f"  … and {len(data) - 5} more keys")
        return 0

    db = SessionLocal()
    try:
        loaded = 0
        for key, variants in data.items():
            if not isinstance(variants, list):
                print(f"  [skip] {key}: not a list")
                continue

            # If not force, skip keys that already have active variants.
            if not force:
                existing = db.query(UiLabel).filter(
                    UiLabel.label_key == key,
                    UiLabel.status == "active",
                ).first()
                if existing:
                    print(f"  [skip] {key}: already has active variants (use --force to replace)")
                    continue

            # If force, delete existing active variants for this key.
            if force:
                db.query(UiLabel).filter(
                    UiLabel.label_key == key,
                    UiLabel.status == "active",
                ).delete()

            # Insert new variants.
            for idx, text in enumerate(variants):
                label = UiLabel(
                    label_key=key,
                    variant_idx=idx,
                    text=text,
                    status="active",
                    model="manual",
                )
                db.add(label)
                loaded += 1

            print(f"  ✓ {key}: {len(variants)} variants")

        db.commit()
        print(f"\nLoaded {loaded} variants for {len(data)} keys.")
        return loaded
    except Exception as e:
        db.rollback()
        print(f"Error: {e}")
        return 0
    finally:
        db.close()


def main() -> None:
    ap = argparse.ArgumentParser(description="Load pre-written UI labels from JSON into DB.")
    ap.add_argument("json_file", help="Path to JSON file with labels")
    ap.add_argument("--force", action="store_true", help="Replace existing active variants")
    ap.add_argument("--dry-run", action="store_true", help="Show what would load, no DB changes")
    args = ap.parse_args()

    count = load_labels(args.json_file, force=args.force, dry_run=args.dry_run)
    sys.exit(0 if count > 0 or args.dry_run else 1)


if __name__ == "__main__":
    sys.exit(main())
