#!/usr/bin/env bash
set -euo pipefail

if [ $# -lt 1 ]; then
  echo "Usage: $0 <backup-file.sql.gz>"
  echo "  Restores a TeachEye PostgreSQL backup into the running container."
  echo "  WARNING: This drops and recreates the database!"
  exit 1
fi

BACKUP_FILE="$1"
CONTAINER="${DB_CONTAINER:-teacheye-db}"
DB_USER="${DB_USER:-teacheye}"
DB_NAME="${DB_NAME:-teacheye}"

if [ ! -f "$BACKUP_FILE" ]; then
  echo "Error: File not found: $BACKUP_FILE"
  exit 1
fi

echo "WARNING: This will DROP and RECREATE the database '$DB_NAME'."
echo "Backup: $BACKUP_FILE"
read -p "Continue? [y/N] " confirm
if [ "$confirm" != "y" ] && [ "$confirm" != "Y" ]; then
  echo "Aborted."
  exit 0
fi

echo "[$(date)] Stopping backend..."
docker compose stop backend 2>/dev/null || true

echo "[$(date)] Dropping and recreating database..."
docker exec "$CONTAINER" psql -U "$DB_USER" -c "DROP DATABASE IF EXISTS \"$DB_NAME\";"
docker exec "$CONTAINER" psql -U "$DB_USER" -c "CREATE DATABASE \"$DB_NAME\";"

echo "[$(date)] Restoring from $BACKUP_FILE..."
gunzip -c "$BACKUP_FILE" | docker exec -i "$CONTAINER" psql -U "$DB_USER" "$DB_NAME"

echo "[$(date)] Starting backend (migrations will run automatically)..."
docker compose start backend

echo "[$(date)] Restore complete."
