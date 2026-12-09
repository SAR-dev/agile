# Runbook

Self-hosted deployment on one Docker host. Caddy is the only service with public interface ports; the app binds loopback and Postgres/RustFS stay on the Compose network. The dev profile also publishes Mailpit on loopback.

## First setup

1. Copy `.env.example` to `.env.production` and replace every placeholder (secrets, domain, SMTP). Caddy must be the only public ingress: Compose sets `TRUST_PROXY=1` on the app so rate limits trust `X-Forwarded-For`, which Caddy overwrites with the real client IP.
2. Create `secrets/pg_password` with the database password and restrict it to the deploy user. Never commit it.
3. Build or load the image and set `APP_IMAGE` to an immutable tag (a git SHA; never `latest`).
4. Apply migrations: `docker compose -f docker/docker-compose.yml run --rm app node migrate.js`.
5. Create the first workspace: `docker compose -f docker/docker-compose.yml run --rm app node cli.js create-workspace --name "<name>" --owner-email "<address>" --owner-name "<name>"`.
6. Start services: `docker compose -f docker/docker-compose.yml up -d app worker caddy`.
7. Grant the first system admin (server only): `docker compose -f docker/docker-compose.yml run --rm app node cli.js promote-admin --email "<address>"`. A system admin can sign in without a workspace membership; ordinary users need an invite.
8. Set up admin 2FA before they sign in: `docker compose -f docker/docker-compose.yml run --rm app node cli.js setup-admin-2fa --email "<address>"`. Hand the printed authenticator URI and one-time recovery codes to the admin. System admins cannot complete sign-in without 2FA.

For local development use `scripts/dev-up.sh`. It generates development-only `.env.production` and `secrets/pg_password` if absent and starts the `dev` profile with Mailpit at `http://localhost:11125`. If your stack publishes Mailpit's HTTP API on another port, run e2e with `MAILPIT_URL=http://127.0.0.1:<port> pnpm e2e`; the database connection for e2e comes from `DATABASE_URL`.

## Release

CI (`.github/workflows/ci.yml`) runs lint, typecheck, unit tests, build, Docker build and the full Playwright suite (Chromium plus WebKit smoke specs) on every push/PR to `main` or `develop`. Publishing a GitHub release runs `.github/workflows/release.yml`, which first waits for a green CI run on the tagged commit and then calls `scripts/release.sh --push` to publish `ghcr.io/<owner>/<repo>:<tag>` (plus `:latest` for stable releases). To build and push from another machine, log in with `docker login ghcr.io` and run `scripts/release.sh --version v0.0.3 --push --latest`; omit `--push` to build locally. Set `IMAGE_NAME` / `REGISTRY` to use a different repository.

On the server:

1. `scripts/backup.sh` (copy the dump off the server).
2. Pull the new image tag, set `APP_IMAGE` to it.
3. Run migrations as a one-off container (never on app start): `docker compose -f docker/docker-compose.yml run --rm app node migrate.js`.
4. `docker compose -f docker/docker-compose.yml up -d app worker`; wait for `/api/health` to return 200.
5. Smoke test: sign in, open a board, create and delete a test issue.
6. Verify email with `EMAIL_TEST_TO=<your address> pnpm email:test` (or `node cli.js test-email --to <address>` in the container).

## Backup and restore

- Nightly: `scripts/backup.sh` writes `pg_dump -Fc` files to `BACKUP_DIR` (default `backups/`), outside the Docker volume. Copy them to a second location. `scripts/backup.sh --prune` deletes local dumps older than 14 days; keep 8 weekly copies off-site.
- Schedule it on the host (for example `0 2 * * * cd /srv/agile && BACKUP_DIR=/srv/backups scripts/backup.sh --prune >> /var/log/agile-backup.log 2>&1`), and alert on a non-zero exit. The compose file deliberately does not run backups inside a container.
- RustFS: `scripts/backup-rustfs.sh` mirrors the private bucket to `$BACKUP_DIR/rustfs/<timestamp>` with the AWS CLI's `s3 sync` against `RUSTFS_ENDPOINT`; schedule it nightly alongside the Postgres dump. It never deletes remote objects. This is not covered by the Postgres dump.
- Restore a copy for verification: `scripts/restore.sh <backup.dump>` creates a new scratch database and leaves production untouched. Both scripts honour `POSTGRES_USER` / `POSTGRES_DB` from the environment.
- Replace production (destructive, requires typing `replace`): `scripts/restore.sh <backup.dump> --replace`. It stops app/worker, drops and recreates the `app` database, restores, then starts app/worker again.
- Restore test monthly: restore the newest dump into the scratch database (`scripts/restore.sh <backup.dump>`) and check login, issues and an attachment restored from the RustFS mirror. Record the date and result; a backup that was never restored is not a backup.

## Rollback

Set `APP_IMAGE` back to the previous tag and `docker compose -f docker/docker-compose.yml up -d app worker`. Only restore a backup if a migration changed data destructively; afterward re-run migrations and the health check. Never run `docker compose down -v` or remove volumes without explicit approval.

## Operations

- Health: `https://<domain>/api/health` — 200 when Postgres answers `SELECT 1`, 503 otherwise. Use an external uptime check.
- Logs are JSON to stdout; Compose rotates them at 10 MB × 5 files. Alert at 80% disk usage.
- Worker runs `email.send` jobs, the scheduled daily digest and the cleanup sweeps; it stops gracefully on SIGTERM. At startup it also applies RustFS bucket CORS for `APP_URL`, so cross-origin browser uploads to `files.<DOMAIN>` work without a separate `storage:ensure` step on the server.
- Secret rotation: regenerate `AUTH_SECRET` (invalidates outstanding codes) or `TOTP_ENC_KEY` (requires re-encrypting stored TOTP secrets), then redeploy. Set SPF, DKIM and DMARC before inviting real users.
