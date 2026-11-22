#!/usr/bin/env bash
# Backup lógico do PostgreSQL do AgroGestor.
#
# Uso:
#   DATABASE_URL='postgres://...' ./scripts/backup-postgres.sh
#   BACKUP_DIR=/mnt/backup DATABASE_URL='...' ./scripts/backup-postgres.sh
#
# Agende no cron/systemd e teste a restauração periodicamente.
set -euo pipefail

: "${DATABASE_URL:?defina DATABASE_URL com a conexão do Postgres}"

dir="${BACKUP_DIR:-/var/backups/agrogestor}"
retention_days="${BACKUP_RETENTION_DAYS:-30}"
mkdir -p "$dir"

file="$dir/agrogestor-$(date +%Y%m%d-%H%M%S).dump"
pg_dump --format=custom --no-owner --no-privileges --file="$file" "$DATABASE_URL"

# Mantém somente os backups dentro da janela de retenção.
find "$dir" -name 'agrogestor-*.dump' -type f -mtime "+$retention_days" -delete

echo "Backup: $file"
