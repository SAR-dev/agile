#!/usr/bin/env bash
# Restore a pg_dump backup. By default writes to a new scratch database.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
COMPOSE_FILE="$ROOT/docker/docker-compose.yml"
# Load the deployment env when present so required Compose variables
# (RUSTFS_ACCESS_KEY/SECRET_KEY) resolve exactly as under dev-up.sh.
COMPOSE=(docker compose -f "$COMPOSE_FILE")
if [ -f "$ROOT/.env.production" ]; then
  COMPOSE+=(--env-file "$ROOT/.env.production")
fi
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
  DB="app_restore_$(date -u +%Y%m%dT%H%M%S)_$$"
  "${COMPOSE[@]}" exec -T postgres psql -U "$PG_USER" -d postgres -c "CREATE DATABASE \"$DB\""
  "${COMPOSE[@]}" exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" --no-owner --no-privileges -d "$1"' sh "$DB" < "$FILE"
  echo "Restored into scratch database $DB. Point a test instance at it to verify before any switch."
  exit 0
fi

echo "WARNING: this will DROP and recreate the app database and restart app/worker."
read -r -p "Type 'replace' to continue: " CONFIRM
if [ "$CONFIRM" != "replace" ]; then
  echo "Aborted"
  exit 1
fi

# Preflight BEFORE anything is stopped or dropped: a dump pg_restore cannot
# even list (truncated, corrupt, foreign format) must never reach the drop.
if ! "${COMPOSE[@]}" exec -T postgres sh -c 'pg_restore -l >/dev/null' < "$FILE"; then
  echo "Backup preflight failed (pg_restore cannot read $FILE); nothing was changed." >&2
  exit 1
fi

# From here on a failure must not leave the stack stopped: restart on exit.
SERVICES_STOPPED=false
restart_services() {
  if [ "$SERVICES_STOPPED" = true ]; then
    echo "Restore failed — restarting app/worker." >&2
    "${COMPOSE[@]}" start app worker || true
  fi
}
trap restart_services EXIT

"${COMPOSE[@]}" stop app worker
SERVICES_STOPPED=true
"${COMPOSE[@]}" exec -T postgres psql -U "$PG_USER" -d postgres -c "DROP DATABASE IF EXISTS \"$APP_DB\""
"${COMPOSE[@]}" exec -T postgres psql -U "$PG_USER" -d postgres -c "CREATE DATABASE \"$APP_DB\""
"${COMPOSE[@]}" exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" --no-owner --no-privileges -d "$1"' sh "$APP_DB" < "$FILE"
"${COMPOSE[@]}" start app worker
SERVICES_STOPPED=false
trap - EXIT
echo "Restore into app complete. Run migrations and the health check before serving traffic."
