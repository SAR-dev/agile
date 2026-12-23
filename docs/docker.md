# Running with Docker

This guide takes you from zero to a running app in Docker Compose. It is the entry point for deployment. Details that only matter after a successful start (releases, PWA checks, backup schedules, rollback policy) live in [`runbook.md`](runbook.md), and every environment variable is listed in [`env.md`](env.md).

There are two different setups. Do not mix their env files:

| Setup                  | Use it for                            | Start here |
| ---------------------- | ------------------------------------- | ---------- |
| **A. Local dev stack** | Trying the app, developing, e2e tests | Part A     |
| **B. Server**          | A real deployment with a domain       | Part B     |

**In this guide:** the stack and its services, Part A (local dev stack), Part B (server deployment), what to do after the first launch, branding, day-2 operations, and troubleshooting.

## The stack

`docker/docker-compose.yml` (project name `jira-wiki`) defines:

| Service    | Image                        | Job                                                        | Host ports                                                                                                                                           |
| ---------- | ---------------------------- | ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app`      | your app image               | Next.js server (`node server.js`)                          | `127.0.0.1:4000`                                                                                                                                     |
| `worker`   | your app image               | Background jobs (`node worker.js`): email, digests, sweeps | —                                                                                                                                                    |
| `caddy`    | `caddy:2`                    | Only public entry point; HTTPS + security headers          | `80`, `443` (host ports overridable via `CADDY_HTTP_PORT` / `CADDY_HTTPS_PORT` in `.env.production`, e.g. on Windows/WSL2 where port 80 is excluded) |
| `postgres` | `postgres:16`                | Database                                                   | — (internal `postgres:5432`)                                                                                                                         |
| `rustfs`   | `rustfs/rustfs:1.0.7`        | S3-compatible attachment storage                           | — (internal `rustfs:9000`)                                                                                                                           |
| `clamav`   | `clamav/clamav` (pinned)     | Optional virus scanner for uploads (`--profile security`)  | — (internal `clamav:3310`)                                                                                                                           |
| `drawio`   | `jgraph/drawio` (pinned)     | Diagram editor (`--profile diagrams`); **required in production** | — (internal `drawio:8080`)                                                                                                                  |
| `mailpit`  | `axllent/mailpit` (dev only) | Catches outgoing email instead of sending it               | `11025` (SMTP), `11125` (web UI), loopback                                                                                                           |

Data lives in named volumes (`pg_data`, `rustfs_data`, `clamav_data`, `caddy_data`, `caddy_config`) so it survives `docker compose down`. The `app` service also bind-mounts `./branding` (next to `.env.production`) read-only at `/app/public/branding`; it holds your logo file if you use [branding](#branding-make-it-your-own) and is otherwise unused. The app/worker image is selected by `APP_IMAGE` in `.env.production`; the default `jira-wiki:dev` is built from this repo. The base `docker/docker-compose.yml` has no `build:` section, so it runs from a published image alone; local source builds layer `docker/docker-compose.build.yml` on top. The published image also carries the deployment bundle (this Compose file, `Caddyfile`, `.env.example`, operator scripts) under `/deploy`, so a server never needs a checkout of this repo (Part B, B1).

**Three rules that prevent most confusion:**

1. Run every command below from the **deployment folder** (the folder containing `docker/`): a checkout for local development, or the folder you extracted the `/deploy` bundle into on a server. Compose file paths are relative to it.
2. Always pass `--env-file .env.production`. The compose file marks the env file `required: false`, so a missing file fails silently and the containers fall back to code defaults that point at `localhost` _inside the container_ — the classic "database connection refused" trap.
3. Migrations never run on app start. After any image change, run `node migrate.js` explicitly (Step B5) before starting the new app.

## Part A — Local dev stack

You need Docker Engine with the Compose v2 plugin, and ports 80, 443, 4000, 55432, 9000/9001 and 11025/11125 free on your machine.

**A0. Fastest path: one script**

```bash
bash scripts/quickstart.sh
```

This runs `scripts/dev-up.sh` (A1), then applies the migrations and creates a workspace owned by `you@example.test` (override with `QUICKSTART_EMAIL`), using only what the app image already ships. It is safe to re-run. Open <http://localhost:4000/login>, enter that address and read the six-digit code in Mailpit at <http://localhost:11125>. The landing page's "Run it locally" section and `/docs/docker` show this command. The default address differs from the demo users on purpose, so A3 can still be run afterwards. Steps A1–A3 below do the same things one at a time.

From a checkout the image is built locally (`jira-wiki:dev`). From an extracted `/deploy` bundle (no checkout), pull the published image instead: `APP_IMAGE=ghcr.io/sar-dev/agile:latest bash scripts/quickstart.sh`.

**A1. Start everything with one script**

```bash
bash scripts/dev-up.sh
```

This only creates files that do not exist yet, then builds and starts the whole stack, including the `dev` profile (Mailpit) and `docker/dev-host-ports.yml` (publishes Postgres on `localhost:55432` and RustFS on `localhost:9000` so host tooling can reach them):

- `secrets/pg_password` — dev-only database password (`dev`)
- `.env.production` — generated from `.env.example`, with container hostnames (`postgres:5432`, `rustfs:9000`, `mailpit:1025`) and `APP_IMAGE` appended (`jira-wiki:dev` for a local build, or the image passed in via `APP_IMAGE`, which is then pulled instead of built)

**A2. Wait until healthy, then open the app**

```bash
docker compose -f docker/docker-compose.yml -f docker/dev-host-ports.yml --profile dev ps
curl -fsS http://127.0.0.1:4000/api/health
```

`app` should show `(healthy)`. Open <http://localhost:4000> (direct, loopback only) or <http://localhost> (through Caddy). Mailpit's inbox is at <http://localhost:11125> — login codes for local sign-in land there.

**A3. Load the sample (demo) data**

A fresh stack starts with an empty database — no workspace, no users (and migrations are not applied automatically). Load the demo data from the host; it creates one fictional workspace you can explore and break safely:

- workspace `MASS` (slug `mass`) with four projects — `LK` (LifeKarte), `ALT` (Altair / AltairPOS), `FOM` (Fomalhaut) and `KIKU` (Kikuchat): 48 issues with rich descriptions, comments and reactions, checklists, worklogs, issue links, an **active** sprint in each plus planned and completed ones, and the “MASS weekly” meeting
- wiki space `HANDBOOK` (the MASS Handbook) with a page tree, a restricted page, backlinks, a star, page comments and issue references
- four users: `owner@example.test` (workspace owner), `member@example.test` and `viewer@example.test` (ordinary members; “viewer” is only a name), plus `admin@example.test` — a system admin with no workspace membership; it signs in like anyone else (email code) and lands on `/admin` after sign-in

```bash
pnpm install   # once, on a fresh checkout
pnpm migrate   # applies db/migrations to the Compose database
pnpm seed      # inserts the rich demo data above, including the system admin
```

`pnpm seed` loads the **demo** profile. The e2e specs were written against the smaller fixture, so use `pnpm seed:base` on a fresh database before running `pnpm e2e` (the e2e setup refuses a demo-profile database). `SEED_PROFILE=base|demo` or `--profile=` overrides the CLI default.

System admins can also be created or removed out-of-band with `pnpm cli promote-admin --email <email>` / `pnpm cli demote-admin --email <email>` (both idempotent).

````

This works because Part A publishes Postgres on `localhost:55432`, which is also the default `DATABASE_URL` in `lib/env.ts` — no env editing needed. The seed is **idempotent**: re-running it leaves existing demo rows untouched, so it is safe to run again after pulling new code. (Resetting to a pristine demo needs `down -v` first, see A4. A demo instance can use `pnpm demo:reset` instead, see A6.)

Sign in at <http://localhost:4000/login> with `owner@example.test` and read the six-digit code from Mailpit at <http://localhost:11125>.

> **Never run `pnpm seed` against a production database** — it creates known demo users (`example.test` addresses). Production gets its first workspace from the CLI in B6 instead. The seed script deliberately is not shipped in the app image; it only runs on a developer host.

**A4. Stop, restart, or reset**

```bash
COMPOSE="docker compose --env-file .env.production -f docker/docker-compose.yml -f docker/dev-host-ports.yml --profile dev"
$COMPOSE down          # stop containers; data volumes are kept
$COMPOSE up -d         # start again (in a checkout, add -f docker/docker-compose.build.yml --build to rebuild after code changes)
$COMPOSE down -v       # WARNING: deletes the local database and attachments
````

After `down -v`, delete `secrets/pg_password` and `.env.production` too if you want `dev-up.sh` to regenerate them, then re-run A1 (and A3 for demo data).

**A5. Alternative: app on the host, services in Docker**

```bash
docker compose -f docker/docker-compose.yml -f docker/dev-host-ports.yml --profile dev up -d postgres rustfs mailpit
pnpm dev               # http://localhost:4000, code changes reload instantly
```

Useful for debugging: `$COMPOSE logs -f app` (stack mode) or the terminal in host mode.

**A6. Demo mode (internal demos only)**

Demo mode turns the local stack into a click-through demo: people pick a role on the login page, the email and the six-digit code are filled in for them, and they only press the buttons. It needs the demo data from A3.

```bash
echo 'DEMO_MODE=1' >> .env.production
$COMPOSE up -d app     # recreates the app container with the new setting
```

With `DEMO_MODE=1`:

- The landing page leads with **Sign in and try the demo**.
- The login page shows three buttons above the email form. A yellow **Demo mode** strip is visible at the top of the login page and the code page only.
- Picking a role fills in its email. **Continue** requests the code as usual; for the three demo accounts the response also carries the code, and the code page fills it in. Press **Sign in**. The normal email form still works for every other account.

| Button         | Account               | Lands on |
| -------------- | --------------------- | -------- |
| System admin   | `admin@example.test`  | `/admin` |
| Project admin  | `owner@example.test`  | `/w`     |
| Project member | `member@example.test` | `/w`     |

The "Project admin" is the workspace owner, who leads every project; the "Project member" is an ordinary workspace member. `viewer@example.test` stays in the data but has no button.

> **Warning: never enable `DEMO_MODE` on a real or public deployment.** While it is on, anyone who can reach the login endpoint can sign in as those three accounts without access to a mailbox, and their sign-in rate limits are skipped. Nothing else is guarded: all visitors share one workspace, so they see each other's edits and can invite people, create API tokens or change the accounts. Turn it off by removing the line and running `$COMPOSE up -d app` again.

A demo user who turns on 2FA still gets the code filled in, but sign-in then asks for the authenticator code, which the demo cannot fill. **Resetting the demo.** Everyone shares one workspace, so reset it on a schedule. `pnpm seed` alone only adds missing rows and cannot undo edits; `pnpm demo:reset` can. Run it on the host, from the checkout, like `pnpm seed` (same default database, `localhost:55432/app`, or set `DATABASE_URL`):

```bash
DEMO_MODE=1 pnpm demo:reset
```

It empties every table in the app's `public` schema in one transaction and then runs the seed again, so the demo returns to the state of A3. Emptying only the demo workspace would not be enough: the users, sessions, sign-in codes and settings survive that, and visitors change them too (renamed demo users, 2FA, invited users, extra workspaces). Everyone is signed out. What it does not touch: files uploaded to object storage (RustFS) and the pg-boss job queue. For safety it refuses to run unless `DEMO_MODE=1` is set in its own environment, and unless the database looks like a seeded demo database (it has the demo workspace or one of the four demo accounts, or no users at all). It logs the host and database it is about to wipe, never the credentials. Run it when nobody is using the demo: for a second or so the tables are empty.

A nightly reset from cron, for example at 03:00:

```cron
0 3 * * * cd /srv/agile && DEMO_MODE=1 pnpm demo:reset >> /var/log/demo-reset.log 2>&1
```

The host's time zone decides what 03:00 means (check it with `date`, and set `CRON_TZ=` if your cron supports it). **Everything visitors changed since the previous run is lost at that time**, so tell people who use the demo. The reset is not a job inside the app because the seed is deliberately not shipped in the app image.

To run the demo-mode e2e spec, start the app with `DEMO_MODE=1` and run `E2E_DEMO_MODE=1 pnpm e2e e2e/demo-mode.spec.ts`. Without that variable the spec checks that a normal stack shows no badge and no role buttons.

## Part B — Server deployment

You need a Linux host with Docker Engine + Compose v2, a domain whose `A` records point at the host, and ports 80/443 free. Two extra DNS names are needed: the app domain itself (e.g. `example.com`) and `files.example.com` for attachments — Caddy terminates TLS for both and proxies them (see `docker/Caddyfile`; the `files.` path must be forwarded unchanged or S3 signatures break).

### B1. Get the deployment files

Pull the published image and extract the deployment bundle it carries — the Compose files, `Caddyfile`, `.env.example` and operator scripts. No checkout of this repo is needed on the server (replace `<release-tag>` with the pinned release tag you deploy):

```bash
mkdir agile && cd agile
docker pull ghcr.io/sar-dev/agile:<release-tag>
docker run --rm --user root -v "$PWD:/out" ghcr.io/sar-dev/agile:<release-tag> cp -rp /deploy/. /out/
```

### B2. Create the two secret files

```bash
cp .env.example .env.production
mkdir -p secrets
printf '%s\n' "$(openssl rand -hex 32)" > secrets/pg_password
chmod 600 .env.production secrets/pg_password
```

`secrets/pg_password` is the Postgres password, mounted into the `postgres` container as a Docker secret. It is only applied when the database volume is first created — changing the file later does **not** change the database user's password (see Troubleshooting).

### B3. Fill in `.env.production`

Edit the file and replace at least these values (full list in [`env.md`](env.md); generate each secret with `openssl rand -hex 32`):

| Variable                                                            | Production value example                                                                       |
| ------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `APP_IMAGE`                                                         | `ghcr.io/sar-dev/agile:v0.0.3` — an immutable release tag, never `:latest`                     |
| `DATABASE_URL`                                                      | `postgres://postgres:<pg_password>@postgres:5432/app` — same password as `secrets/pg_password` |
| `APP_URL`                                                           | `https://example.com`                                                                          |
| `DOMAIN`                                                            | `example.com` (not in `.env.example`; Caddy reads it)                                          |
| `AUTH_SECRET`, `TOTP_ENC_KEY`, `AI_ENC_KEY`                         | Fresh random secrets (rotating them later invalidates codes/TOTP/AI keys)                      |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` | Your real mail provider; `SMTP_FROM` on a domain you control                                   |
| `RUSTFS_ENDPOINT`                                                   | `http://rustfs:9000` (server-side, inside Compose)                                             |
| `RUSTFS_PUBLIC_ENDPOINT`                                            | `https://files.example.com` (browser-facing, for upload URLs)                                  |
| `RUSTFS_ACCESS_KEY` / `RUSTFS_SECRET_KEY`                           | Strong credentials (the `rustfs` service reads the same values)                                |
| `DIAGRAMS_URL`                                                      | `https://diagrams.example.com` — the draw.io host; required for diagram editing               |

The `APP_NAME`, `APP_TAGLINE`, `APP_LOGO_URL` and `APP_PRIMARY_COLOR` lines are optional and can stay empty for now; [Branding](#branding-make-it-your-own) below shows how to use them.

Set `NODE_ENV=production` and leave the `TRUST_PROXY` line alone: Compose forces `TRUST_PROXY=1` on the app container because Caddy is the only ingress and overwrites `X-Forwarded-For`.

### B4. Define the command prefix, then pull (or build) the image

Every later step needs the same prefix. Run commands from the deployment folder, and redefine it in each new shell:

```bash
COMPOSE="docker compose --env-file .env.production -f docker/docker-compose.yml"
```

The image was already pulled in B1; pull again whenever you change `APP_IMAGE`:

```bash
docker pull "$(grep '^APP_IMAGE=' .env.production | cut -d= -f2-)"
```

### B5. Start the data services, then migrate

```bash
$COMPOSE up -d postgres rustfs
$COMPOSE ps                       # postgres should become (healthy)
$COMPOSE run --rm app node migrate.js
```

Migrations are a separate one-off container on purpose — the app never migrates itself on boot, so a bad migration cannot break a running server.

### B6. Create the first workspace and owner

```bash
$COMPOSE run --rm app node cli.js create-workspace \
  --name "My Workspace" --owner-email you@example.com --owner-name "Your Name"
```

Once a system admin exists, the same creation is also available in the UI at `/admin/workspaces` (**New workspace**); the CLI remains the bootstrap path for the first workspace and admin.

### B7. (Recommended) Make that owner a system admin

System admins reach `/admin` without a workspace membership. 2FA enrollment is optional for admins: pre-enroll here, skip it and sign in with the emailed code alone, or let the admin enable it later in Account → Security. Once enrolled, every sign-in also requires the TOTP/recovery step:

```bash
$COMPOSE run --rm app node cli.js promote-admin --email you@example.com
$COMPOSE run --rm app node cli.js setup-admin-2fa --email you@example.com
```

Hand the printed authenticator URI/secret and the one-time recovery codes to the admin over a secure channel.

### B8. Start the app

```bash
$COMPOSE up -d app worker caddy
$COMPOSE ps                       # app (healthy), worker and caddy running
```

### B9. Verify

```bash
curl -fsS http://127.0.0.1:4000/api/health     # direct to the app (loopback)
curl -I https://example.com                    # through Caddy/TLS
```

Then open `https://example.com`, sign in with the email code sent to B6's owner, and smoke-test: create an issue, attach a file. Caddy obtains certificates automatically once both DNS names resolve to the host and port 80 is reachable; until then the HTTPS check will fail while the direct loopback check passes.

## After the first launch

The stack being up is not the finish line — nobody can use an empty install until the first sign-in works. The app is invitation-only: there is no “create account” button anywhere, by design.

**Local demo stack (Part A, after A3)**

1. Open <http://localhost:4000> and choose **Sign in**.
2. Enter `owner@example.test`, then read the six-digit code from Mailpit at <http://localhost:11125> and enter it. You land in the `MASS` workspace.
3. Look around: **Projects** shows `LK`, `ALT`, `FOM` and `KIKU` (each with a board, backlog, an active sprint and reports), **Wiki** shows space `HANDBOOK` (the MASS Handbook), and **Meetings** has “MASS weekly”.
4. Smoke-test freely — it is throwaway data: create an issue with **+ Create** (or press `C`), add a comment, attach a file, and edit + publish the wiki page. Reset everything any time with A4 (`down -v`, then A1 + A3 again).
5. To try other roles, sign out (avatar menu) and sign in as `member@example.test` or `viewer@example.test`, fetching each code from Mailpit the same way.

**Production (Part B, after B9)**

1. Open `https://<domain>` and choose **Sign in**. Enter the owner email from B6; a six-digit code is sent by email (valid 10 minutes, five attempts — use **Resend** after the cooldown if needed). This also verifies your SMTP settings end-to-end; if no code arrives, run `$COMPOSE run --rm app node cli.js test-email --to you@example.com` and check spam/credentials (see Troubleshooting).
2. Enter the code. If you pre-enrolled 2FA in B7, the next sign-in step asks for a six-digit authenticator code (or a recovery code): first add the B7 secret to an authenticator app. Confirm `/admin` loads.
3. You land in the empty workspace created in B6. Create the first project from the home/projects empty state (**Create your first project**) — a name plus a short key such as `DEMO`.
4. Invite your team: **Settings → Members** (owners only) sends an email invite. Each person opens the link, confirms their email, chooses a name and accepts; nobody needs a CLI step. People who already have an account sign in first, then open the invite link.
5. Smoke-test the moving parts: create an issue (top-bar **+ Create** or `C`), comment on it, attach a file (this exercises RustFS and the `files.<domain>` presigned URLs), and publish a wiki page.
6. Optional: make it look like your product with your own name, logo and colour — see [Branding](#branding-make-it-your-own). Project icons need no setup: an owner or project lead picks one in **Project settings → Icon**.
7. Optional but recommended owner setup: **Account → Profile** for language (English/日本語), **Account → Security** to enable 2FA on the owner account, and **Settings → AI** only if you will use the AI features (you bring your own AI server; see `runbook.md`).
8. Protect the keys before inviting real users: back up `.env.production` and `secrets/pg_password` somewhere safe and offline — losing `TOTP_ENC_KEY` locks out stored 2FA secrets, losing `AI_ENC_KEY` makes saved AI keys unreadable, and a changed Postgres password no longer matches the volume. Take the first backup now (`scripts/backup.sh` + `scripts/backup-rustfs.sh`, copy both off the host) and schedule it as in the Day-2 table below.

## Branding: make it your own

Your deployment can carry your product's name, logo, colour and tagline instead of ours. The settings are read at runtime from `.env.production` by the published image, so there is no rebuild and no fork, and the same four variables work for the local stack and a server. Everyone who signs in sees the result on the landing page, the sign-in screens, browser tabs and the installed app. Unset variables keep the shipped defaults, so an existing deployment looks the same until you set one.

| Variable            | What it changes                                                          | Rules                                                       | Default when unset |
| ------------------- | ------------------------------------------------------------------------ | ----------------------------------------------------------- | ------------------ |
| `APP_NAME`          | Navbar, sign-in cards, tab title and installed-app name, in every locale | 1–40 characters, no control characters                      | `Agile`            |
| `APP_TAGLINE`       | Tab title suffix and installed-app description                           | Up to 120 characters                                        | Shipped strings    |
| `APP_LOGO_URL`      | Logo shown at 24 px in the navbar and sign-in cards                      | A path on this site, or a URL on the `APP_URL`/files origin | `/logo.svg`        |
| `APP_PRIMARY_COLOR` | Buttons, links, focus rings and the browser theme colour                 | `#rrggbb` only; dark enough for white button text           | `#0f766e`          |

**Steps** (run from the deployment folder, with the `$COMPOSE` prefix from B4):

1. In `.env.production`, set for example `APP_NAME=Acme Work`, and optionally `APP_TAGLINE` and `APP_PRIMARY_COLOR=#2563eb`.
2. Put your logo at `./branding/logo.svg`, beside `.env.production`, and set `APP_LOGO_URL=/branding/logo.svg`. PNG and SVG both work; keep the artwork legible at 24 px. Create the folder yourself first (`mkdir -p branding`): if it is missing, Docker creates it owned by root.
3. Recreate the app service: `$COMPOSE up -d app`. Postgres and the worker are untouched.
4. Hard-refresh once. The browser, or the installed app's service worker, may still show the old name and logo.

```bash
mkdir -p branding && cp /path/to/your-logo.svg branding/logo.svg
$COMPOSE up -d app
```

Good to know:

- **Logos are checked.** A logo must be a path on this site (such as `/branding/logo.svg`) or a full URL on the `APP_URL` or `files.` origin. Anything else is ignored and the default logo is shown. On a host without a bind mount (for example Vercel, see [`vercel.md`](vercel.md)), host the image on one of those origins and point `APP_LOGO_URL` at it.
- **The name is one proper noun.** It is not translated, so English and Japanese users see the same name.
- **Email sender** is separate: set the display name in `SMTP_FROM`, for example `Acme Work <no-reply@acme.example>`.
- **Not branded:** the favicon and the installed-app icon files keep their defaults, and there is no per-workspace branding, because the landing page and workspace picker belong to the whole instance.
- **Project icons** are the members' side of the same idea: a workspace owner or project lead picks a built-in icon or uploads a PNG, JPG or WebP of up to 256 KB in **Project settings → Icon**. They are stored in RustFS with your other attachments, so they are included in `scripts/backup-rustfs.sh`.

## Day-2 operations

All commands use the same `$COMPOSE` prefix from Part B (Part A uses its own from A4).

| Task                | Command(s)                                                                                                                        |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Status / health     | `$COMPOSE ps` · `curl -fsS https://<domain>/api/health`                                                                           |
| Logs                | `$COMPOSE logs -f app worker caddy` (add a service name to limit)                                                                 |
| Restart one service | `$COMPOSE restart app`                                                                                                            |
| Stop everything     | `$COMPOSE down` (volumes and data are kept)                                                                                       |
| Update              | `scripts/backup.sh`, pull the new tag, set `APP_IMAGE`, `$COMPOSE run --rm app node migrate.js`, then `$COMPOSE up -d app worker` |
| Rollback            | Set `APP_IMAGE` back, `$COMPOSE up -d app worker` (DB restore only if a migration was destructive — see `runbook.md`)             |
| Backup              | `scripts/backup.sh` (Postgres) and `scripts/backup-rustfs.sh` (attachments); copy both off-host — see `runbook.md`                |
| Send a test email   | `$COMPOSE run --rm app node cli.js test-email --to you@example.com`                                                               |
| Change branding     | Edit the `APP_NAME` / `APP_TAGLINE` / `APP_LOGO_URL` / `APP_PRIMARY_COLOR` lines, then `$COMPOSE up -d app` (no migration)        |

Never run `docker compose down -v` on a production host: `-v` deletes the database and attachment volumes.

## Troubleshooting

| Symptom                                                             | Likely cause and fix                                                                                                                                                                                                                                                                              |
| ------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App exits immediately; logs mention connecting to `localhost:55432` | `.env.production` missing or `DATABASE_URL` still has the host-dev value. Containers must use `@postgres:5432` (B3), and every command needs `--env-file .env.production` (rule 2).                                                                                                               |
| `postgres` unhealthy, password authentication failed                | `secrets/pg_password` changed after the volume was created. Postgres only reads it on first init: restore the original value, or (data loss) `down -v` and recreate.                                                                                                                              |
| `image "…" not found` / pull access denied                          | `APP_IMAGE` unset or the pull/build step (B4) was skipped. Check with `grep '^APP_IMAGE=' .env.production`.                                                                                                                                                                                       |
| `port is already allocated` (80/443/4000)                           | Another stack or service owns the port. The Compose project name `jira-wiki` is fixed in the compose file, so two deployment folders cannot run side by side on one host without editing `name:` — stop the other stack first.                                                                    |
| HTTPS certificate errors / site unreachable                         | DNS for `<domain>` **and** `files.<domain>` must point at the host, and port 80 must be reachable for Caddy's ACME challenge. `DOMAIN` in `.env.production` must match `APP_URL`.                                                                                                                 |
| Attachments fail with 403                                           | `RUSTFS_PUBLIC_ENDPOINT` is not `https://files.<domain>`, or the `files.` DNS record is missing. Do not “fix” the Caddyfile with `handle_path` — path stripping breaks S3 signatures.                                                                                                             |
| Login emails never arrive                                           | Wrong `SMTP_*` in `.env.production`. Send a test with `cli.js test-email` (table above); in dev, read the code in Mailpit at `http://localhost:11125` instead.                                                                                                                                    |
| Workers/mail stop after an update                                   | The `worker` service was not recreated: always `up -d app worker` together after updating `APP_IMAGE`.                                                                                                                                                                                            |
| Users still see the old app after an update                         | The installable app's service worker caches the previous version until the next visit; see “Installable app (PWA)” in `runbook.md`.                                                                                                                                                               |
| Logo missing, or name/colour unchanged                              | Recreate the app (`$COMPOSE up -d app`) and hard-refresh. For the logo, check the file is in `./branding` beside `.env.production`, `APP_LOGO_URL` starts with `/branding/` (or is a URL on the `APP_URL`/files origin), and the colour is `#rrggbb`. See [Branding](#branding-make-it-your-own). |

## See also

- [`env.md`](env.md) — every variable, its default, and which are secret (including the branding variables)
- [`runbook.md`](runbook.md) — releases, rollback policy, backup/restore detail, PWA checks, Jira/Confluence migration
- [`glossary.md`](glossary.md) — unfamiliar terms (TLS, reverse proxy, secrets)
- `README.md` — host-side development, demo data, screenshots and e2e tests
