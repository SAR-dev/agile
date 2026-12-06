# Runbook

Self-hosted deployment on one Docker host. Only Caddy is public; Postgres and RustFS stay on the Compose network.

## First setup

1. Copy `.env.example` to `.env.production` and replace every placeholder (secrets, domain, SMTP).
2. Create `secrets/pg_password` with the database password and restrict it to the deploy user. Never commit it.
3. Build or load the image and set `APP_IMAGE` to an immutable tag (a git SHA; never `latest`).
4. Apply migrations: `docker compose -f docker/docker-compose.yml run --rm app node migrate.js`.
5. Create the first workspace: `docker compose -f docker/docker-compose.yml run --rm app node cli.js create-workspace --name "<name>" --owner-email "<address>" --owner-name "<name>"`.
6. Start services: `docker compose -f docker/docker-compose.yml up -d app worker caddy`.

For local development use `scripts/dev-up.sh`. It generates development-only `.env.production` and `secrets/pg_password` if absent and starts the `dev` profile with Mailpit at `http://localhost:11125`.

## Release

1. `scripts/backup.sh` (copy the dump off the server).
2. Pull the new image tag, set `APP_IMAGE` to it.
3. Run migrations as a one-off container (never on app start): `docker compose run --rm app node migrate.js`.
4. `docker compose up -d app worker`; wait for `/api/health` to return 200.
5. Smoke test: sign in, open a board, create and delete a test issue.
6. Verify email with `EMAIL_TEST_TO=<your address> pnpm email:test` (or `node cli.js test-email --to <address>` in the container).

## Backup and restore

- Nightly: `scripts/backup.sh` writes `pg_dump -Fc` files to `BACKUP_DIR` (default `backups/`), outside the Docker volume. Copy them to a second location. `scripts/backup.sh --prune` deletes local dumps older than 14 days; keep 8 weekly copies off-site.
- RustFS: mirror the bucket nightly to a second location (for example with the `s3cmd`/AWS CLI `sync` or RustFS `admin` tooling); this is not covered by the Postgres dump.
- Restore a copy for verification: `scripts/restore.sh <backup.dump>` creates a new scratch database and leaves production untouched.
- Replace production (destructive, requires typing `replace`): `scripts/restore.sh <backup.dump> --replace`. It stops app/worker, drops and recreates the `app` database, restores, then starts app/worker again.
- Restore test monthly: restore the newest dump into the scratch database and check login, issues and an attachment.

## Rollback

Set `APP_IMAGE` back to the previous tag and `docker compose up -d app worker`. Only restore a backup if a migration changed data destructively; afterward re-run migrations and the health check. Never run `docker compose down -v` or remove volumes without explicit approval.

## Operations

- Health: `https://<domain>/api/health` — 200 when Postgres answers `SELECT 1`, 503 otherwise. Use an external uptime check.
- Logs are JSON to stdout; Compose rotates them at 10 MB × 5 files. Alert at 80% disk usage.
- Worker runs `email.send` jobs and the nightly `cleanup.expired` sweep; it stops gracefully on SIGTERM.
- Secret rotation: regenerate `AUTH_SECRET` (invalidates outstanding codes) or `TOTP_ENC_KEY` (requires re-encrypting stored TOTP secrets), then redeploy. Set SPF, DKIM and DMARC before inviting real users.
