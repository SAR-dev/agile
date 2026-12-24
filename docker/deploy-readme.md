# Deployment files

These files shipped inside the published app image (under `/deploy`), so this
install never needs a source checkout:

- `docker/docker-compose.yml` — the stack (app, worker, Postgres, RustFS)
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
$COMPOSE up -d app worker
```

The full guide (environment variables, backups, rollback, troubleshooting) is
served by the app itself as Markdown at `/docs/docker` once it is running.
For HTTPS with a Cloudflare Tunnel, see `/docs/cloudflare`.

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
