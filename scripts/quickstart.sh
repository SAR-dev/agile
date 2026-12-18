#!/usr/bin/env bash
# From a fresh clone (or an extracted /deploy bundle) to a local app you can sign in to.
# Needs only Docker (Compose v2): the image is built from a checkout by default,
# or pulled when APP_IMAGE names a published image (see scripts/dev-up.sh).
#
# scripts/dev-up.sh builds and starts the stack, but a new database is empty: there
# are no tables (the app never migrates itself) and nobody to sign in as. This wrapper
# adds those two steps with what the image already ships (migrate.js, cli.js).
# Safe to re-run: migrations are idempotent and the first workspace is created once.
#
# QUICKSTART_EMAIL overrides the owner address (Mailpit accepts any address). The default
# differs from the demo-data users (owner@example.test) so `pnpm seed` (the demo profile) can still run later.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

OWNER_EMAIL="${QUICKSTART_EMAIL:-you@example.test}"
# --env-file so APP_IMAGE (written into .env.production by dev-up.sh) also
# resolves when re-running without APP_IMAGE exported in the shell.
COMPOSE=(docker compose --env-file .env.production -f docker/docker-compose.yml -f docker/dev-host-ports.yml --profile dev)

bash scripts/dev-up.sh

echo "Applying migrations..."
"${COMPOSE[@]}" run --rm -T app node migrate.js

# `run` starts postgres first and waits for its healthcheck (depends_on: service_healthy).
workspaces="$("${COMPOSE[@]}" exec -T postgres sh -c 'psql -U "${POSTGRES_USER:-postgres}" -d "${POSTGRES_DB:-app}" -tAc "SELECT count(*) FROM workspaces"' | tr -d '[:space:]')"
if [ "$workspaces" = "0" ]; then
  echo "Creating the first workspace for ${OWNER_EMAIL}..."
  "${COMPOSE[@]}" run --rm -T app node cli.js create-workspace \
    --name "My Workspace" --owner-email "$OWNER_EMAIL" --owner-name "Owner"
else
  echo "A workspace already exists; leaving it as it is."
fi

cat <<MSG

Ready.
  App:      http://localhost:4000/login  (sign in as ${OWNER_EMAIL})
  Sign-in code: read it in Mailpit at http://localhost:11125
Stop with: ${COMPOSE[*]} down
MSG
