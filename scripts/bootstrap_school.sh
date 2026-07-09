#!/usr/bin/env bash
set -euo pipefail

echo "=== TeachEye: Bootstrap School ==="

echo "[1/5] Миграции БД..."
cd /app && python -m alembic upgrade head

echo "[2/5] Сид таксономии..."
python -m server.seed 2>/dev/null || echo "  (seed таксономии пропущен)"

echo "[3/5] Сид шаблонов ОГЭ..."
python -m server.seed_templates 2>/dev/null || echo "  (seed_templates пропущен)"

echo "[4/5] Сид галереи уроков..."
python -m server.seed_lesson_templates 2>/dev/null || echo "  (seed_lesson_templates пропущен)"

echo "[5/5] Сид материалов..."
python -m server.seed_materials 2>/dev/null || echo "  (seed_materials пропущен)"

echo "[6/6] Создание учителей..."
python -m server.seed_school --csv scripts/teachers.csv

echo
echo "=== Bootstrap завершён ==="
echo "Сервер доступен на http://<LAN_IP>:80"
