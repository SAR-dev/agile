# Deployment files

These files shipped inside the published app image (under `/deploy`), so this
install never needs a source checkout:

- `docker/docker-compose.yml` — the stack (app, worker, Postgres, RustFS)
- `docker/docker-compose.bluegreen.yml` — optional zero-downtime overlay (local proxy + two app slots)
- `docker/docker-compose.errors.yml` — optional self-hosted error tracker (Bugsink)
- `.env.example` — copy to `.env.production` and fill in real values
- `scripts/` — `quickstart.sh` / `dev-up.sh` (local trial), `backup.sh`,
  `backup-rustfs.sh`, `restore.sh`, `deploy-blue-green.sh` (operations)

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
$COMPOSE up -d app worker
```

The full guide (environment variables, backups, rollback, troubleshooting) is
served by the app itself as Markdown at `/docs/docker` once it is running.
For HTTPS with a Cloudflare Tunnel, see `/docs/cloudflare`.

## Zero-downtime app deploys (blue/green)

Layer `docker/docker-compose.bluegreen.yml` on the base stack and use
`scripts/deploy-blue-green.sh`. A local nginx proxy takes over `127.0.0.1:4000`,
so the HTTPS tunnel needs no changes and the edge's `X-Forwarded-For` is
preserved for `TRUST_PROXY=1`:

```bash
# Deploy a new image with no dropped requests:
APP_IMAGE=ghcr.io/sar-dev/agile:<new-tag> bash scripts/deploy-blue-green.sh
# Roll back with the previous image tag:
APP_IMAGE=ghcr.io/sar-dev/agile:<old-tag> bash scripts/deploy-blue-green.sh --rollback
# Print the generated nginx config without changing anything:
bash scripts/deploy-blue-green.sh --print-conf blue
```

The script brings up infra + active slot, runs `node migrate.js` once, starts the
inactive slot (`app-green` or `app`), waits for `/api/health`, atomically writes
`.bluegreen/nginx.conf` and runs `nginx -s reload` (graceful cutover), records
`.bluegreen/active`, drains in-flight requests (`BLUEGREEN_DRAIN`, default 3s),
and updates `worker`. Both slots stay warm for instant rollback.

State lives in `.bluegreen/` beside `.env.production` (gitignored). Optional
env vars: `COMPOSE_PROJECT_NAME`, `ENV_FILE`, `BLUEGREEN_STATE`,
`BLUEGREEN_CONF`, `BLUEGREEN_DRAIN`. Verify with
`curl -fsS http://127.0.0.1:4000/healthz`, `cat .bluegreen/active`, and
`/api/health` via the tunnel. Never run destructive migrations under blue/green
(two versions run side by side), and use this script consistently once enabled.

## Local trial without a checkout

```bash
APP_IMAGE=ghcr.io/sar-dev/agile:latest bash scripts/quickstart.sh
```

This starts the same stack with a local mail catcher, applies the migrations
and creates a first workspace.

## Branding (optional)

Make the install carry your name, logo and colour. These are runtime settings,
so there is no rebuild:

```bash
# in .env.production
APP_NAME=Acme Work
APP_TAGLINE=Planning for the Acme team      # optional
APP_PRIMARY_COLOR=#2563eb                   # optional, #rrggbb
APP_LOGO_URL=/branding/logo.svg             # optional

mkdir -p branding && cp /path/to/your-logo.svg branding/logo.svg
$COMPOSE up -d app                          # then hard-refresh the browser once
```

`./branding/` sits beside `.env.production`; Compose mounts it read-only into the
app at `/app/public/branding`. Create it yourself first, or Docker creates it
owned by root. `APP_LOGO_URL` must be a path on this site or a URL on the
`APP_URL` / files origin; anything else is ignored. The favicon and installed-app
icon files are not branded. The full guide, including troubleshooting, is the
"Branding" section at `/docs/docker` (or `/docs/ja/docker` in Japanese).
