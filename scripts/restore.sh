#!/usr/bin/env bash
# Restore a pg_dump backup. By default writes to a new scratch database.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE_FILE="$ROOT/docker/docker-compose.yml"
FILE=""
REPLACE=false
PG_USER="${POSTGRES_USER:-postgres}"
APP_DB="${POSTGRES_DB:-app}"

usage() {
  echo "Usage: scripts/restore.sh <backup.dump> [--replace]"
  echo "  Without --replace the dump is restored into a new scratch database."
  echo "  --replace drops and recreates the app database (requires confirmation)."
}

while [ "$#" -gt 0 ]; do
  case "$1" in
    --replace) REPLACE=true; shift ;;
    -h|--help) usage; exit 0 ;;
    -*) echo "Unknown argument: $1" >&2; usage >&2; exit 2 ;;
    *) if [ -n "$FILE" ]; then echo "Only one backup file is allowed" >&2; exit 2; fi; FILE="$1"; shift ;;
  esac
done

if [ -z "$FILE" ] || [ ! -f "$FILE" ]; then
  echo "Backup file not found" >&2
  usage >&2
  exit 2
fi

if [ "$REPLACE" = false ]; then
  DB="app_restore_$(date -u +%Y%m%dT%H%M%S)"
  docker compose -f "$COMPOSE_FILE" exec -T postgres psql -U "$PG_USER" -d postgres -c "CREATE DATABASE \"$DB\""
  docker compose -f "$COMPOSE_FILE" exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" --no-owner --no-privileges -d "$1"' sh "$DB" < "$FILE"
  echo "Restored into scratch database $DB. Point a test instance at it to verify before any switch."
  exit 0
fi

echo "WARNING: this will DROP and recreate the app database and restart app/worker."
read -r -p "Type 'replace' to continue: " CONFIRM
if [ "$CONFIRM" != "replace" ]; then
  echo "Aborted"
  exit 1
fi

docker compose -f "$COMPOSE_FILE" stop app worker
docker compose -f "$COMPOSE_FILE" exec -T postgres psql -U "$PG_USER" -d postgres -c "DROP DATABASE IF EXISTS \"$APP_DB\""
docker compose -f "$COMPOSE_FILE" exec -T postgres psql -U "$PG_USER" -d postgres -c "CREATE DATABASE \"$APP_DB\""
docker compose -f "$COMPOSE_FILE" exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" --no-owner --no-privileges -d "$1"' sh "$APP_DB" < "$FILE"
docker compose -f "$COMPOSE_FILE" start app worker
echo "Restore into app complete. Run migrations and the health check before serving traffic."
