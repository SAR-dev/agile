#!/usr/bin/env bash
# Run development, local-build and production stacks side by side on one machine.
#   scripts/stack.sh <dev|local|prod> <up|down|logs|ps|init EMAIL|...>
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

MODE="${1:-}"; CMD="${2:-}"
case "$MODE" in
  dev)   ENVF=.env;              PROJECT=jira-wiki-dev;   SECRET=pg_password_dev ;;
  local) ENVF=.env.docker-local; PROJECT=jira-wiki-local; SECRET=pg_password_local ;;
  prod)  ENVF=.env.production;   PROJECT=jira-wiki;       SECRET=pg_password ;;
  *) echo "Usage: $0 <dev|local|prod> <up|down|logs|ps|init EMAIL>" >&2; exit 2 ;;
esac
[ -n "$CMD" ] || { echo "Missing command" >&2; exit 2; }
shift 2

rand() { openssl rand -hex 32; }
setv() { # KEY VALUE: replace or append in $ENVF
  grep -v "^$1=" "$ENVF" > "$ENVF.tmp" || true
  printf '%s=%s\n' "$1" "$2" >> "$ENVF.tmp"; mv "$ENVF.tmp" "$ENVF"
}

mkdir -p secrets
if [ ! -f "secrets/$SECRET" ]; then
  if [ "$MODE" = prod ]; then rand > "secrets/$SECRET"; else echo dev > "secrets/$SECRET"; fi
fi

# Env files are created once and never overwritten afterwards.
if [ ! -f "$ENVF" ]; then
  cp .env.example "$ENVF"
  setv COMPOSE_PROJECT_NAME "$PROJECT"
  setv ENV_FILE "../$ENVF"
  setv PG_SECRET_FILE "../secrets/$SECRET"
  if [ "$MODE" != dev ]; then
    PW="$(cat "secrets/$SECRET")"
    setv DATABASE_URL "postgres://postgres:$PW@postgres:5432/app"
    setv RUSTFS_ENDPOINT http://rustfs:9000
    setv SMTP_HOST mailpit
    setv SMTP_PORT 1025
  fi
  case "$MODE" in
    local)
      setv APP_IMAGE jira-wiki:local
      setv APP_PORT 4100
      setv APP_URL http://127.0.0.1:4100
      setv RUSTFS_PORT 9100
      setv RUSTFS_PUBLIC_ENDPOINT http://localhost:9100
      setv MAILPIT_SMTP_PORT 11026
      setv MAILPIT_UI_PORT 11126
      setv DIAGRAMS_PORT 8181
      setv BUGSINK_PORT 8100 ;;
    prod)
      setv APP_IMAGE jira-wiki:prod
      setv NODE_ENV production
      setv APP_PORT 4200
      setv APP_URL http://prod.localhost:4200
      setv RUSTFS_PORT 9200
      setv RUSTFS_PUBLIC_ENDPOINT http://localhost:9200
      setv DIAGRAMS_PORT 8281
      setv BUGSINK_PORT 8200
      for k in AUTH_SECRET TOTP_ENC_KEY AI_ENC_KEY JOB_SECRET RUSTFS_ACCESS_KEY RUSTFS_SECRET_KEY; do
        setv "$k" "$(rand)"
      done
      setv SMTP_HOST CHANGE_ME
      setv SMTP_PORT 587
      chmod 600 "$ENVF" ;;
  esac
  echo "Created $ENVF" >&2
fi

read -ra DC <<< "${COMPOSE_BIN:-docker compose}"
DC+=(-p "$PROJECT" --env-file "$ENVF" -f docker/docker-compose.yml)
case "$MODE" in
  dev)   DC+=(-f docker/dev-host-ports.yml --profile dev) ;;
  local) DC+=(-f docker/docker-compose.build.yml --profile dev) ;;
  prod)  if grep -q '^APP_IMAGE=jira-wiki:prod$' "$ENVF"; then DC+=(-f docker/docker-compose.build.yml); fi ;;
esac

case "$CMD" in
  up)
    if [ "$MODE" = dev ]; then
      "${DC[@]}" up -d --wait postgres rustfs mailpit
      echo "Next: node --env-file=.env migrate.js && pnpm dev"
    else
      if grep -q "^APP_IMAGE=jira-wiki:$MODE$" "$ENVF"; then "${DC[@]}" build app; fi
      "${DC[@]}" up -d --wait postgres rustfs
      "${DC[@]}" run --rm app node migrate.js
      "${DC[@]}" up -d
    fi ;;
  init)
    [ "$MODE" != dev ] || { echo "For dev use: pnpm seed (or node cli.js create-workspace)" >&2; exit 2; }
    "${DC[@]}" run --rm app node cli.js create-workspace --name "My Workspace" \
      --owner-email "${1:?owner email required}" --owner-name Owner ;;
  *) "${DC[@]}" "$CMD" "$@" ;;
esac
