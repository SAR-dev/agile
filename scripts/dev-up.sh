#!/usr/bin/env bash
# Bring up the local Compose stack with Mailpit. Only writes files that do not exist.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

mkdir -p secrets
if [ ! -f secrets/pg_password ]; then
  printf 'dev\n' > secrets/pg_password
  echo "Created secrets/pg_password with a development-only value"
fi

if [ ! -f .env.production ]; then
  sed \
    -e 's|@localhost:55432/|@postgres:5432/|g' \
    -e 's|^SMTP_HOST=localhost|SMTP_HOST=mailpit|' \
    -e 's|^SMTP_PORT=11025|SMTP_PORT=1025|' \
    -e 's|^RUSTFS_ENDPOINT=http://localhost:9000|RUSTFS_ENDPOINT=http://rustfs:9000|' \
    .env.example > .env.production
  printf '\nAPP_IMAGE=jira-wiki:dev\n' >> .env.production
  echo "Created .env.production from .env.example with Compose service hosts"
fi

# The dev-host-ports override publishes Postgres (55432) and RustFS (9000/9001)
# on the host so host-side tooling (tests, cli.js, pnpm dev) can reach them.
docker compose -f docker/docker-compose.yml -f docker/dev-host-ports.yml --profile dev up -d --build
echo "Stack is starting. Mailpit UI: http://localhost:11125"
