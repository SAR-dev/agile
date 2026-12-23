---

name: deploy-selfhost
description: Docker Compose, Caddy, backup, restore and release steps for self-hosting the lightweight Jira + wiki project on the user's own server. Use this skill whenever you touch Dockerfile, docker-compose files, Caddyfile, environment or secrets, health checks, backups, migrations on a server, deployment or rollback, or when asked how to run or release the app, even for small infrastructure edits.
---

# Self-hosted deployment

The app runs on one server with Docker Compose. Keep it boring and recoverable: every change must be easy to roll back, and backups must be proven by a restore test.

## Services

| Service    | Image / source                                | Notes                                                                            |
| ---------- | --------------------------------------------- | -------------------------------------------------------------------------------- |
| `caddy`    | `caddy:2`                                     | Reverse proxy, automatic HTTPS, only service with public ports (80, 443)         |
| `app`      | built from `docker/Dockerfile`                | Next.js server                                                                   |
| `worker`   | same image as `app`, command `node worker.js` | pg-boss jobs: email, cleanup                                                     |
| `postgres` | `postgres:16`                                 | Data volume; not exposed publicly                                                |
| `rustfs`   | `rustfs/rustfs` (pin a version tag)           | S3-compatible object store; private bucket for attachments; not exposed publicly |
| `diagrams` | `jgraph/drawio` (pin a version tag)           | draw.io embed editor for diagram blocks in issues and wiki pages; **required**   |
| `mailpit`  | `axllent/mailpit`                             | **Development only**                                                             |

Internal services talk over the Compose network; Caddy is the only service with public interface ports. The app binds loopback and dev Mailpit publishes loopback ports.

**draw.io is part of every deployment.** Diagram editing is a product feature, so
`diagrams` is not an optional profile: run it in production, route it through Caddy and set
`DIAGRAMS_URL`. Without it the diagram block shows its unconfigured state and people cannot
edit diagrams.

## Compose skeleton (production)

```yaml
services:
  caddy:
    image: caddy:2
    ports: ["80:80", "443:443"]
    volumes:
      - ./docker/Caddyfile:/etc/caddy/Caddyfile:ro
      - caddy_data:/data
      - caddy_config:/config
    depends_on: [app]
    restart: unless-stopped
  app:
    image: ${APP_IMAGE}
    env_file: .env.production
    depends_on:
      postgres: { condition: service_healthy }
    healthcheck:
      test: ["CMD-SHELL", 'wget -qO- "http://$(hostname -i):4000/api/health" || exit 1']
      interval: 30s
    restart: unless-stopped
  worker:
    image: ${APP_IMAGE}
    command: ["node", "worker.js"]
    env_file: .env.production
    depends_on:
      postgres: { condition: service_healthy }
    restart: unless-stopped
  postgres:
    image: postgres:16
    environment:
      POSTGRES_PASSWORD_FILE: /run/secrets/pg_password
    secrets: [pg_password]
    volumes: [pg_data:/var/lib/postgresql/data]
    healthcheck:
      test: ["CMD-SHELL", "pg_isready -U postgres"]
      interval: 10s
    restart: unless-stopped
  rustfs:
    image: rustfs/rustfs:1.0.7
    command: server /data
    environment:
      RUSTFS_ROOT_USER: ${RUSTFS_ACCESS_KEY}
      RUSTFS_ROOT_PASSWORD: ${RUSTFS_SECRET_KEY}
    volumes: [rustfs_data:/data]
    restart: unless-stopped
  diagrams:
    image: jgraph/drawio:<pinned>
    restart: unless-stopped
volumes: { caddy_data: {}, caddy_config: {}, pg_data: {}, rustfs_data: {} }
secrets:
  pg_password: { file: ./secrets/pg_password }
```
Adjust to the real repo; keep the shape: one public entry point, health checks, restart policy, secrets from files or env.

## Caddyfile

```
app.example.com {
  encode zstd gzip
  reverse_proxy app:4000
  header {
    Strict-Transport-Security "max-age=31536000; includeSubDomains"
    X-Content-Type-Options nosniff
    Referrer-Policy strict-origin-when-cross-origin
  }
}
```
The diagram editor is framed by the app, so it gets its own host forwarded unchanged:

```
diagrams.example.com {
  encode zstd gzip
  reverse_proxy diagrams:8080
}
```

Set `DIAGRAMS_URL=https://diagrams.example.com`; the app allows exactly that origin in `frame-src`.

Caddy also sets `X-Frame-Options`, `Permissions-Policy`, `Cross-Origin-Opener-Policy` and a framing-only CSP (`frame-ancestors none`). Add the full Content-Security-Policy in the app (so it can use nonces), not here.

## Environment and secrets

- `.env.production` and `secrets/` are never committed. Commit `.env.example` with every variable name and a safe placeholder.
- Required secrets: database password, `AUTH_SECRET` (code HMAC), `TOTP_ENC_KEY` (32 bytes), SMTP credentials, RustFS keys.
- Required settings: `APP_URL`, `DATABASE_URL`, `RUSTFS_*` storage values and `DIAGRAMS_URL` (the https URL of the `diagrams` host).
- Rotating a secret is a documented step in the runbook; changing `TOTP_ENC_KEY` requires re-encrypting stored secrets.

## Release procedure

1. Publishing a GitHub release runs `scripts/release.sh --push`, which builds and pushes `ghcr.io/<owner>/<repo>:<tag>` (and `:latest` for stable releases). Locally use `scripts/release.sh --version <tag> --push` after `docker login ghcr.io`. Keep the previous tag. CI runs the full Playwright suite on push/PR to `main`/`develop`; the release workflow does not gate on it, so confirm CI is green before publishing.
2. On the server: take a database backup (`scripts/backup.sh`).
3. Pull the new image, run migrations as a one-off container: `docker compose -f docker/docker-compose.yml run --rm app node migrate.js`.
4. `docker compose -f docker/docker-compose.yml up -d app worker`; wait for the health check to pass.
5. Smoke test: log in, open the board, create and delete a test issue, then open a wiki page, insert a diagram, save it and reopen it.
6. If it fails: set `APP_IMAGE` back to the previous tag and `up -d`. If a migration was destructive, restore from the backup instead.

Migrations must be backward compatible with the previous app version when possible (add columns before using them; remove them one release later).

## Backups

- **Postgres:** nightly `pg_dump -Fc` to a directory outside the Docker volume, copied to a second location (another server or object storage). Keep 14 daily and 8 weekly copies.
- **RustFS:** `scripts/backup-rustfs.sh` does the nightly `s3 sync` to a second location with the AWS CLI; schedule it beside `scripts/backup.sh`. It never deletes remote objects.
- **Restore test:** monthly, restore the latest backup into a scratch environment and check that login and a few issues and attachments work. A backup that was never restored is not a backup.
- Schedule backups on the host (cron); Compose does not run them. Backup scripts live in `scripts/`, log their result, and alert on a non-zero exit. `scripts/restore.sh` honours `POSTGRES_USER` / `POSTGRES_DB`.

## Operations

- Health endpoint: `/api/health` checks the database and returns 200 quickly. Use an external uptime check on it.
- Logs: JSON to stdout; Docker log rotation on (`max-size`, `max-file`).
- Disk space alert at 80 percent (uploads and database grow).
- Email: set SPF, DKIM and DMARC for the sending domain before inviting real users.

## Do not

- Run `docker compose down -v`, `docker volume rm`, `DROP`, or `TRUNCATE` on a server without explicit approval from the user.
- Expose Postgres, RustFS or draw.io ports publicly (draw.io goes through Caddy).
- Deploy without the `diagrams` service and `DIAGRAMS_URL`: diagram editing is a required feature.
- Put secrets in the Dockerfile, the image, or the compose file.
- Deploy `latest` to production; it is published for convenience, but pin `APP_IMAGE` to an immutable tag.
- Run migrations automatically on app start in production.
