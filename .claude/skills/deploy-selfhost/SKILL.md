---

name: deploy-selfhost
description: Docker Compose, the three local stacks, backup, restore and release steps for self-hosting the lightweight Jira + wiki project on the user's own server. Use this skill whenever you touch Dockerfile, docker-compose files, scripts/stack.sh, environment or secrets, health checks, backups, migrations on a server, deployment or rollback, or when asked how to run or release the app, even for small infrastructure edits.
---

# Self-hosted deployment

The app runs on one server with Docker Compose. Keep it boring and recoverable: every change must be easy to roll back, and backups must be proven by a restore test.

## Services

| Service    | Image / source                                | Notes                                                                            |
| ---------- | --------------------------------------------- | -------------------------------------------------------------------------------- |
| `app`      | built from `docker/Dockerfile`                | Next.js server (blue slot in the blue/green overlay)                             |
| `app-green`| same image as `app`                           | Optional second app slot, activated by `docker/docker-compose.bluegreen.yml`     |
| `proxy`    | `nginx:1.27-alpine`                           | Optional local loopback proxy for blue/green cutover; owns `127.0.0.1:4000`      |
| `worker`   | same image as `app`, command `node worker.js` | pg-boss jobs: email, cleanup                                                     |
| `postgres` | `postgres:16`                                 | Data volume; not exposed publicly                                                |
| `rustfs`   | `rustfs/rustfs` (pin a version tag)           | S3-compatible object store; private bucket for attachments; not exposed publicly |
| `diagrams` | `jgraph/drawio` (pin a version tag)           | Optional profile `diagrams`; self-hosted draw.io embed editor at `127.0.0.1:8081` |
| `bugsink`  | `bugsink/bugsink:2.7.4`                           | Only with `docker/docker-compose.errors.yml`; error tracker on loopback `${BUGSINK_PORT:-8000}`, own `bugsink` database in `postgres` |
| `mailpit`  | `axllent/mailpit`                             | Profile `dev`; local SMTP catcher (`127.0.0.1:11025` SMTP, `11125` UI)            |

No Caddy or other proxy ships with the base stack. Published ports bind to loopback only. A public server needs an HTTPS proxy run by the operator (see Reverse proxy). The opt-in blue/green overlay adds a loopback nginx proxy inside Docker to switch between two warm app slots without dropping requests.

**Diagram editing needs `DIAGRAMS_URL` set to an HTTPS draw.io embed origin.** Either self-host the sidecar with `docker compose --profile diagrams up -d diagrams` and route `diagrams.<DOMAIN>` through the HTTPS proxy to `127.0.0.1:8081`, or point `DIAGRAMS_URL` at an external HTTPS embed origin. Unset disables diagram insertion; the editor only ever frames the exact configured origin.

**Host DNS caveat:** on hosts whose `/etc/resolv.conf` uses a loopback stub such as `127.0.0.53` (systemd-resolved), Docker copies that stub into containers and service names fail with `EAI_AGAIN`. Configure a real DNS server in `/etc/docker/daemon.json` or pass a DNS override when recreating containers.

**Runtime branding:** `APP_NAME`, `APP_TAGLINE`, `APP_LOGO_URL` and `APP_PRIMARY_COLOR` override the shipped catalog names (including the public navbar brand) with no rebuild.

## Three stacks on one machine

Use `scripts/stack.sh <dev|local|prod> <up|init|logs|down>`. Keep these separate:

| Mode | Project | Env file | Secret file | App | S3 |
| --- | --- | --- | --- | --- | --- |
| dev (app via `pnpm dev`) | `jira-wiki-dev` | `.env` | `secrets/pg_password_dev` | `localhost:4000` | 9000 |
| local (source build) | `jira-wiki-local` | `.env.docker-local` | `secrets/pg_password_local` | `127.0.0.1:4100` | 9100 |
| prod | `jira-wiki` | `.env.production` | `secrets/pg_password` | `prod.localhost:4200` | 9200 |

Files: `docker/docker-compose.yml` (base), `docker/dev-host-ports.yml` (dev), `docker/docker-compose.build.yml` (builds from source), `docker/docker-compose.bluegreen.yml` (opt-in zero-downtime overlay), `docker/docker-compose.errors.yml` (opt-in error tracker). A new published port needs a variable and a distinct value per mode in `stack.sh`. The prod values above are for one PC; on a server without them the base defaults apply (4000, 9000).

## Reverse proxy (operator-provided)

The Compose files are the source of truth; do not add a proxy service to them. On a public server the operator's proxy must:

- Terminate HTTPS and forward the app host to `127.0.0.1:4000` (the `app` container directly in the base stack, or the `proxy` container in the blue/green overlay — no tunnel changes needed when opting in).
- Forward `files.<DOMAIN>` to `127.0.0.1:9000` with path and `Host` unchanged (S3 signatures cover both).
- Forward `diagrams.<DOMAIN>` to `127.0.0.1:8081`, allowing only the app origin to frame it.
- Overwrite `X-Forwarded-For`; only then set `TRUST_PROXY=1` (default `0`).
- Set HSTS, `X-Content-Type-Options`, `Referrer-Policy`, and on the app host `X-Frame-Options: DENY`. The app sets its own CSP.

## Environment and secrets

- `.env.production` and `secrets/` are never committed. Commit `.env.example` with every variable name and a safe placeholder.
- Required secrets: database password, `AUTH_SECRET` (code HMAC), `TOTP_ENC_KEY` (32 bytes), SMTP credentials, RustFS keys.
- Required settings: `APP_URL`, `DATABASE_URL`, `RUSTFS_*` storage values, plus `DIAGRAMS_URL` (the HTTPS draw.io embed origin) when diagram editing is enabled.
- Rotating a secret is a documented step in the runbook; changing `TOTP_ENC_KEY` requires re-encrypting stored secrets.

## Release procedure

1. Publishing a GitHub release runs `scripts/release.sh --push`, which builds and pushes `ghcr.io/<owner>/<repo>:<tag>` (and `:latest` for stable releases). Locally use `scripts/release.sh --version <tag> --push` after `docker login ghcr.io`. Keep the previous tag. CI runs the full Playwright suite on push/PR to `main`/`develop`; the release workflow does not gate on it, so confirm CI is green before publishing.
2. On the server: take a database backup (`scripts/backup.sh`).
3. Pull the new image, run migrations as a one-off container: `docker compose --env-file .env.production -f docker/docker-compose.yml run --rm app node migrate.js`.
4. `docker compose --env-file .env.production -f docker/docker-compose.yml up -d app worker`; wait for the health check to pass.
5. Smoke test: log in, open the board, create and delete a test ticket, then open a wiki page, insert a diagram, save it and reopen it.
6. If it fails: set `APP_IMAGE` back to the previous tag and `up -d`. If a migration was destructive, restore from the backup instead.

Migrations must be backward compatible with the previous app version when possible (add columns before using them; remove them one release later).

### Zero-downtime app deploys (blue/green)

Recreating the single `app` container briefly drops HTTP while Next.js boots. Opt in once with `docker/docker-compose.bluegreen.yml` and `scripts/deploy-blue-green.sh` (both ship in `/deploy` inside the image):

```bash
APP_IMAGE=ghcr.io/sar-dev/agile:<new-tag> bash scripts/deploy-blue-green.sh
# Switch back to the previous version (keep the old tag at hand):
APP_IMAGE=ghcr.io/sar-dev/agile:<old-tag> bash scripts/deploy-blue-green.sh --rollback
bash scripts/deploy-blue-green.sh --print-conf blue   # inspect the generated nginx config
```

How it works:

1. The `proxy` service (`nginx:1.27-alpine`) takes over `127.0.0.1:${APP_PORT:-4000}`; `app` (blue) and `app-green` have no host ports. The generated nginx config preserves the edge's `X-Forwarded-For` (`map $http_x_forwarded_for`), so `TRUST_PROXY=1` still sees real client IPs.
2. The script brings up infra + active slot, runs `node migrate.js` once, starts the **inactive** slot with the new `APP_IMAGE`, and waits for `/api/health`.
3. It atomically writes `.bluegreen/nginx.conf` and runs `nginx -s reload` (graceful cutover; in-flight requests finish on the old worker), records the active slot in `.bluegreen/active`, waits `BLUEGREEN_DRAIN` seconds (default 3), and updates `worker` last.
4. Both slots stay warm (the old one is never stopped), so switching back is a config reload plus a `compose up` of that slot with the previous image.

Defaults and overrides: `COMPOSE_PROJECT_NAME` (`jira-wiki`), `ENV_FILE` (`.env.production`), `BLUEGREEN_STATE` (`.bluegreen`), `BLUEGREEN_CONF` (`$BLUEGREEN_STATE/nginx.conf`), `BLUEGREEN_DRAIN` (`3`). Keep `.bluegreen/` beside `.env.production` and gitignored. Verify with `curl -fsS http://127.0.0.1:4000/healthz`, `cat .bluegreen/active`, `docker compose ... ps`, and `/api/health` through the HTTPS tunnel.

Because both app versions can serve requests during a cutover, **never use destructive migrations with blue/green**; restore from backup instead. Once enabled, deploy exclusively through `scripts/deploy-blue-green.sh` rather than mixing `scripts/stack.sh prod up` and blue/green compose invocations.

## Error reporting

- Off unless `SENTRY_DSN` is set. Setup and the one-off database creation: `docs/runbook.md`, "Error reporting".
- `app` and `worker` reach the bundled tracker at `bugsink:8000`; keep `bugsink` in its `ALLOWED_HOSTS`.
- `lib/jobs/error-reporting.mjs` is required by `worker.js`, so the Dockerfile must copy it.
- Bugsink is not covered by `scripts/backup.sh`.

## Backups

- **Postgres:** nightly `pg_dump -Fc` to a directory outside the Docker volume, copied to a second location (another server or object storage). Keep 14 daily and 8 weekly copies.
- **RustFS:** `scripts/backup-rustfs.sh` does the nightly `s3 sync` to a second location with the AWS CLI; schedule it beside `scripts/backup.sh`. It never deletes remote objects.
- **Restore test:** monthly, restore the latest backup into a scratch environment and check that login and a few tickets and attachments work. A backup that was never restored is not a backup.
- Schedule backups on the host (cron); Compose does not run them. Backup scripts live in `scripts/`, log their result, and alert on a non-zero exit. `scripts/restore.sh` honours `POSTGRES_USER` / `POSTGRES_DB`.

## Operations

- Health endpoint: `/api/health` checks the database and returns 200 quickly. Use an external uptime check on it. With the blue/green overlay, the local proxy also serves `/healthz` (`ok` when nginx is running).
- Logs: JSON to stdout; Docker log rotation on (`max-size`, `max-file`).
- Disk space alert at 80 percent (uploads and database grow).
- Email: set SPF, DKIM and DMARC for the sending domain before inviting real users.

## Do not

- Run `docker compose down -v`, `docker volume rm`, `DROP`, or `TRUNCATE` on a server without explicit approval from the user.
- Expose Postgres, RustFS or draw.io ports publicly (draw.io goes through the HTTPS proxy).
- Point `DIAGRAMS_URL` at an HTTP origin in production (HTTPS is required outside development), or frame an origin other than the configured one.
- Put secrets in the Dockerfile, the image, or the compose file.
- Deploy `latest` to production; it is published for convenience, but pin `APP_IMAGE` to an immutable tag.
- Run migrations automatically on app start in production.
- Mix `scripts/stack.sh prod up` with the blue/green overlay on the same host, or delete `.bluegreen/` while the proxy is live.
