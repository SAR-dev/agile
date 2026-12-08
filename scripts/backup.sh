#!/usr/bin/env bash
# Back up the Postgres database to a directory outside the Docker volume.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE_FILE="$ROOT/docker/docker-compose.yml"
BACKUP_DIR="${BACKUP_DIR:-$ROOT/backups}"
PRUNE=false

usage() {
  echo "Usage: scripts/backup.sh [--prune]"
  echo "  --prune  delete local dumps older than 14 days (explicit destructive action)"
}

for arg in "$@"; do
  case "$arg" in
    --prune) PRUNE=true ;;
    -h|--help) usage; exit 0 ;;
    *) echo "Unknown argument: $arg" >&2; usage >&2; exit 2 ;;
  esac
done

mkdir -p "$BACKUP_DIR"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"
TMP="$BACKUP_DIR/.app-$STAMP.dump.part"
FILE="$BACKUP_DIR/app-$STAMP.dump"
trap 'rm -f "$TMP"' EXIT

docker compose -f "$COMPOSE_FILE" exec -T postgres \
  sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > "$TMP"
mv "$TMP" "$FILE"
trap - EXIT

echo "Backup written to $FILE"

if [ "$PRUNE" = true ]; then
  find "$BACKUP_DIR" -maxdepth 1 -type f -name 'app-*.dump' -mtime +14 -delete
  echo "Removed local dumps older than 14 days"
fi
