# server/export_teacher_report.py
# CLI: python -m server.export_teacher_report --out teacher_report.xlsx
# Generates a template for teacher to track student scores per OGE task (1-16).

from __future__ import annotations

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent.parent))

import openpyxl
from openpyxl.styles import Font, Alignment, PatternFill, Border, Side
from openpyxl.utils import get_column_letter


def export_teacher_report(out_path: str) -> None:
    """Create an Excel template for teacher to input student scores per OGE task."""
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = "Отчёт по ОГЭ"

    # Header row
    headers = ["ID", "Имя ученика", "Режим", "Общий балл"]
    for task_num in range(1, 17):
        headers.append(f"Задание {task_num}")
    headers.append("Попытки")
    headers.append("Время (мин)")

    ws.append(headers)
    for cell in ws[1]:
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = PatternFill(start_color="366092", end_color="366092", fill_type="solid")
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    # Add sample rows
    sample_data = [
        [1, "Иванов Иван", "урок", "=SUM(E1:T1)", 1, 1, 0, 1, 1, 0, 1, 1, 1, 0, 1, 1, 1, 1, 1, 0, 15, 12],
        [2, "Петрова Мария", "тест", "=SUM(E2:T2)", 1, 1, 1, 1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1, 1, 1, 1, 18],
    ]
    for row in sample_data:
        ws.append(row)

    # Style sample rows
    thin_border = Border(
        left=Side(style='thin'), right=Side(style='thin'),
        top=Side(style='thin'), bottom=Side(style='thin')
    )
    for row in ws.iter_rows(min_row=2, max_row=ws.max_row):
        for cell in row:
            cell.border = thin_border
            cell.alignment = Alignment(horizontal="center", vertical="center")

    # Adjust column widths
    ws.column_dimensions["A"].width = 8
    ws.column_dimensions["B"].width = 20
    ws.column_dimensions["C"].width = 12
    ws.column_dimensions["D"].width = 14
    for col in range(5, 21):  # E to T (tasks 1-16)
        ws.column_dimensions[get_column_letter(col)].width = 10
    ws.column_dimensions["U"].width = 12
    ws.column_dimensions["V"].width = 12

    # Add conditional formatting for task columns (1 = green, 0 = red)
    from openpyxl.formatting.rule import CellIsRule
    green_fill = PatternFill(start_color="C6EFCE", end_color="C6EFCE", fill_type="solid")
    red_fill = PatternFill(start_color="FFC7CE", end_color="FFC7CE", fill_type="solid")

    for col in range(5, 21):  # E to T
        col_letter = get_column_letter(col)
        ws.conditional_formatting.add(f"{col_letter}2:{col_letter}100", CellIsRule(operator="equal", formula=["1"], fill=green_fill))
        ws.conditional_formatting.add(f"{col_letter}2:{col_letter}100", CellIsRule(operator="equal", formula=["0"], fill=red_fill))

    # Add legend
    ws["A22"] = "Легенда:"
    ws["A22"].font = Font(bold=True)
    ws["A23"] = "1 — верно (зелёный)"
    ws["A23"].fill = green_fill
    ws["A24"] = "0 — неверно (красный)"
    ws["A24"].fill = red_fill
    ws["A25"] = "Режим: урок (есть подсказки) / тест (нет подсказок)"

    # Freeze header
    ws.freeze_panes = "E2"

    wb.save(out_path)
    print(f"Шаблон отчёта для учителя сохранён: {out_path}")
    print(f"Колонки: ID, Имя, Режим, Общий балл, Задания 1-16, Попытки, Время")


def main() -> None:
    parser = argparse.ArgumentParser(description="Export teacher report template")
    parser.add_argument("--out", default="teacher_report.xlsx", help="Output file path")
    args = parser.parse_args()
    export_teacher_report(args.out)


if __name__ == "__main__":
    main()
