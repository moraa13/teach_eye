# server/export_socratic_xlsx.py
# CLI: python -m server.export_socratic_xlsx --out socratic_replies.xlsx

from __future__ import annotations

import argparse
import sys
from pathlib import Path

# Add project root to path
sys.path.insert(0, str(Path(__file__).parent.parent))

from shared.socratic_bank import SOCRATIC, count_words

import openpyxl
from openpyxl.styles import Font, Alignment, PatternFill


def export_socratic_xlsx(out_path: str) -> None:
    """Export all Socratic replies to an .xlsx file for review and DB import."""
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Socratic Replies"

    # Header
    headers = ["label_key", "variant_idx", "text", "trigger_condition", "oge_task_number", "word_count", "status"]
    ws.append(headers)
    for cell in ws[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill(start_color="366092", end_color="366092", fill_type="solid")
        cell.alignment = Alignment(horizontal="center")

    # Data rows
    for key, replies in sorted(SOCRATIC.items()):
        # Determine trigger and task number from key
        if key.startswith("task."):
            parts = key.split(".")
            if len(parts) >= 3:
                task_num = parts[-1] if parts[-1].isdigit() else ""
                event_type = ".".join(parts[1:-1])
                trigger = event_type
            else:
                task_num = ""
                trigger = key
        elif key.startswith("streak"):
            task_num = ""
            trigger = key
        else:
            task_num = ""
            trigger = key

        for idx, text in enumerate(replies, start=1):
            ws.append([
                key,
                idx,
                text,
                trigger,
                int(task_num) if task_num.isdigit() else None,
                count_words(text),
                "draft",
            ])

    # Adjust column widths
    ws.column_dimensions["A"].width = 25
    ws.column_dimensions["B"].width = 12
    ws.column_dimensions["C"].width = 60
    ws.column_dimensions["D"].width = 20
    ws.column_dimensions["E"].width = 15
    ws.column_dimensions["F"].width = 12
    ws.column_dimensions["G"].width = 12

    # Freeze header
    ws.freeze_panes = "A2"

    wb.save(out_path)
    total = sum(len(v) for v in SOCRATIC.values())
    print(f"Записано {total} строк в {out_path}")


def main() -> None:
    parser = argparse.ArgumentParser(description="Export Socratic replies to Excel")
    parser.add_argument("--out", default="socratic_replies.xlsx", help="Output file path")
    args = parser.parse_args()
    export_socratic_xlsx(args.out)


if __name__ == "__main__":
    main()
