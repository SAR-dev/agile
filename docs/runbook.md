# Runbook (operations guide)

This guide is for people running Agile on a server (self-hosted Docker setup).

It covers the day-2 work: releases, backups/restores, rollback, health checks, and operational troubleshooting. If you're doing the **first install**, start with [Run Agile with Docker](docker.md) first, then come back here.

> **Tip:** If a term is unfamiliar, the [Glossary](glossary.md) can help.

## Quick navigation

| I want to... | Go to |
| --- | --- |
| Do the first-time setup | [First setup](#first-setup) |
| Publish/deploy a new version | [Release](#release) |
| Check the installable app (PWA) after a release | [Installable app (PWA)](#installable-app-pwa) |
| Back up or restore data | [Backup and restore](#backup-and-restore) |
| Undo a bad release | [Rollback](#rollback) |
| Monitor or debug the running app | [Operations](#operations) / [Debugging](#debugging) |

---

## Deployment notes (important)

- **All published ports bind to loopback.** Put an HTTPS proxy (for example a [Cloudflare Tunnel](cloudflare.md)) in front of the app; Postgres/RustFS stay on the Docker network.
- **Migrations are manual.** Never rely on app startup to run migrations.
- **Pin image tags.** Use immutable release tags (not `:latest`) in production.
- **Never run `docker compose down -v` on production.** It deletes DB and attachment volumes.

---

## Quick start with the published image

Every release publishes `ghcr.io/sar-dev/agile:<tag>` (and `:latest` for stable releases). This is the short version of [First setup](#first-setup).

```bash
# 0) Extract deployment files from the published image (no repo checkout needed)
mkdir agile && cd agile
docker pull ghcr.io/sar-dev/agile:v0.0.3
docker run --rm --user root -v "$PWD:/out" ghcr.io/sar-dev/agile:v0.0.3 cp -rp /deploy/. /out/

# 1) Create env + DB password secret
cp .env.example .env.production          # fill in real values (see docs/env.md in the repo)
mkdir -p secrets && printf '%s\n' '<db password>' > secrets/pg_password
# In .env.production set at least:
#   APP_IMAGE=ghcr.io/sar-dev/agile:v0.0.3
#   DATABASE_URL=postgres://postgres:<db password>@postgres:5432/app
#   APP_URL=https://<domain>  DOMAIN=<domain>
#   AUTH_SECRET=... TOTP_ENC_KEY=... AI_ENC_KEY=...
#   SMTP_*  RUSTFS_* (RUSTFS_PUBLIC_ENDPOINT=https://files.<domain>)

# 2) Pull the image and define a compose prefix
docker pull "$(grep '^APP_IMAGE=' .env.production | cut -d= -f2-)"
COMPOSE="docker compose --env-file .env.production -f docker/docker-compose.yml"

# 3) Start data services and run migrations
$COMPOSE up -d postgres rustfs
$COMPOSE run --rm app node migrate.js

# 4) Create first workspace + system admin
$COMPOSE run --rm app node cli.js create-workspace --name "My Workspace" --owner-email you@example.com --owner-name "You"
$COMPOSE run --rm app node cli.js promote-admin --email you@example.com
$COMPOSE run --rm app node cli.js setup-admin-2fa --email you@example.com   # optional

# 5) Start the app
$COMPOSE up -d app worker
```

Open `https://<domain>` (your HTTPS proxy terminates TLS; see [cloudflare.md](cloudflare.md)).

The image includes `server.js`, `worker.js`, `cli.js`, `migrate.js`, the bundled importer (`import.js`), and the deployment bundle under `/deploy`.

**Upgrade (short version):** back up, pull new tag, set `APP_IMAGE`, run migrations, then `up -d app worker`.  
**Rollback (short version):** set previous `APP_IMAGE`, then `up -d app worker` (restore DB only if needed).

> **Breaking change at v1.0.0 (squashed migration history)**
>
> Databases created before v1.0.0 cannot apply the new baseline in place. To upgrade such a database:
> 1. Take a backup
> 2. Create a fresh empty database
> 3. Apply new migrations against the empty DB
> 4. Restore a **data-only** dump from the old DB (exclude `drizzle.__drizzle_migrations`)
> 5. Start the app and verify `/api/health`
>
> Fresh installs are not affected.

---

## draw.io (diagram editing)

Diagram editing is a required feature in production.

- Run the `drawio` service behind your HTTPS proxy on its own host.
- Set `DIAGRAMS_URL` to that HTTPS URL.
- If diagrams fail to open, check: container health, DNS/host routing, and that `DIAGRAMS_URL` matches the actual origin exactly.

---

## First setup

For the full step-by-step first install, use [Run Agile with Docker](docker.md) (Part B). This is the condensed operator checklist:

1. Extract the deployment bundle (or use a checkout) and configure `.env.production` (secrets, domain, SMTP, storage, etc.).
2. Create `secrets/pg_password` and protect it (`chmod 600`).
3. Pull the image and pin `APP_IMAGE` to an immutable release tag.
4. Run migrations: `$COMPOSE run --rm app node migrate.js`.
5. Create the first workspace: `cli.js create-workspace ...`
6. Start services: `$COMPOSE up -d app worker`.
7. Promote the first system admin: `cli.js promote-admin --email ...`
8. (Optional) Pre-enroll admin 2FA: `cli.js setup-admin-2fa --email ...`

### Upgrading: system admins leave every workspace

A system admin holds no workspace membership. The migrations block new ones but do not remove existing rows, and the app already ignores them. After `migrate.js`:

1. List them: `$COMPOSE run --rm app node cli.js admin-memberships`
2. Where the admin is the only active owner, appoint another account (a different email): `cli.js set-owner --workspace <slug> --email <email> [--name "<name>"]`
3. Remove the rest: `cli.js remove-admin-memberships --email <admin email>`. This also removes project and space memberships, revokes pending invites and API tokens, and clears the calendar feed link. Reassign the automation rules it lists.

Setup links used to be shown to the admin who created a workspace. Check the audit log for `workspace:create` and the sessions of those owners if a link may have been misused.

For local development, use `scripts/stack.sh dev up` (see [Run Agile with Docker](docker.md), Part A).

---

## Release

### CI (what must be green)

CI runs on pull requests to `develop` and `main`, pushes to `main`, published releases and manual dispatch. It validates lint and typecheck, tests, the Docker image, screenshots and the Compose stack, behind a final `CI passed` gate. It does not run Playwright, so run `pnpm e2e` yourself.

Use `CI passed` as the required status check on protected branches.

### Publishing a release

- Releases are cut from `main`.
- `scripts/release.sh` refuses to run if HEAD is not on `origin/main`.
- Publishing a GitHub release triggers the release workflow; once checks pass, the image is published to GHCR.
- The release tag is also used for the PWA service worker version stamp.

Manual build/push example:

```bash
docker login ghcr.io
scripts/release.sh --version v0.0.3 --push --latest
```

Omit `--push` for a local build. Set `IMAGE_NAME` / `REGISTRY` if needed.

### Server rollout (recommended order)

1. **Back up** first (`scripts/backup.sh`) and copy the dump off-host.
2. Pull the new image tag and update `APP_IMAGE`.
3. Run migrations (one-off):
   ```bash
   docker compose --env-file .env.production -f docker/docker-compose.yml run --rm app node migrate.js
   ```
4. Restart app + worker:
   ```bash
   docker compose --env-file .env.production -f docker/docker-compose.yml up -d app worker
   ```
5. Wait for `/api/health` to return `200`.
6. Smoke test: sign in, open a board, create/delete a test ticket.
7. Verify email (for example `node cli.js test-email --to <address>`).

---

## Installable app (PWA)

Agile is installable as a PWA (desktop/mobile). No extra deployment component is required.

### Requirements

- Serve the app over **HTTPS** (your HTTPS proxy handles this).
- Do not block or rewrite `/sw.js`, `/manifest.webmanifest`, `/offline.html`, or `/icons/*`.
- Keep `/sw.js` non-aggressively cached (`no-cache` is expected).

### How updates work

Each release stamps the service worker with the release version. Browsers pick up the new worker on the next visit and clean up old caches automatically.

Builds without `release.sh` are stamped `dev`.

### After-release checks (quick)

1. Open `https://<domain>/manifest.webmanifest` (name/icons look right).
2. Open `https://<domain>/sw.js` and confirm the version is your release tag (not `__APP_VERSION__`, not `dev`).
3. In Chrome DevTools → Application:
   - Manifest has no errors
   - Service worker is activated/running
4. In Network tab, enable Offline and reload: you should see the offline page (not private workspace content).

### PWA troubleshooting

| Symptom | Likely cause / fix |
| --- | --- |
| No install option | Not HTTPS, private window, or manifest/icon errors |
| `sw.js` shows `__APP_VERSION__` | Image wasn't built via the normal Docker build path; rebuild with `scripts/release.sh` |
| `sw.js` shows `dev` in production | Built without `APP_VERSION`; rebuild with a release tag |
| Users see old version | `/sw.js` may be cached by a proxy/CDN; users can close/reopen the app |
| User reports stale data | SW doesn't cache workspace data; investigate normal app/data tickets |

### PWA rollback/removal notes

- **Rollback:** normal app rollback works. The older image contains its own SW version stamp.
- **Emergency disable:** deploy an image whose `sw.js` unregisters itself. Deleting `sw.js` alone is not enough for already-installed clients.

---

## Migrating from Jira and Confluence

The importer runs on the server (CLI), not over HTTP.

### Prerequisites

- Source credentials in environment variables (Atlassian Cloud/Data Center as applicable)
- A **fresh, empty workspace** for rehearsals and cutover
- Enough disk for import cache/attachments

### Common commands

```bash
# Dry run (no writes)
node cli.js import --source jira --input <dir|csv> --workspace <slug> --dry-run
node cli.js import --source confluence --input <dir> --workspace <slug> --dry-run

# Import (idempotent)
node cli.js import --source jira --input <dir|csv> --workspace <slug> --user <owner-email> --verify
node cli.js import --source confluence --input <dir> --space-key DOCS --workspace <slug> --user <owner-email>
node cli.js import --source confluence --base-url https://site.atlassian.net --space-key DOCS --workspace <slug> --user <owner-email>
node cli.js import --source jira --base-url https://site.atlassian.net --project ENG --workspace <slug> --user <owner-email> --create-users
```

From a source checkout, `pnpm run import <options>` builds the importer and runs it (plain `pnpm import` is a different, built-in pnpm command). REST imports take `--base-url` instead of `--input`; dry runs need `--input`. A Jira CSV import does not bring ticket links or attachments, so use REST when you need them.

### Try it with demo data

A synthetic Jira project and Confluence space are committed in `tests/import/fixtures/demo/small/`. To import them into a local database from a source checkout (Postgres and object storage running, `.env` filled in):

```bash
pnpm migrate && pnpm seed          # creates the "demo" workspace and owner@example.test
pnpm storage:ensure                # attachments need the bucket
pnpm import:build

node cli.js import --source jira --input tests/import/fixtures/demo/small --workspace demo --dry-run
node cli.js import --source jira --input tests/import/fixtures/demo/small --workspace demo --user owner@example.test --verify
node cli.js import --source confluence --input tests/import/fixtures/demo/small --workspace demo --user owner@example.test
```

To exercise the REST path, start the mock Atlassian server in another terminal with `pnpm import:mock --port 4010`, then replace `--input <dir>` with `--base-url http://localhost:4010`, adding `--project ENG` (Jira) or `--space-key DOCS` (Confluence). Use a fresh workspace, so the result is not mixed with an earlier CSV import.

For larger sets, run `pnpm import:fixtures --size medium --seed 42` (or `large`).

### Rehearsal checklist

1. Restore a production-shaped backup into a scratch DB.
2. Run a full import into a fresh workspace.
3. Record timing, object storage growth, and the generated report.
4. Verify counts and spot-check tickets/pages/attachments.
5. Repeat until two runs produce consistent results.

### Cutover checklist

1. Announce maintenance and make the source read-only.
2. Take a fresh backup.
3. Run final import (or delta update) and verify.
4. Invite users through Agile's normal invite flow.

### Rollback (migration-specific)

Imported content lives in its own workspace, so you can archive that workspace and keep using the source system. If shared data was affected, restore the pre-cutover backup.

---

## Backup and restore

### Backups

- **Postgres:** `scripts/backup.sh` creates `pg_dump -Fc` backups (default `backups/`).
- Use `scripts/backup.sh --prune` to prune old local dumps (keep off-host copies too).
- Schedule nightly backups and alert on failures.
- **RustFS/object storage:** `scripts/backup-rustfs.sh` mirrors the bucket (attachments are not in the Postgres dump).

> The Postgres dump contains encrypted AI API keys. Restoring to another server requires the same `AI_ENC_KEY`.

### Restore

- **Verify safely (non-destructive):** `scripts/restore.sh <backup.dump>` restores into a scratch DB.
- **Replace production (destructive):** `scripts/restore.sh <backup.dump> --replace` (requires typing `replace`).

The replace flow stops app/worker, restores, then starts them again.

### Restore testing (do this regularly)

A backup you never restored is not a backup. Test monthly:
- Restore latest dump to scratch
- Check login, tickets, and an attachment restored from RustFS mirror
- Record the result

---

## REST API (v1)

- Base path: `/api/v1`
- OpenAPI spec: `/api/v1/openapi.json`
- Auth: workspace-scoped bearer tokens (`Authorization: Bearer agt_...`), read/write scopes
- Tokens are shown once, stored hashed, revocable immediately

Example:

```bash
curl -H "Authorization: Bearer $TOKEN" https://<domain>/api/v1/workspaces/<slug>/projects/<KEY>/tickets?open=1
```

Create ticket example:

```bash
curl -X POST -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"title":"From CI","type":"task","priority":"high"}' \
  https://<domain>/api/v1/workspaces/<slug>/projects/<KEY>/tickets
```

---

## Rollback

1. Set `APP_IMAGE` back to the previous release tag.
2. Recreate app + worker:
   ```bash
   docker compose --env-file .env.production -f docker/docker-compose.yml up -d app worker
   ```
3. Check `/api/health`.

Only restore a DB backup if a migration caused destructive/data-breaking changes. Never use `down -v` during rollback.

---

## Operations

- **Health:** `https://<domain>/api/health` (`200` healthy, `503` when DB check fails)
- **Logs:** JSON to stdout (Compose log rotation configured)
- **Worker:** handles email jobs, digests/sweeps, cleanup (and related background work)
- **Secret rotation:** rotating `AUTH_SECRET`, `TOTP_ENC_KEY`, or `AI_ENC_KEY` has user-impacting consequences (sessions/codes/2FA/AI keys) — plan accordingly
- **Image/video/virus settings:** configured in admin settings; some processing runs in worker

---

## Error reporting

Optional and off by default. The app and worker send errors to a Sentry-compatible server; the Compose overlay `docker/docker-compose.errors.yml` runs [Bugsink](https://www.bugsink.com/docs/) beside the stack.

**Sent:** server errors caught by Next.js, every `error` or `fatal` log call from the app logger and the worker, and uncaught exceptions. Each event holds the error type, message, stack and log message. Email addresses and failed-query values are removed; request data, users and log fields are never sent.

**Not sent:** browser errors, `warn` logs, `console.error` calls, and `cli.js` or `migrate.js` failures.

Set it up (production; for the other stacks use `bash scripts/stack.sh <mode> -f docker/docker-compose.errors.yml` in place of `$dc`):

```bash
dc="docker compose --env-file .env.production -f docker/docker-compose.yml -f docker/docker-compose.errors.yml"

# 1. In .env.production set BUGSINK_SECRET_KEY, BUGSINK_ADMIN_PASSWORD and BUGSINK_DB_PASSWORD.

# 2. Create Bugsink's database, once, with the same password as BUGSINK_DB_PASSWORD.
$dc up -d --wait postgres
$dc exec postgres psql -U postgres \
  -c "CREATE ROLE bugsink LOGIN PASSWORD '<BUGSINK_DB_PASSWORD>'" \
  -c "CREATE DATABASE bugsink OWNER bugsink"

# 3. Start Bugsink.
$dc up -d bugsink
```

4. Open `http://localhost:8000` (`8100` on the local stack, `8200` on the prod stack from `stack.sh`), log in as `admin`, and create a project.
5. Copy its DSN into `SENTRY_DSN`, replacing `localhost:<port>` with `bugsink:8000`.
6. Recreate the app and worker: `$dc up -d app worker`.

The image must be built from a version that includes error reporting.

- The dashboard binds to loopback. On a remote server use an SSH tunnel: `ssh -L 8000:localhost:8000 user@server`.
- `scripts/backup.sh` does not dump the `bugsink` database.
- To turn reporting off, clear `SENTRY_DSN`, recreate `app` and `worker`, then run `$dc stop bugsink`.

---

## Debugging

### Logs

App/worker logs are JSON (pino). In production the default level is `info`.

```bash
docker compose --env-file .env.production -f docker/docker-compose.yml logs -f app worker
```

Tips:
- Look for `Unexpected server action failure` for unexpected action errors.
- Job traces can be followed via request/job IDs (`x-request-id` / `requestId`).

### Failed jobs (pg-boss)

```sql
select name, state, retry_count, created_on, completed_on, output
from pgboss.job
where state in ('failed', 'retry')
order by created_on desc
limit 20;
```

### Slow queries (dev/scratch only)

```sql
ALTER DATABASE app SET log_min_duration_statement = '200ms';
```

Use on production-shaped data with care (and never casually on real production data with sensitive params). Reset with:

```sql
ALTER DATABASE app RESET log_min_duration_statement;
```

### Reproducing locally

```bash
bash scripts/stack.sh dev up
pnpm migrate
pnpm seed
pnpm dev
```

Run a single test file with:

```bash
pnpm vitest run tests/<path>
```

### Running the built app in a local Docker stack

`scripts/stack.sh local up` builds the app and worker images from this
checkout (`jira-wiki:local`) and runs the full production stack beside the dev
stack on its own ports (app `:4800`, RustFS `:9100`, Mailpit `:11126`).
Stop it with `scripts/stack.sh local down`. Two caveats:

- The default `APP_PORT=4100` may sit inside a Windows Hyper-V port exclusion
  range (`netsh interface ipv4 show excludedportrange protocol=tcp`). If the
  app container cannot bind, change `APP_PORT` / `APP_URL` in
  `.env.docker-local` (e.g. to `4800`) before `up`.
- Production refuses to start with the dev-default `RUSTFS_ACCESS_KEY` /
  `RUSTFS_SECRET_KEY`. Put random values in `.env.docker-local`; the RustFS
  service reads the same two variables, so one edit configures both sides.

To run the stack with the seeded data, copy it from the dev database (custom
format dump; stop the containers first so the drop can succeed):

```bash
DEV="docker compose -p jira-wiki-dev --env-file .env -f docker/docker-compose.yml -f docker/dev-host-ports.yml --profile dev"
LOC="docker compose -p jira-wiki-local --env-file .env.docker-local -f docker/docker-compose.yml -f docker/docker-compose.build.yml --profile dev"

$DEV exec -T postgres pg_dump -U postgres -Fc app > /tmp/app.dump
$LOC stop app worker
$LOC exec -T postgres psql -U postgres -d postgres -c 'DROP DATABASE IF EXISTS app' -c 'CREATE DATABASE app'
$LOC exec -T postgres pg_restore -U postgres -d app < /tmp/app.dump
$LOC start app worker
curl -s http://127.0.0.1:4800/api/health   # expect {"status":"ok", ...}
```

---

## Production verification checklist

Run this on an isolated Compose project before a major release (in addition to automated tests).

| Check | Expected result |
| --- | --- |
| Runbook smoke | Migrate + CLI bootstrap + admin login + invite/accept + ticket create/archive works |
| Headers | Security headers/CSP present on app pages and API routes |
| `files.` host | Upload/download via signed URLs works through the HTTPS proxy with path and `Host` unchanged |
| Worker restart | Queued job is delivered after worker restart |
| Backup/restore | Restored scratch DB works; attachment restore works |
| Rollback | Previous → next → previous image works; health returns 200 |
| Health | 200 normally, 503 when Postgres is stopped, 200 after recovery |

Also run the `E2E_LOAD=1` load check before major releases when applicable.

## Saved AI chats

Project chat questions and replies are stored as plain text in `ai_chats` and `ai_chat_messages`, so database backups contain them. The daily cleanup deletes chats 90 days after their last message. A person also keeps only their 50 latest chats per project, and leaving or being removed from a workspace deletes their chats there at once.

Deleting a chat does not remove it from dumps taken earlier: it stays until those backups are pruned, and restoring one brings it back until the next cleanup or deletion. Treat dumps as sensitive data.
