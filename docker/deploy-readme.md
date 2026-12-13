# Deployment files

These files shipped inside the published app image (under `/deploy`), so this
install never needs a source checkout:

- `docker/docker-compose.yml` — the stack (app, worker, Caddy, Postgres, RustFS)
- `docker/Caddyfile` — HTTPS and security headers, mounted into Caddy
- `.env.example` — copy to `.env.production` and fill in real values
- `scripts/` — `quickstart.sh` / `dev-up.sh` (local trial), `backup.sh`,
  `backup-rustfs.sh`, `restore.sh` (operations)

## First server install

Replace `<release-tag>` with the pinned tag you pulled (never `:latest` here):

```bash
cp .env.example .env.production   # set APP_IMAGE=ghcr.io/sar-dev/agile:<release-tag>, plus secrets, DOMAIN, SMTP and storage values
mkdir -p secrets
printf '%s\n' "$(openssl rand -hex 32)" > secrets/pg_password
chmod 600 .env.production secrets/pg_password

COMPOSE="docker compose --env-file .env.production -f docker/docker-compose.yml"
$COMPOSE up -d postgres rustfs
$COMPOSE run --rm app node migrate.js
$COMPOSE run --rm app node cli.js create-workspace \
  --name "My Workspace" --owner-email you@example.com --owner-name "Your Name"
$COMPOSE up -d app worker caddy
```

The full guide (environment variables, backups, rollback, troubleshooting) is
served by the app itself at `/docs/docker` once it is running.

## Local trial without a checkout

```bash
APP_IMAGE=ghcr.io/sar-dev/agile:latest bash scripts/quickstart.sh
```

This starts the same stack with a local mail catcher, applies the migrations
and creates a first workspace.
