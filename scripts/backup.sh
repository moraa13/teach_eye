#!/usr/bin/env bash
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:-/backups}"
CONTAINER="${DB_CONTAINER:-teacheye-db}"
DB_USER="${DB_USER:-teacheye}"
DB_NAME="${DB_NAME:-teacheye}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"

mkdir -p "$BACKUP_DIR"

TIMESTAMP=$(date +%F_%H%M%S)
BACKUP_FILE="$BACKUP_DIR/teacheye-$TIMESTAMP.sql.gz"

echo "[$(date)] Starting backup..."
docker exec "$CONTAINER" pg_dump -U "$DB_USER" "$DB_NAME" | gzip > "$BACKUP_FILE"
echo "[$(date)] Backup saved: $BACKUP_FILE ($(du -h "$BACKUP_FILE" | cut -f1))"

echo "[$(date)] Rotating backups older than $RETENTION_DAYS days..."
find "$BACKUP_DIR" -name "teacheye-*.sql.gz" -mtime +"$RETENTION_DAYS" -delete

echo "[$(date)] Done. Current backups:"
ls -lh "$BACKUP_DIR"/teacheye-*.sql.gz 2>/dev/null || echo "  (none)"
