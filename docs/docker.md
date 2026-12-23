# Run Agile with Docker

This guide helps you get Agile running with Docker Compose, step by step.

If you're setting things up for the first time, you're in the right place.

- **Trying Agile locally or developing?** Start with [Part A — Local dev stack](#part-a--local-dev-stack)
- **Deploying to a real server with a domain?** Start with [Part B — Server deployment](#part-b--server-deployment)
- **Already running?** See [After the first launch](#after-the-first-launch) and [Day-2 operations](#day-2-operations)

For release/backup/rollback details after launch, see the [Runbook](runbook.md). For the full environment variable reference, see `docs/env.md` in the repository.

## Before you start: two setups (don't mix them)

| Setup | Best for | Where to start |
| --- | --- | --- |
| **A. Local dev stack** | Trying the app, local development, e2e tests | Part A |
| **B. Server deployment** | Real deployment with a domain and HTTPS | Part B |

## The stack (what Docker runs)

`docker/docker-compose.yml` (project name `jira-wiki`) defines these services:

| Service | Image | What it does | Host ports |
| --- | --- | --- | --- |
| `app` | your app image | Next.js server (`node server.js`) | `127.0.0.1:4000` |
| `worker` | your app image | Background jobs (`node worker.js`): email, digests, sweeps | — |
| `caddy` | `caddy:2` | Public entry point; HTTPS + security headers | `80`, `443` (override with `CADDY_HTTP_PORT` / `CADDY_HTTPS_PORT` in `.env.production`) |
| `postgres` | `postgres:16` | Database | internal only |
| `rustfs` | `rustfs/rustfs:1.0.7` | S3-compatible attachment storage | internal only |
| `clamav` | `clamav/clamav` (pinned) | Optional virus scanner (`--profile security`) | internal only |
| `drawio` | `jgraph/drawio` (pinned) | Diagram editor (`--profile diagrams`); required in production | internal only |
| `mailpit` | `axllent/mailpit` (dev only) | Catches outgoing email locally | `11025` (SMTP), `11125` (web UI), loopback |

Data is stored in named Docker volumes (`pg_data`, `rustfs_data`, `clamav_data`, `caddy_data`, `caddy_config`), so it survives `docker compose down`.

The `app` service also bind-mounts `./branding` (next to `.env.production`) read-only at `/app/public/branding` for optional branding assets.

### Three rules that prevent most setup issues

1. **Run commands from the deployment folder** (the folder that contains `docker/`).
2. **Always pass `--env-file .env.production`**. The compose file allows a missing env file, so a missing file can silently fall back to bad defaults (like `localhost` inside the container).
3. **Migrations do not run automatically on app start.** After an image change, run `node migrate.js` explicitly (Part B, Step B5).

---

## Part A — Local dev stack

### What you need

- Docker Engine with Compose v2
- Free ports: `80`, `443`, `4000`, `55432`, `9000/9001`, `11025/11125`

### A0. Fastest path (one command)

```bash
bash scripts/quickstart.sh
```

This starts the dev stack, applies migrations, and creates a workspace owned by `you@example.test` (override with `QUICKSTART_EMAIL`).

Then:
- Open <http://localhost:4000/login>
- Sign in with that email
- Read the 6-digit code in Mailpit: <http://localhost:11125>

> From a checkout, this builds locally (`jira-wiki:dev`). From an extracted `/deploy` bundle, pull a published image instead:
> `APP_IMAGE=ghcr.io/sar-dev/agile:latest bash scripts/quickstart.sh`

### A1. Start everything (manual script path)

```bash
bash scripts/dev-up.sh
```

This creates missing local files (only if they don't already exist), then builds and starts the stack (including the `dev` profile and host port mappings).

It creates:
- `secrets/pg_password` (dev-only password: `dev`)
- `.env.production` (generated from `.env.example`, with container hostnames and `APP_IMAGE`)

### A2. Confirm it's healthy

```bash
docker compose -f docker/docker-compose.yml -f docker/dev-host-ports.yml --profile dev ps
curl -fsS http://127.0.0.1:4000/api/health
```

`app` should show `(healthy)`.

Open:
- App (direct): <http://localhost:4000>
- App (through Caddy): <http://localhost>
- Mailpit inbox: <http://localhost:11125>

### A3. Load demo data (recommended)

A fresh stack starts with an empty database (no users, no workspace).

```bash
pnpm install   # once, on a fresh checkout
pnpm migrate   # apply migrations to the Compose database
pnpm seed      # load rich demo data
```

`pnpm seed` creates demo users/workspaces/projects/issues/wiki content, including:
- `owner@example.test` (workspace owner)
- `member@example.test` (member)
- `viewer@example.test` (member)
- `admin@example.test` (system admin, no workspace membership)

Sign in at <http://localhost:4000/login> and grab the code from Mailpit.

**Notes:**
- `pnpm seed` is idempotent (safe to rerun).
- Use `pnpm seed:base` for the smaller fixture expected by e2e tests.
- **Do not run `pnpm seed` against production.**

System admins can also be managed via CLI:

```bash
pnpm cli promote-admin --email <email>
pnpm cli demote-admin --email <email>
```

### A4. Stop, restart, or reset

```bash
COMPOSE="docker compose --env-file .env.production -f docker/docker-compose.yml -f docker/dev-host-ports.yml --profile dev"
$COMPOSE down          # stop containers (keep data)
$COMPOSE up -d         # start again
$COMPOSE down -v       # WARNING: deletes local DB + attachments volumes
```

After `down -v`, remove `secrets/pg_password` and `.env.production` if you want `dev-up.sh` to regenerate them, then rerun A1 (and A3 if you want demo data).

### A5. Alternative: run the app on host, services in Docker

```bash
docker compose -f docker/docker-compose.yml -f docker/dev-host-ports.yml --profile dev up -d postgres rustfs mailpit
pnpm dev
```

This is handy when you want fast local code reloads.

### A6. Demo mode (internal demos only)

Demo mode makes the local demo easier to click through (prefilled demo accounts/codes). It requires demo data (A3).

```bash
echo 'DEMO_MODE=1' >> .env.production
$COMPOSE up -d app
```

When `DEMO_MODE=1`:
- The landing/login flow shows demo shortcuts
- Demo accounts can sign in without mailbox access
- Sign-in rate limits are skipped for those demo accounts

**Important:** Never enable `DEMO_MODE` on a real or public deployment.

To reset a demo environment:

```bash
DEMO_MODE=1 pnpm demo:reset
```

This wipes the app schema and reseeds demo data (destructive by design). Run it only when nobody is using the demo.

---

## Part B — Server deployment

### What you need

- Linux host with Docker Engine + Compose v2
- A domain pointing to your server (`A` records)
- Ports `80` and `443` free
- DNS for both:
  - `example.com` (app)
  - `files.example.com` (attachments/object storage via Caddy)

### B1. Get the deployment files

Pull the published image and extract the deployment bundle it includes:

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

### B3. Fill in `.env.production`

Set at least these values (see `docs/env.md` in the repository for the full list):

| Variable | Example / notes |
| --- | --- |
| `APP_IMAGE` | `ghcr.io/sar-dev/agile:v0.0.3` (pin an immutable tag) |
| `DATABASE_URL` | `postgres://postgres:<pg_password>@postgres:5432/app` |
| `APP_URL` | `https://example.com` |
| `DOMAIN` | `example.com` (used by Caddy) |
| `AUTH_SECRET`, `TOTP_ENC_KEY`, `AI_ENC_KEY` | Fresh random secrets (`openssl rand -hex 32`) |
| `SMTP_*` | Real mail provider settings (`SMTP_FROM` should be on your domain) |
| `RUSTFS_ENDPOINT` | `http://rustfs:9000` (internal) |
| `RUSTFS_PUBLIC_ENDPOINT` | `https://files.example.com` (browser-facing) |
| `RUSTFS_ACCESS_KEY` / `RUSTFS_SECRET_KEY` | Strong credentials |
| `DIAGRAMS_URL` | `https://diagrams.example.com` (required for diagram editing) |

Optional branding variables (`APP_NAME`, `APP_TAGLINE`, `APP_LOGO_URL`, `APP_PRIMARY_COLOR`) can be set now or later.

> Keep `NODE_ENV=production`. Also keep the proxy trust setup as provided (Caddy is the only ingress and sets forwarded headers).

### B4. Define a compose prefix (you'll reuse it)

```bash
COMPOSE="docker compose --env-file .env.production -f docker/docker-compose.yml"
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

This is the bootstrap path for a fresh install. (After a system admin exists, workspaces can also be created in the admin UI.)

### B7. (Recommended) Promote the owner to system admin

```bash
$COMPOSE run --rm app node cli.js promote-admin --email you@example.com
$COMPOSE run --rm app node cli.js setup-admin-2fa --email you@example.com
```

`setup-admin-2fa` is optional. Admins can also sign in with just the emailed code until 2FA is enabled.

### B8. Start the app

```bash
$COMPOSE up -d app worker
$COMPOSE ps
```

For diagram editing, also start the draw.io sidecar (Caddyfile already routes
`diagrams.<DOMAIN>` to it over the Compose network):

```bash
$COMPOSE --profile diagrams up -d diagrams
```

Point DNS for `diagrams.<DOMAIN>` at this server (Caddy provisions HTTPS for it)
and set `DIAGRAMS_URL=https://diagrams.<DOMAIN>` in `.env.production`, then
`$COMPOSE up -d app`. Without `DIAGRAMS_URL`, diagram editing stays disabled.

### B9. Verify

```bash
curl -fsS http://127.0.0.1:4000/api/health
curl -I https://example.com
```

Then open `https://example.com`, sign in, and do a quick smoke test (create an issue, attach a file).

> Caddy will provision HTTPS certificates automatically once DNS points to the host and ports 80/443 are reachable.

---

## After the first launch

Getting containers healthy is step one. Next, make sure a real person can sign in and use the app.

### Local demo stack (Part A)

1. Open <http://localhost:4000> and sign in.
2. Use `owner@example.test` and grab the 6-digit code from Mailpit (<http://localhost:11125>).
3. Explore the demo workspace (projects, board, backlog, wiki, meetings).
4. Try a quick smoke test: create an issue, comment, attach a file, publish a wiki edit.
5. Sign out and try other demo users if you want.

### Production (Part B)

1. Sign in with the owner email from B6 (this confirms SMTP is working).
2. Complete 2FA setup if you enabled it.
3. Create your first real project.
4. Invite teammates from **Settings → Members**.
5. Smoke test key flows: issue creation, comments, attachment upload/download, wiki publish.
6. (Recommended) Back up `.env.production`, `secrets/pg_password`, and run your first DB/object-storage backups.
7. (Optional) Configure branding and AI settings.

---

## Branding (make it yours)

You can customize the product name, tagline, logo, and primary color without rebuilding the image.

| Variable | What it changes | Notes | Default |
| --- | --- | --- | --- |
| `APP_NAME` | Product name in UI/title | 1–40 chars | `Agile` |
| `APP_TAGLINE` | Tagline in title/metadata | Up to 120 chars | built-in default |
| `APP_LOGO_URL` | Logo shown in navbar/sign-in | Local path on site or URL on app/files origin | `/logo.svg` |
| `APP_PRIMARY_COLOR` | Buttons/links/focus/theme color | `#rrggbb` | `#0f766e` |

### Quick branding steps

1. Edit `.env.production` (for example `APP_NAME=Acme Work`, `APP_PRIMARY_COLOR=#2563eb`).
2. Put your logo in `./branding/` (for example `./branding/logo.svg`) and set `APP_LOGO_URL=/branding/logo.svg`.
3. Recreate the app container:

```bash
mkdir -p branding
$COMPOSE up -d app
```

4. Hard-refresh your browser (and installed PWA if needed).

**Notes:**
- Logos are validated (same-site path or app/files origin URL). Invalid values fall back to the default logo.
- Email sender branding is separate (`SMTP_FROM`).
- Favicons/installed-app icon files are not rebranded by these env vars.
- On a host without a bind mount (for example Vercel; see `docs/vercel.md` in the repository), host the logo on an allowed origin and point `APP_LOGO_URL` to it.

---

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

---

## Troubleshooting

| Symptom | Likely cause / fix |
| --- | --- |
| App exits immediately; logs mention `localhost:55432` | Missing/incorrect `.env.production` or wrong `DATABASE_URL`. Use container hostnames (e.g. `@postgres:5432`) and always pass `--env-file .env.production`. |
| `postgres` unhealthy / password auth failed | `secrets/pg_password` changed after volume creation. Restore original value, or recreate volumes (data loss). |
| Image not found / pull denied | `APP_IMAGE` is missing or wrong. Confirm with `grep '^APP_IMAGE=' .env.production` and pull again. |
| Port already allocated (`80/443/4000`) | Another process/stack is using the port. Stop it or adjust ports. |
| HTTPS/cert errors | DNS for app, `files.` and `diagrams.` hosts must point to the server, and ports 80/443 must be reachable. `DOMAIN` must match `APP_URL`. |
| Diagrams won't open in the editor | Start the sidecar (`$COMPOSE --profile diagrams up -d diagrams`), point DNS for `diagrams.<DOMAIN>` at the server, and set `DIAGRAMS_URL=https://diagrams.<DOMAIN>` in `.env.production` (then `$COMPOSE up -d app`). Internal hostnames like `http://diagrams:8080` are rejected in production and cannot be reached by the browser. |
| Attachments fail with 403 | `RUSTFS_PUBLIC_ENDPOINT` is wrong or `files.` DNS is missing. Do not strip paths in Caddy for the files host. |
| Login emails never arrive | Check `SMTP_*` values; test with `cli.js test-email`. In local dev, use Mailpit. |
| Worker stopped after update | You restarted `app` but not `worker`. Run `up -d app worker` together. |
| Users see old UI after update | Browser/PWA cache may be stale. See PWA notes in the [Runbook](runbook.md). |
| Branding didn't change | Recreate app (`$COMPOSE up -d app`) and hard-refresh. Check logo path/origin and color format (`#rrggbb`). |

## See also

- [Runbook](runbook.md) — releases, rollback, backups/restores, operations
- [User guide](user-guide.md) — how to use Agile day to day
- [Architecture](architecture.md) — how the app is built
- [Glossary](glossary.md) — plain-language definitions
- `docs/env.md` (in the repository) — full environment variable reference

## Three stacks on one machine

| | dev | local build | production |
| --- | --- | --- | --- |
| Start | `scripts/stack.sh dev up`, then `pnpm dev` | `scripts/stack.sh local up` | `scripts/stack.sh prod up` |
| App | `http://localhost:4000` | `http://127.0.0.1:4100` | `http://prod.localhost:4200` |
| Env file | `.env` | `.env.docker-local` | `.env.production` |
| File storage | `9000` | `9100` | `9200` |
| Mail UI | `11125` | `11126` | your SMTP provider |

Each has its own Compose project and volumes. The host names differ so browser
session cookies do not overwrite each other. Set the SMTP values in
`.env.production` before signing in to production.
