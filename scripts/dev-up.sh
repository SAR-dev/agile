#!/usr/bin/env bash
# Bring up the local Compose stack with Mailpit. Only writes files that do not exist.
#
# Image selection: $APP_IMAGE wins, then an existing .env.production, then the
# local build default jira-wiki:dev. The default (or an explicit
# APP_IMAGE=jira-wiki:dev) builds from this checkout via
# docker/docker-compose.build.yml; any other image is used as-is and pulled
# first when it looks like a registry reference (contains a "/"), which is what
# makes the extracted /deploy bundle work without a checkout.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

mkdir -p secrets
if [ ! -f secrets/pg_password ]; then
  printf 'dev\n' > secrets/pg_password
  echo "Created secrets/pg_password with a development-only value"
fi

IMAGE="${APP_IMAGE:-}"
if [ -z "$IMAGE" ] && [ -f .env.production ]; then
  IMAGE="$(grep '^APP_IMAGE=' .env.production | tail -n 1 | cut -d= -f2- || true)"
fi
IMAGE="${IMAGE:-jira-wiki:dev}"

if [ ! -f .env.production ]; then
  sed \
    -e 's|@localhost:55432/|@postgres:5432/|g' \
    -e 's|^SMTP_HOST=localhost|SMTP_HOST=mailpit|' \
    -e 's|^SMTP_PORT=11025|SMTP_PORT=1025|' \
    -e 's|^RUSTFS_ENDPOINT=http://localhost:9000|RUSTFS_ENDPOINT=http://rustfs:9000|' \
    .env.example > .env.production
  printf '\nAPP_IMAGE=%s\n' "$IMAGE" >> .env.production
  echo "Created .env.production from .env.example with Compose service hosts"
fi

# The dev-host-ports override publishes Postgres (55432) and RustFS (9000/9001)
# on the host so host-side tooling can reach them.
COMPOSE=(docker compose --env-file .env.production -f docker/docker-compose.yml -f docker/dev-host-ports.yml --profile dev)
if [ "$IMAGE" = "jira-wiki:dev" ]; then
  "${COMPOSE[@]}" -f docker/docker-compose.build.yml up -d --build
else
  case "$IMAGE" in
    */*) "${COMPOSE[@]}" pull app worker ;;
  esac
  "${COMPOSE[@]}" up -d
fi
echo "Stack is starting. Mailpit UI: http://localhost:11125"
