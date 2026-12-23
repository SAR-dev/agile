# Runbook

This guide covers self-hosted deployment on one Docker host. It is for whoever operates the server, and it assumes basic comfort with a terminal; unfamiliar terms are in `glossary.md`. For the step-by-step launch itself (local dev stack or first server setup), start with [`docker.md`](docker.md).

| I want to...                              | Go to                 |
| ----------------------------------------- | --------------------- |
| Set up the app for the first time         | First setup           |
| Publish a new version                     | Release               |
| Check the installable app after a release | Installable app (PWA) |
| Protect or recover data                   | Backup and restore    |
| Undo a bad release                        | Rollback              |
| Monitor the running app                   | Operations            |

Caddy is the only service with public interface ports; the app binds loopback and Postgres/RustFS stay on the Compose network. The dev profile also publishes Mailpit on loopback.

## Quick start with the published image

Every release publishes `ghcr.io/sar-dev/agile:<tag>` (and `:latest` for stable releases). Pin an immutable tag; `:latest` is only for trying it out. This is the short version of "First setup" below.

```bash
# 0. Deployment files, extracted from the published image (no checkout needed).
mkdir agile && cd agile
docker pull ghcr.io/sar-dev/agile:v0.0.3
docker run --rm --user root -v "$PWD:/out" ghcr.io/sar-dev/agile:v0.0.3 cp -rp /deploy/. /out/

# 1. Files: .env.production and the database password.
cp .env.example .env.production          # fill in real values (see env.md)
mkdir -p secrets && printf '%s\n' '<db password>' > secrets/pg_password
# In .env.production set at least:
#   APP_IMAGE=ghcr.io/sar-dev/agile:v0.0.3
#   DATABASE_URL=postgres://postgres:<db password>@postgres:5432/app
#   APP_URL=https://<domain>  DOMAIN=<domain>
#   AUTH_SECRET=... TOTP_ENC_KEY=... AI_ENC_KEY=... SMTP_* RUSTFS_* (RUSTFS_PUBLIC_ENDPOINT=https://files.<domain>)

# 2. Pull and use the image (compose substitutes APP_IMAGE from --env-file).
docker pull "$(grep '^APP_IMAGE=' .env.production | cut -d= -f2-)"
COMPOSE="docker compose --env-file .env.production -f docker/docker-compose.yml"

# 3. Database and object storage, then migrations.
$COMPOSE up -d postgres rustfs
$COMPOSE run --rm app node migrate.js

# 4. First workspace and system admin.
$COMPOSE run --rm app node cli.js create-workspace --name "My Workspace" --owner-email you@example.com --owner-name "You"
$COMPOSE run --rm app node cli.js promote-admin --email you@example.com
$COMPOSE run --rm app node cli.js setup-admin-2fa --email you@example.com   # optional: hand the URI and codes to the admin

# 5. Serve it.
$COMPOSE up -d app worker caddy
```

Open `https://<domain>` (Caddy gets a certificate automatically once DNS points at the server). Without `DOMAIN` it serves `localhost` over plain HTTP.

The image contains `server.js`, `worker.js`, `cli.js`, `migrate.js` and the bundled `import.js` (see the migration section below), plus the deployment bundle under `/deploy` (Compose files, `Caddyfile`, `.env.example`, operator scripts) that step 0 extracts. Attachments need `RUSTFS_PUBLIC_ENDPOINT` reachable from browsers, normally `https://files.<domain>` through the same Caddy instance.

**Upgrade**: run `scripts/backup.sh`, pull the new tag, set `APP_IMAGE`, `$COMPOSE run --rm app node migrate.js`, then `$COMPOSE up -d app worker`. **Rollback**: set `APP_IMAGE` back and `$COMPOSE up -d app worker` (see "Rollback" below). Never deploy `:latest` to production.

> **Breaking change at v1.0.0 — squashed migration history.** Databases created before v1.0.0 carry the old 67-entry Drizzle journal and cannot apply the new four-file baseline in place (`migrate.js` fails on existing tables). To upgrade such a database: take the backup, create a fresh empty database, apply the new migrations (`$COMPOSE run --rm app node migrate.js` against the empty database — or, on Vercel, deploy against an emptied/new Neon database, since `vercel-build` migrates at build time), restore a data-only dump of the old database **excluding** the `drizzle.__drizzle_migrations` table, then start the app and re-check `/api/health`. Fresh installs need none of this.


## draw.io (diagram editing)

Diagram editing is a required feature: every deployment runs the `diagrams` service (the draw.io image) behind Caddy at its own host, and sets `DIAGRAMS_URL` to that https URL (see `.claude/skills/deploy-selfhost/SKILL.md`). If diagrams fail to open, check that the container is up, that the host resolves and that `DIAGRAMS_URL` matches it exactly: the app only frames that origin.

## First setup

Step-by-step launch (env file, image, migrations, first workspace, verify) is in [`docker.md`](docker.md) Part B. The same steps condensed, using the `$COMPOSE` prefix defined in the quick start above:

1. Extract the deployment bundle from the published image (quick-start step 0), copy `.env.example` to `.env.production` and replace every placeholder (secrets, domain, SMTP). Caddy must be the only public ingress: Compose sets `TRUST_PROXY=1` on the app so rate limits trust `X-Forwarded-For`, which Caddy overwrites with the real client IP.
2. Create `secrets/pg_password` with the database password and restrict it to the deploy user. Never commit it.
3. Pull the image and set `APP_IMAGE` to an immutable release tag (never `latest`).
4. Apply migrations: `$COMPOSE run --rm app node migrate.js`.
5. Create the first workspace: `$COMPOSE run --rm app node cli.js create-workspace --name "<name>" --owner-email "<address>" --owner-name "<name>"`.
6. Start services: `$COMPOSE up -d app worker caddy`.
7. Grant the first system admin (server only): `$COMPOSE run --rm app node cli.js promote-admin --email "<address>"`. A system admin can sign in without a workspace membership; ordinary users need an invite.
8. Optional: pre-enroll admin 2FA with `$COMPOSE run --rm app node cli.js setup-admin-2fa --email "<address>"`. Hand the printed authenticator URI and one-time recovery codes to the admin. Enrollment is not required to sign in — a non-enrolled admin signs in with the emailed code alone; once enrolled (here or later in Account → Security), sign-in also requires the TOTP/recovery step.

For local development use `scripts/dev-up.sh` (see [`docker.md`](docker.md) Part A for the full local walkthrough, including sample data). It generates development-only `.env.production` and `secrets/pg_password` if absent and starts the `dev` profile with Mailpit at `http://localhost:11125`. If your stack publishes Mailpit's HTTP API on another port, run e2e with `MAILPIT_URL=http://127.0.0.1:<port> pnpm e2e`; the database connection for e2e comes from `DATABASE_URL`.

## Release

CI is a single workflow, `.github/workflows/ci.yml`. On every push to `main` or `develop` and every pull request it runs lint and typecheck, unit and integration tests, a Docker image build with a smoke test of the built image (migrations, CLI and app boot), the screenshot smoke and the Playwright suite, and a final `CI passed` job that fails unless all of them succeeded. Playwright runs Chromium on every push/PR, Firefox weekly (`e2e-firefox` job), and WebKit manually (the smoke specs need `E2E_WEBKIT=1` and an HTTPS base URL). The runners need a CJK font such as `fonts-noto-cjk`, or Japanese screenshots render as empty boxes. Make `CI passed` the required status check on `main` and `develop`.

Publishing a GitHub release runs the same workflow on the tagged commit. `release-guard` requires a `vX.Y.Z` (or `vX.Y.Z-suffix`) tag on a commit that is on `main`. Once `CI passed` is green, `publish-image` calls `scripts/release.sh --push` to publish `ghcr.io/<owner>/<repo>:<tag>` (plus `:latest` for stable releases). The image carries the deployment bundle at `/deploy`, so the source repository can be private while installs stay checkout-free.

Releases are cut from `main` only; `scripts/release.sh` refuses to run when HEAD is not on `origin/main`. To build and push from another machine, log in with `docker login ghcr.io` and run `scripts/release.sh --version v0.0.3 --push --latest`; omit `--push` to build locally. Set `IMAGE_NAME` / `REGISTRY` to use a different repository. The release version is also built into the installable app's service worker, so no manual version bump is needed (see "Installable app" below).

On the server:

1. `scripts/backup.sh` (copy the dump off the server).
2. Pull the new image tag, set `APP_IMAGE` to it.
3. Run migrations as a one-off container (never on app start): `docker compose --env-file .env.production -f docker/docker-compose.yml run --rm app node migrate.js`.
4. `docker compose --env-file .env.production -f docker/docker-compose.yml up -d app worker`; wait for `/api/health` to return 200.
5. Smoke test: sign in, open a board, create and delete a test issue.
6. Verify email with `EMAIL_TEST_TO=<your address> pnpm email:test` (or `node cli.js test-email --to <address>` in the container).

## Installable app (PWA)

People can install the workspace on their computer or phone (see `user-guide.md`). There is nothing extra to deploy or configure: the pieces ship inside the normal image. This section covers what to know as an operator.

**Requirements**

- The site must be served over HTTPS. Caddy already does this. Browsers refuse to install or run the service worker over plain `http://` (except on `localhost`).
- Caddy must pass `/sw.js`, `/manifest.webmanifest`, `/offline.html` and `/icons/*` to the app unchanged. The default Compose setup does. Do not add a long cache lifetime for `/sw.js`; the app sets `no-cache` on it deliberately.

**How updates reach people.** Every release is stamped with its version (the tag you pass to `scripts/release.sh --version`). The next time someone opens the app, their browser notices the new version, installs it in the background and removes the old cached files. No action is needed from users or from you, and no version number is edited by hand. Builds made without `release.sh` are stamped `dev`.

**After a release, check (about two minutes)**

1. Open `https://<domain>/manifest.webmanifest`. It should show the app name "Agile Workspace" and three icons.
2. Open `https://<domain>/sw.js`. The first lines should show your release tag in `const VERSION = "..."`, **not** `__APP_VERSION__` or `dev`.
3. In Chrome, open Developer Tools → **Application**. Under **Manifest** there should be no errors, and under **Service Workers** the worker should be "activated and running".
4. Turn on **Offline** in the Network tab and reload. You should see the "You're offline" page, not workspace content.

**Troubleshooting**

| Symptom                           | Likely cause and fix                                                                                                                                             |
| --------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| No install option in the browser  | Page is not on HTTPS, the user is in a private window, or the manifest or icons returned an error. Repeat check 1.                                               |
| `sw.js` shows `__APP_VERSION__`   | The image was not built from `docker/Dockerfile` (the build step stamps it). Rebuild with `scripts/release.sh`.                                                  |
| `sw.js` shows `dev` in production | The image was built without `APP_VERSION`. Rebuild with `scripts/release.sh --version <tag>`.                                                                    |
| Users still see an old version    | Check that `/sw.js` is not cached by a proxy or CDN (it should answer with `Cache-Control: no-cache`). Users can close and reopen the app to pick up the update. |
| A user reports stale data         | The worker never stores pages or data, so this is not the cause. Check the usual suspects: an outdated tab, or a failed save (see `user-guide.md`).              |

**Rollback.** Roll back the app as usual (see Rollback below). The older image carries its own version stamp, so browsers switch back to that worker and clear the newer one's cache automatically.

**Removing the feature.** If it ever has to be disabled in an emergency, deploy an image whose `public/sw.js` unregisters itself (call `self.registration.unregister()` in `activate`). Merely deleting the file leaves already-installed workers running.

## Migrating from Jira and Confluence

The importer lives in `lib/import`. It runs on the server like `create-workspace`, never over HTTP.

**Prerequisites**

- Source credentials in the environment only: `ATLASSIAN_BASE_URL`, `ATLASSIAN_EMAIL`, `ATLASSIAN_TOKEN` (Cloud) or a personal access token (Data Center).
- A **fresh, empty workspace** for every rehearsal and for cutover: `node cli.js create-workspace --name "Imported" --owner-email <you> --owner-name <you>`.
- A copy of the source export or API access, and enough disk for `import-cache/` plus attachments.

**Commands**

```bash
# Plan first (writes nothing)
node cli.js import --source jira --input <dir|csv> --workspace <slug> --dry-run
node cli.js import --source confluence --input <dir> --workspace <slug> --dry-run

# Import (idempotent; re-running skips what exists)
node cli.js import --source jira --input <dir|csv> --workspace <slug> --user <owner-email> --verify
node cli.js import --source confluence --input <dir> --space-key DOCS --workspace <slug> --user <owner-email>
node cli.js import --source confluence --base-url https://site.atlassian.net --space-key DOCS --workspace <slug> --user <owner-email>
node cli.js import --source jira --base-url https://site.atlassian.net --project ENG --workspace <slug> --user <owner-email> --create-users
```

**Rehearsal**

1. Restore a production-shaped backup into a scratch database (`scripts/restore.sh <dump>`), point a test instance at it.
2. Run the full import into a fresh workspace; record wall time, object-store growth and the report (`import-report-<timestamp>.json`).
3. Verify: counts against the source, every warning reviewed, attachments spot-checked, a sample of issues and pages opened in the browser.
4. Repeat from scratch at least twice; a rehearsal is only clean when two runs agree.

**Cutover**

1. Announce with an admin announcement (kind `maintenance`) and set the source sites read-only.
2. Take a backup (`scripts/backup.sh`) and keep the source read-only and untouched.
3. Run the final import (or `--update` for a delta) into the final workspace and run the verification report.
4. Invite people through the normal invite flow; no Atlassian passwords or 2FA are imported.

**Rollback**

The imported data lives in its own workspace: archive it from `/admin/workspaces` (system admin) and keep using the Atlassian sites. If a migration touched shared data, restore the pre-cutover backup with `scripts/restore.sh <dump> --replace`. Never run `docker compose down -v` or drop volumes.

## Backup and restore

- Nightly: `scripts/backup.sh` writes `pg_dump -Fc` files to `BACKUP_DIR` (default `backups/`), outside the Docker volume. Copy them to a second location. `scripts/backup.sh --prune` deletes local dumps older than 14 days; keep 8 weekly copies off-site.
- Schedule it on the host (for example `0 2 * * * cd /srv/agile && BACKUP_DIR=/srv/backups scripts/backup.sh --prune >> /var/log/agile-backup.log 2>&1`), and alert on a non-zero exit. The compose file deliberately does not run backups inside a container.
- The Postgres dump also contains the encrypted AI API keys: restoring it on a server needs the same `AI_ENC_KEY`, and rotating that key makes saved keys unreadable (workspace owners re-enter them in Settings → AI).
- RustFS: `scripts/backup-rustfs.sh` mirrors the private bucket to `$BACKUP_DIR/rustfs/<timestamp>` with the AWS CLI's `s3 sync` against `RUSTFS_ENDPOINT`; schedule it nightly alongside the Postgres dump. It never deletes remote objects. This is not covered by the Postgres dump.
- Restore a copy for verification: `scripts/restore.sh <backup.dump>` creates a new scratch database and leaves production untouched. Both scripts honour `POSTGRES_USER` / `POSTGRES_DB` from the environment.
- Replace production (destructive, requires typing `replace`): `scripts/restore.sh <backup.dump> --replace`. It stops app/worker, drops and recreates the `app` database, restores, then starts app/worker again.
- Restore test monthly: restore the newest dump into the scratch database (`scripts/restore.sh <backup.dump>`) and check login, issues and an attachment restored from the RustFS mirror. Record the date and result; a backup that was never restored is not a backup.

## REST API (v1)

- Base path `/api/v1`; machine-readable contract at `/api/v1/openapi.json` (generated from the routes' Zod schemas).
- Auth: workspace owners mint tokens in **Settings → API tokens** (name + `read` and/or `write` scopes). The plaintext (`agt_…`) is shown once; only its SHA-256 hash is stored. Send it as `Authorization: Bearer agt_…`. Tokens are bound to one workspace — using one anywhere else returns 404 — and revoking takes effect immediately (audited in `/admin/audit`).
- Scope enforcement lives in `can()`: `read` tokens may only perform view actions; mutations need `write` (which also reads). Rate limit: 300 requests/minute per token.
- Errors use `{ "error": { code, message, fields? } }` with 400/401/403/404/409/429 semantics. Resources are returned as bare JSON.
- Example: `curl -H "Authorization: Bearer $TOKEN" https://<domain>/api/v1/workspaces/<slug>/projects/<KEY>/issues?open=1`

```bash
# Create an issue
curl -X POST -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"title":"From CI","type":"task","priority":"high"}' \
  https://<domain>/api/v1/workspaces/<slug>/projects/<KEY>/issues
```

## Rollback

Set `APP_IMAGE` back to the previous tag and `docker compose --env-file .env.production -f docker/docker-compose.yml up -d app worker`. Only restore a backup if a migration changed data destructively; afterward re-run migrations and the health check. Never run `docker compose down -v` or remove volumes without explicit approval.

## Operations

- Health: `https://<domain>/api/health` — 200 when Postgres answers `SELECT 1`, 503 otherwise. Use an external uptime check.
- Logs are JSON to stdout; Compose rotates them at 10 MB × 5 files. Alert at 80% disk usage.
- Worker runs `email.send` jobs, the scheduled daily digest and the cleanup sweeps; it stops gracefully on SIGTERM. At startup it also applies RustFS bucket CORS for `APP_URL`, so cross-origin browser uploads to `files.<DOMAIN>` work without a separate `storage:ensure` step on the server.
- Secret rotation: regenerate `AUTH_SECRET` (invalidates outstanding codes), `TOTP_ENC_KEY` (requires re-encrypting stored TOTP secrets) or `AI_ENC_KEY` (saved AI keys must be entered again), then redeploy. Set SPF, DKIM and DMARC before inviting real users.
- Image processing: per-context policies (issues, comments, wiki, project icons) are set at `/admin/settings/images` and stored in the `instance_settings` table; every context defaults to off with the historical thumbnail settings, so uploads are stored byte-for-byte until an admin enables server-side compression. When a policy runs, quota is charged on the final stored size and `original_size_bytes` records the uploaded size. Changes are audit-logged (`settings:image-processing`); a 30-second in-process cache means edits apply without a restart.
- Video processing: ffmpeg runs in the worker container as `video.process` jobs (at most half the cores, 1 to 4 at once). The worker needs the same database, storage and app secrets as the app, and a `pnpm video:build` bundle (`pnpm worker` and the image build it). Videos are streamed through a temporary file in the worker's temp directory (`os.tmpdir()`, `/tmp` in the container) and are never held in memory, so memory use stays flat whatever the file size. Keep free space there for about twice the largest allowed video (source and output together); the temp files are removed after every encode, including failures.

## Debugging

- **Logs** are JSON on stdout (pino). The level is `debug` in development and `info` in production; secrets and tokens are redacted. Stream the app and worker logs with the same Compose files the rest of this runbook uses:

  ```bash
  docker compose --env-file .env.production -f docker/docker-compose.yml logs -f app worker
  ```

- **Unexpected server action failures** log `Unexpected server action failure` with the `action` name, `userId` and `workspaceId`.
- **Tracing one job:** the worker sends the pg-boss job id as `x-request-id` to `/api/jobs/*`; those routes log it as `requestId` and echo it in the response header. Search the app and worker logs for the same id.
- **Failed jobs** stay in Postgres; pg-boss keeps its own `pgboss` schema:

  ```sql
  select name, state, retry_count, created_on, completed_on, output
  from pgboss.job where state in ('failed', 'retry') order by created_on desc limit 20;
  ```

- **Slow queries** (development or a scratch copy only): `ALTER DATABASE app SET log_min_duration_statement = '200ms';` applies to new connections, and Postgres then logs `duration: ... statement:`. Statements are logged with bound values unless you also set `log_parameter_max_length = 0`, so never enable this on production data. Undo with `ALTER DATABASE app RESET log_min_duration_statement;`.
- **Reproducing:** `bash scripts/dev-up.sh`, `pnpm migrate`, `pnpm seed`, then `pnpm dev`. The read-only mock API is listed in `README.md`; run a single test file with `pnpm vitest run tests/<path>`.

## Production verification

Run on an isolated Compose project built from the release image, with Caddy terminating TLS:

| Check          | Result                                                                                                                                                  |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Runbook smoke  | ✅ migrate → CLI create-workspace → promote-admin → setup-admin-2fa → admin code + TOTP login → invite → accept → create/archive issue                  |
| Headers        | ✅ HSTS, `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`, COOP/CORP and app CSP on `/`, `/login`, `/w/*`, `/api/*` |
| `files.` host  | ✅ browser upload and signed download through Caddy (signature intact)                                                                                  |
| Worker restart | ✅ job queued while the worker was stopped, delivered after restart                                                                                     |
| Backup/restore | ✅ dump restored into a scratch database; login and mirrored attachment worked                                                                          |
| Rollback       | ✅ previous → next → previous image tags; `/api/health` 200 each time                                                                                   |
| Health         | ✅ 200 normally, 503 with Postgres stopped, 200 after restart                                                                                           |

Re-run this table (and the `E2E_LOAD=1` load check) before a major release; the automated suite in `e2e/` covers the rest.
