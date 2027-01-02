# Run Agile with Docker

This guide helps you get Agile running with Docker Compose, step by step.

If you're setting things up for the first time, you're in the right place.

- **Trying Agile locally or developing?** Start with [Part A — Local dev stack](#part-a--local-dev-stack)
- **Deploying to a real server with a domain?** Start with [Part B — Server deployment](#part-b--server-deployment)
- **Already running?** See [After the first launch](#after-the-first-launch) and [Day-2 operations](#day-2-operations)

For release/backup/rollback details after launch, see the [Runbook](runbook.md). For HTTPS through a Cloudflare Tunnel, see [`cloudflare.md`](cloudflare.md). For the full environment variable reference, see `docs/env.md` in the repository.

## Before you start: two setups (don't mix them)

| Setup | Best for | Where to start |
| --- | --- | --- |
| **A. Local dev stack** | Trying the app, local development, e2e tests | Part A |
| **B. Server deployment** | Real deployment with HTTPS via your own proxy | Part B |

## The stack (what Docker runs)

`docker/docker-compose.yml` (project name `jira-wiki` by default) defines these services:

| Service | Image | What it does | Host ports (base defaults) |
| --- | --- | --- | --- |
| `app` | built from `docker/Dockerfile` | Next.js server (`node server.js`) | `127.0.0.1:4000` (override with `APP_PORT`) |
| `worker` | same image as `app` | Background jobs (`node worker.js`): email, digests, sweeps | — |
| `postgres` | `postgres:16` | Database | internal only |
| `rustfs` | `rustfs/rustfs:1.0.7` | S3-compatible attachment storage | `127.0.0.1:9000` (override with `RUSTFS_PORT`) |
| `diagrams` | pinned `jgraph/drawio` | Self-hosted draw.io editor; required for diagram editing | `127.0.0.1:8081` (profile `diagrams`) |
| `clamav` | pinned `clamav/clamav` | Virus scanner (on by default) | internal only |
| `bugsink` | `bugsink/bugsink:2.7.4` | Optional error tracker; see [Runbook](runbook.md#error-reporting) | `127.0.0.1:8000` (`BUGSINK_PORT`, `docker-compose.errors.yml`) |
| `mailpit` | `axllent/mailpit` | Catches outgoing email locally (profile `dev`) | `127.0.0.1:11025` (SMTP), `127.0.0.1:11125` (web UI) |

No reverse proxy ships with the Compose stack. Every published port binds to loopback. On a public server you provide an HTTPS proxy in front of `127.0.0.1:4000`, `127.0.0.1:9000` and `127.0.0.1:8081` — for example a Cloudflare Tunnel ([`cloudflare.md`](cloudflare.md)).

Data is stored in named Docker volumes (`pg_data`, `rustfs_data`, `clamav_data`), so it survives `docker compose down`.

### Three rules that prevent most setup tickets

1. **Run commands from the deployment folder** (the folder that contains `docker/`).
2. **Always pass `--env-file`** matching the stack (`.env`, `.env.docker-local`, or `.env.production`). The compose file allows a missing env file, so a missing file can silently fall back to bad defaults (like `localhost` inside a container).
3. **Migrations do not run automatically on app start.** After an image change, run `node migrate.js` explicitly (Part B, Step B5).

### Three stacks on one machine

`scripts/stack.sh <dev|local|prod> <up|logs|ps|down|init>` keeps three stacks side by side, each with its own Compose project, volumes and ports so browser cookies do not overwrite each other:

| | dev | local build | production |
| --- | --- | --- | --- |
| Start | `scripts/stack.sh dev up`, then `pnpm dev` | `scripts/stack.sh local up` | `scripts/stack.sh prod up` |
| App | `http://localhost:4000` | `http://127.0.0.1:4100` | `http://prod.localhost:4200` (or your `APP_PORT`) |
| Env file | `.env` | `.env.docker-local` | `.env.production` |
| File storage | `9000` | `9100` | `9200` (or your `RUSTFS_PORT`) |
| Mail UI | `11125` | `11126` | your SMTP provider |

---

## Part A — Local dev stack

### What you need

- Docker Engine with Compose v2
- Node 22+, pnpm 10 (`corepack enable`)
- Free loopback ports: `4000`, `55432`, `9000`/`9001`, `11025`/`11125`

### A1. Start the services

```bash
bash scripts/stack.sh dev up
```

This creates missing local files only if they don't exist:
- `.env` (from `.env.example`, with host ports `55432`, `9000`/`9001`, `11025`/`11125`)
- `secrets/pg_password_dev` (dev-only password `dev`)

It starts Postgres, RustFS and Mailpit; the app runs on the host with hot reload.

### A2. Migrate and seed development data

```bash
pnpm install
node --env-file=.env migrate.js
pnpm seed
```

`pnpm seed` creates the base development fixture (users, workspace, project, tickets and wiki content), including:
- `owner@example.test` (workspace owner)
- `member@example.test` (member)
- `viewer@example.test` (member)
- `admin@example.test` (system admin, no workspace membership)

Then start the dev server:

```bash
pnpm dev
```

Open:
- App: <http://localhost:4000> (sign in as `owner@example.test`; the 6-digit code is in Mailpit at <http://localhost:11125>)
- Component showcase: <http://localhost:4000/showcase>

**Notes:**
- `pnpm seed` is idempotent (safe to rerun).
- **Do not run `pnpm seed` against production.**

System admins can also be managed via CLI:

```bash
pnpm cli promote-admin --email <email>
pnpm cli demote-admin --email <email>
```

### A3. Stop, restart, or reset

```bash
COMPOSE="docker compose -p jira-wiki-dev --env-file .env -f docker/docker-compose.yml -f docker/dev-host-ports.yml --profile dev"
$COMPOSE down          # stop containers (keep data)
$COMPOSE up -d         # start again
$COMPOSE down -v       # WARNING: deletes local DB + attachments volumes
```

---

## Part B — Server deployment

### What you need

- Linux host with Docker Engine + Compose v2
- An HTTPS proxy pointed at the loopback ports (for example a [Cloudflare Tunnel](cloudflare.md))
- Real SMTP credentials to send login codes

### B1. Get the deployment files

From a checkout of this repository, or from the published image's `/deploy` bundle:

```bash
mkdir agile && cd agile
docker pull ghcr.io/sar-dev/agile:<release-tag>
docker run --rm --user root -v "$PWD:/out" ghcr.io/sar-dev/agile:<release-tag> cp -rp /deploy/. /out/
```

Replace `<release-tag>` with the version you want to deploy.

### B2. Create secrets and env file

```bash
cp .env.example .env.production
mkdir -p secrets
printf '%s\n' "$(openssl rand -hex 32)" > secrets/pg_password
chmod 600 .env.production secrets/pg_password
```

`secrets/pg_password` is used when the Postgres volume is first created. Changing it later does **not** automatically change the DB password.

`scripts/stack.sh prod` creates these files once if they are missing, generating fresh random secrets and pinning `APP_PORT=4200`, `RUSTFS_PORT=9200`, `DIAGRAMS_PORT=8281` so three stacks can coexist. On a dedicated server you can set the base defaults (`4000`, `9000`, `8081`) and point your proxy at them.

### B3. Fill in `.env.production`

Set at least these values (see `docs/env.md` in the repository for the full list):

| Variable | Example / notes |
| --- | --- |
| `APP_IMAGE` | `ghcr.io/sar-dev/agile:v0.0.3` (pin an immutable tag), or `jira-wiki:prod` to build from source |
| `DATABASE_URL` | `postgres://postgres:<pg_password>@postgres:5432/app` |
| `APP_URL` | `https://<domain>` (must match your proxy's public origin) |
| `AUTH_SECRET`, `TOTP_ENC_KEY`, `AI_ENC_KEY`, `JOB_SECRET` | Fresh random secrets (`openssl rand -hex 32`) |
| `SMTP_*` | Real mail provider settings (`SMTP_FROM` should be on your domain) |
| `RUSTFS_ENDPOINT` | `http://rustfs:9000` (internal) |
| `RUSTFS_PUBLIC_ENDPOINT` | `https://files.<domain>` (browser-facing; forwarded with path and `Host` unchanged) |
| `DIAGRAMS_URL` | `https://diagrams.<domain>` (required for diagram editing) |
| `TRUST_PROXY` | `1` only when your proxy overwrites `X-Forwarded-For`; otherwise `0` |

Optional branding variables (`APP_NAME`, `APP_TAGLINE`, `APP_LOGO_URL`, `APP_PRIMARY_COLOR`) and `CONTACT_EMAIL` (the public contact address on the landing page) can be set now or later.

> Keep `NODE_ENV=production`. If you expose the app directly without an overwriting proxy, leave `TRUST_PROXY=0`. Per-address rate limits are then skipped, so put a reverse proxy in front for production and set `TRUST_PROXY=1`.

### B4. Define a compose prefix (you'll reuse it)

```bash
COMPOSE="docker compose -p jira-wiki --env-file .env.production -f docker/docker-compose.yml"
```

Run this in each new shell session before using `$COMPOSE`.

Then pull the image (or repull after changing `APP_IMAGE`):

```bash
docker pull "$(grep '^APP_IMAGE=' .env.production | cut -d= -f2-)"
```

### B5. Start data services and run migrations

```bash
$COMPOSE up -d postgres rustfs
$COMPOSE ps
$COMPOSE run --rm app node migrate.js
```

Migrations are intentionally manual (a separate one-off command), not automatic on boot.

### B6. Create the first workspace and owner

```bash
$COMPOSE run --rm app node cli.js create-workspace \
  --name "My Workspace" --owner-email you@example.com --owner-name "Your Name"
```

### B7. (Recommended) Promote the owner to system admin

```bash
$COMPOSE run --rm app node cli.js promote-admin --email you@example.com
$COMPOSE run --rm app node cli.js setup-admin-2fa --email you@example.com   # optional
```

### B8. Start the app, worker and diagrams

```bash
$COMPOSE --profile diagrams up -d app worker diagrams
$COMPOSE ps
```

Then configure your HTTPS proxy to forward:
- `https://<domain>` → `127.0.0.1:4000` (or `APP_PORT`)
- `https://files.<domain>` → `127.0.0.1:9000` (or `RUSTFS_PORT`), path and `Host` unchanged
- `https://diagrams.<domain>` → `127.0.0.1:8081` (or `DIAGRAMS_PORT`), allowing only the app origin to frame it

See [`cloudflare.md`](cloudflare.md) for a complete Cloudflare Tunnel setup. Without `DIAGRAMS_URL`, diagram editing stays disabled.

### B9. Verify

```bash
curl -fsS http://127.0.0.1:4000/api/health
curl -fsS https://<domain>/api/health
```

Then open `https://<domain>`, sign in, and do a quick smoke test (create an ticket, attach a file, insert a diagram).

---

## After the first launch

1. Open your public URL and sign in with the owner email from B6 (this confirms SMTP is working).
2. Complete 2FA setup if you enabled it.
3. Create your first real project; invite teammates from **Settings → Members**.
4. Smoke test key flows: ticket creation, comments, attachment upload/download, wiki publish, diagram editing.
5. (Recommended) Back up `.env.production`, `secrets/pg_password`, and run your first DB/object-storage backups.
6. (Optional) Configure branding and AI settings.

## Branding (make it yours)

You can customize the product name, tagline, logo, and primary color without rebuilding the image.

| Variable | What it changes | Notes | Default |
| --- | --- | --- | --- |
| `APP_NAME` | Product name in UI/title | 1–40 chars | `Agile` |
| `APP_TAGLINE` | Tagline in title/metadata | Up to 120 chars | built-in default |
| `APP_LOGO_URL` | Logo shown in navbar/sign-in | Same-site path or URL on app/files origin | `/logo.svg` |
| `APP_PRIMARY_COLOR` | Buttons/links/focus/theme color | `#rrggbb` | `#0f766e` |
| `CONTACT_EMAIL` | Contact address on the public landing page | valid email | `contact@example.com` |

Put your logo in `./branding/` (for example `branding/logo.svg`), set `APP_LOGO_URL=/branding/logo.svg`, then recreate the app container:

```bash
mkdir -p branding && cp /path/to/your-logo.svg branding/logo.svg
$COMPOSE up -d app
```

Hard-refresh the browser afterwards. Logos are validated against same-site/origin rules; invalid values fall back to the default logo.

## Day-2 operations

Use the same `$COMPOSE` prefix from Part B.

| Task | Command(s) |
| --- | --- |
| Status / health | `$COMPOSE ps` · `curl -fsS https://<domain>/api/health` |
| Logs | `$COMPOSE logs -f app worker` |
| Restart one service | `$COMPOSE restart app` |
| Stop everything | `$COMPOSE down` (keeps volumes/data) |
| Update | Back up, pull new tag, set `APP_IMAGE`, run migrations, then `up -d app worker` |
| Rollback | Set previous `APP_IMAGE`, then `up -d app worker` (restore DB only if needed) |
| Backup | `scripts/backup.sh` and `scripts/backup-rustfs.sh` |
| Test email | `$COMPOSE run --rm app node cli.js test-email --to you@example.com` |
| Change branding | Edit branding env vars, then `$COMPOSE up -d app` |

> Never run `docker compose down -v` on a production host. `-v` deletes the database and attachment volumes.

### Zero-downtime updates (blue/green)

Recreating the single `app` container briefly drops HTTP requests while Next.js boots. To avoid that gap, opt in to the overlay `docker/docker-compose.bluegreen.yml` and deploy with `scripts/deploy-blue-green.sh` (both are shipped inside the image under `/deploy`). A local nginx `proxy` takes over `127.0.0.1:4000`, so your HTTPS tunnel needs no changes; it preserves `X-Forwarded-For` from the edge so `TRUST_PROXY=1` rate limits still see real client IPs.

```bash
# Deploy a new image with no dropped requests:
APP_IMAGE=ghcr.io/sar-dev/agile:<new-tag> bash scripts/deploy-blue-green.sh
# Roll back to the previous version (keep the previous tag at hand):
APP_IMAGE=ghcr.io/sar-dev/agile:<old-tag> bash scripts/deploy-blue-green.sh --rollback
# Inspect the generated proxy configuration without changing anything:
bash scripts/deploy-blue-green.sh --print-conf blue
```

What the script does:

1. Starts the infrastructure, the active `app` slot and `proxy`, then runs `node migrate.js` once.
2. Starts the **inactive** slot (`app-green` when blue is active, `app` when green is active) with the new `APP_IMAGE` and waits for `/api/health` to pass.
3. Atomically writes `.bluegreen/nginx.conf`, runs `nginx -s reload` (graceful switchover), saves the slot name in `.bluegreen/active`, waits `BLUEGREEN_DRAIN` seconds for in-flight requests, and updates `worker` last.
4. Keeps the previous slot warm — both slots stay up so switching back is fast.

State lives in `.bluegreen/` beside `.env.production` (gitignored). Optional env vars: `COMPOSE_PROJECT_NAME` (default `jira-wiki`), `ENV_FILE` (`.env.production`), `BLUEGREEN_STATE` (`.bluegreen`), `BLUEGREEN_CONF`, `BLUEGREEN_DRAIN` (default `3`). Verify with `curl -fsS http://127.0.0.1:4000/healthz`, `cat .bluegreen/active`, and `/api/health` through your public host.

**Caveats:** keep migrations backwards compatible with the previous release (two versions briefly run side by side; for destructive migrations, restore from backup instead), and once enabled use `scripts/deploy-blue-green.sh` consistently instead of mixing `scripts/stack.sh prod up` with the overlay.

## Troubleshooting

| Symptom | Likely cause / fix |
| --- | --- |
| App exits immediately; logs mention `localhost:55432` | Missing/incorrect env file or wrong `DATABASE_URL`. Use container hostnames (e.g. `@postgres:5432`) and always pass `--env-file`. |
| `postgres` unhealthy / password auth failed | `secrets/pg_password` changed after volume creation. Restore original value, or recreate volumes (data loss). |
| Image not found / pull denied | `APP_IMAGE` is missing or wrong. Confirm with `grep '^APP_IMAGE=' .env.production` and pull again. |
| Port already allocated | Another process/stack is using the port. Stop it or adjust `APP_PORT` / `RUSTFS_PORT` / `DIAGRAMS_PORT`. |
| HTTPS/cert errors | Your proxy must terminate HTTPS and forward to the loopback ports; `APP_URL` must match the public origin exactly. See [`cloudflare.md`](cloudflare.md). |
| Diagrams won't open in the editor | Start the `diagrams` profile, route `diagrams.<DOMAIN>` to `127.0.0.1:8081` (or `DIAGRAMS_PORT`), and set `DIAGRAMS_URL=https://diagrams.<DOMAIN>`. |
| Attachments fail with 403 | `RUSTFS_PUBLIC_ENDPOINT` is wrong, or the proxy rewrote the path or `Host` header on the files host. Presigned signatures cover both. |
| Login emails never arrive | Check `SMTP_*` values; test with `cli.js test-email`. In local dev, use Mailpit. |
| Worker stopped after update | You restarted `app` but not `worker`. Run `up -d app worker` together. |
| Users see old UI after update | Browser/PWA cache may be stale. See PWA notes in the [Runbook](runbook.md). |
| Branding didn't change | Recreate app (`$COMPOSE up -d app`) and hard-refresh. Check logo path/origin and color format (`#rrggbb`). |

## See also

- [Cloudflare Tunnel](cloudflare.md) — HTTPS for the self-hosted stack with no open server ports
- [Runbook](runbook.md) — releases, rollback, backups/restores, operations
- [User guide](user-guide.md) — how to use Agile day to day
- [Architecture](architecture.md) — how the app is built
- [Glossary](glossary.md) — plain-language definitions
- `docs/env.md` (in the repository) — full environment variable reference
