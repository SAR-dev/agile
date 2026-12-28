#!/usr/bin/env bash
# Reset the dev database and seed it from the Kaggle jira-dataset-public CSV.
#
#   scripts/reset-and-seed.sh
#
# What it does:
#   1. Uses the committed prepared dataset scripts/jira-dataset/import.csv
#      (1,000 normalized tickets). If that file is missing, it regenerates it:
#      downloads the raw Kaggle CSV into data/jira-dataset/ (gitignored) via
#      scripts/jira-dataset/download-dataset.py and runs normalize.ts.
#   2. DROPs and recreates the dev app database (after confirmation).
#   3. Applies migrations, seeds the base demo data (workspace "demo" +
#      login users) and the dataset's 12 people, and imports the 1,000 tickets
#      through the Jira importer (lib/import/cli.ts) as owner@example.test.
#
# Stop `pnpm dev` before running (or restart it afterwards): a running dev
# server keeps its connection pool open against the dropped database.
#
# See docs/runbook.md, "Resetting and seeding the dev database".
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

# Same Compose invocation as scripts/stack.sh dev (project, env file, port overlay).
read -ra DC <<< "${COMPOSE_BIN:-docker compose}"
DC+=(-p jira-wiki-dev --env-file .env -f docker/docker-compose.yml -f docker/dev-host-ports.yml --profile dev)
PG_USER="${POSTGRES_USER:-postgres}"
APP_DB="${POSTGRES_DB:-app}"
DATA_DIR="$ROOT/data/jira-dataset"
SRC_CSV="$DATA_DIR/GFG_FINAL.csv"
PREPARED_CSV="$ROOT/scripts/jira-dataset/import.csv"
WORKSPACE="demo"
SEED_USER="owner@example.test"

if [ ! -f .env ]; then
  echo ".env not found. Start the dev stack first: scripts/stack.sh dev up" >&2
  exit 1
fi

# 1. Prepared dataset present? Regenerate (download + normalize) when missing.
if [ ! -f "$PREPARED_CSV" ]; then
  echo "Prepared dataset not found at scripts/jira-dataset/import.csv — regenerating…"
  if [ ! -f "$SRC_CSV" ]; then
    if ! python scripts/jira-dataset/download-dataset.py; then
      echo "Download failed. Install kagglehub and retry:" >&2
      echo "  pip install kagglehub && python scripts/jira-dataset/download-dataset.py" >&2
      exit 1
    fi
  fi
  node --conditions=react-server --import tsx scripts/jira-dataset/normalize.ts
fi

# 2. Confirmation — this drops the dev database.
echo "WARNING: this will DROP and recreate the '$APP_DB' dev database."
echo "Stop 'pnpm dev' first (or restart it afterwards)."
read -r -p "Type 'reset' to continue: " CONFIRM
if [ "$CONFIRM" != "reset" ]; then
  echo "Aborted"
  exit 1
fi

# 3. Postgres up?
if [ -z "$("${DC[@]}" ps -q --status running postgres)" ]; then
  echo "Postgres is not running — starting the dev stack…"
  scripts/stack.sh dev up
fi

# 4. Drop & recreate, then migrate, seed base and people, and import.
"${DC[@]}" exec -T postgres psql -U "$PG_USER" -d postgres -c "DROP DATABASE IF EXISTS \"$APP_DB\""
"${DC[@]}" exec -T postgres psql -U "$PG_USER" -d postgres -c "CREATE DATABASE \"$APP_DB\""

node migrate.js
pnpm seed
node --conditions=react-server --import tsx scripts/jira-dataset/seed-people.ts
# The importer runs from the esbuild bundle (same import.js as the production
# image). Not `pnpm import` (pnpm's built-in subcommand shadows the package
# script) and not tsx + --conditions=react-server (the import graph loads
# next-intl's React hooks, which crash under the react-server condition).
pnpm import:build
node -r dotenv/config import.js --source jira \
  --input "$PREPARED_CSV" --workspace "$WORKSPACE" --user "$SEED_USER" \
  --create-users --report-dir "$DATA_DIR"

echo
echo "Done. Database '$APP_DB' rebuilt; workspace '$WORKSPACE' now holds the"
echo "dataset tickets (SRCTREEWIN) plus the demo seed data."
echo "Start the app (pnpm dev) and sign in as $SEED_USER."
echo "Import report: data/jira-dataset/import-report-*.json"
