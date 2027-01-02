# Environment variables

Runtime configuration is parsed once by `lib/env.ts` with Zod. Scripts, the worker, migrations and test helpers read some operational variables directly from `process.env`; those are listed separately below.

Copy `.env.example` to `.env` for host development or `.env.production` for Docker Compose. Both files are gitignored. For unfamiliar terms, see the [Glossary](glossary.md).

## Core settings

| Variable | Default | Production | Purpose |
| --- | --- | --- | --- |
| `NODE_ENV` | `development` | Set by Next/Vitest | `development`, `test` or `production`. In `test`, `db/index.ts` connects to `TEST_DATABASE_URL`. |
| `APP_URL` | `http://localhost:4000` | **Required** | Public origin for magic links, invite links and the auth `Origin` guard. |
| `DATABASE_URL` | `postgres://postgres:dev@localhost:55432/app` | **Required** | Postgres connection for the app, `migrate.js`, `worker.js` and `cli.js`. |
| `DATABASE_URL_UNPOOLED` | unset (`DATABASE_URL`) | Required with pooled hosting | Session-mode connection for LISTEN, pg-boss and migrations. Set on Vercel; leave unset on Docker. |
| `TEST_DATABASE_URL` | `postgres://postgres:dev@localhost:55432/app_test` | Not needed | Dedicated database for Vitest. Reset helpers refuse to truncate anything else. |
| `JOB_DISPATCH` | `boss` | `sweep` on Vercel | `boss` queues pg-boss jobs for `worker.js`; `sweep` leaves rows for `/api/jobs/*` cron endpoints. Video compression requires `boss`. |
| `TRUST_PROXY` | `0` | Set `1` behind your proxy | Trust `X-Forwarded-For` for rate limits. Enable only when the sole ingress overwrites that header. |
| `VIRUS_SCAN_ENABLED` | `1` | `1` | Master kill-switch for ClamAV scanning (`0` disables it regardless of admin settings). |
| `VIRUS_SCAN_HOST` | `clamav` | Compose service or host | ClamAV `clamd` host. |
| `VIRUS_SCAN_PORT` | `3310` | `3310` | ClamAV `clamd` port. |

## Secrets

The app refuses to start in production with the development defaults below. Generate values with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.

| Variable | Development default | Purpose |
| --- | --- | --- |
| `AUTH_SECRET` | `dev-only-auth-secret-change-me` | HMAC key for login codes and recovery hashes. Rotating it invalidates outstanding codes. |
| `TOTP_ENC_KEY` | `dev-only-totp-encryption-key-change-me-000000` | AES-256-GCM key for TOTP secrets and webhook signing secrets. Rotating requires re-encryption. |
| `AI_ENC_KEY` | `dev-only-ai-encryption-key-change-me-000000` | AES-256-GCM key for workspace AI API keys. Rotating makes saved keys unreadable; owners must re-enter them. |
| `JOB_SECRET` | unset (dev fallback) | Bearer token sent by `worker.js` to `/api/jobs/*`. Do not reuse `AUTH_SECRET`. Required in production. |
| `CRON_SECRET` | unset | Fallback bearer token for Vercel Cron. `AUTH_SECRET` is not accepted here. |
| `RUSTFS_ACCESS_KEY` / `RUSTFS_SECRET_KEY` | `dev` / `dev-secret-change-me` | Object-storage credentials. Replace in production. |

## Email

| Variable | Default | Purpose |
| --- | --- | --- |
| `SMTP_HOST` | `localhost` | SMTP server (`mailpit` inside Compose). |
| `SMTP_PORT` | `11025` | SMTP port (`1025` inside Compose). |
| `SMTP_USER` / `SMTP_PASS` | empty | SMTP credentials; empty is fine for Mailpit. |
| `SMTP_FROM` | `Agile <no-reply@example.test>` | From address; use a verified domain in production. |

## Storage

`RUSTFS_*` values take precedence over `AWS_*` fallbacks (`AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`) for managed S3-compatible providers.

| Variable | Default | Purpose |
| --- | --- | --- |
| `RUSTFS_ENDPOINT` | `http://localhost:9000` | Server-side S3 endpoint (`http://rustfs:9000` in Compose). |
| `RUSTFS_PUBLIC_ENDPOINT` | `RUSTFS_ENDPOINT` | Host placed in presigned URLs (`https://files.<DOMAIN>` in production). Your proxy must forward path and `Host` unchanged. |
| `RUSTFS_BUCKET` | `attachments` (`attachments-test` in tests) | Bucket name. |

## Features

| Variable | Default | Purpose |
| --- | --- | --- |
| `DIAGRAMS_URL` | unset | Base URL of the draw.io embed editor. Must be HTTPS (HTTP only in development). Unset disables diagram editing. See [Docker](docker.md). |
| `AI_ALLOW_PRIVATE_NETWORK` | `0` | Allow AI servers on loopback/private networks (for example self-hosted Ollama). Metadata and link-local addresses stay blocked. |
| `GITHUB_APP_ID`, `GITHUB_APP_PRIVATE_KEY` | unset | Server-wide GitHub App for two-way sync (one App per server). The private key is PEM text (literal `\n` allowed). Unset disables GitHub branch creation/comments; workspaces store only their installation id. |
| `GITHUB_APP_INSTALLATIONS` | unset | Comma-separated `workspace-slug:installation-id` pairs. A workspace can use only the installations listed for it; unset means no workspace can connect GitHub. |
| `GITHUB_API_URL` | `https://api.github.com` | GitHub API base (`https://host/api/v3` for Enterprise). The App JWT is sent here, so workspaces cannot change it. |
| `GITLAB_PRIVATE_HOSTS` | unset | Comma-separated exact self-hosted GitLab hosts Agile may call on private networks for two-way sync only. Operator-owned; workspace owners cannot change it. Link-local/metadata stay blocked. |
| `GITLAB_CA_CERT` | unset | Custom CA bundle (PEM) trusted for self-hosted GitLab TLS, in addition to system CAs. Certificate verification is never disabled. |
| `LINK_EMBED_ALLOW_PRIVATE_NETWORK` | `0` | Allow wiki link-embed fetches to private/loopback addresses. Separate because any signed-in user can paste a URL. |
| `SENTRY_DSN` | unset | Sentry-compatible DSN for error reporting from the app and worker (for example the bundled Bugsink). Unset disables it. In Compose the DSN host is `bugsink:8000`. See [Runbook](runbook.md#error-reporting). |
| `ALLOW_MOCK_API` | `0` | Serve the read-only `/api/mock/*` fixture API in production. Demos and screenshots only; never enable on a real deployment. |
| `OIDC_ISSUER_URL`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | unset | Optional OIDC SSO. All three must be set; the callback URL is `<APP_URL>/api/auth/oidc/callback`. |

## Branding

| Variable | Default | Purpose |
| --- | --- | --- |
| `APP_NAME` | translated names | Display name, 1–40 characters. |
| `APP_TAGLINE` | shipped strings | Tab title and manifest description, up to 120 characters. |
| `APP_LOGO_URL` | `/logo.svg` | Same-origin path (Docker: a file in `./branding/`) or a URL on the `APP_URL` / files origin. |
| `APP_PRIMARY_COLOR` | `#0f766e` | `#rrggbb` only; see [Branding](docker.md#branding-make-it-yours). |
| `CONTACT_EMAIL` | `contact@example.com` | Contact address shown on the public landing page (set to your real address before publishing). |

## Operational variables

Read by scripts, the worker and test tooling rather than `lib/env.ts`.

| Variable | Used by | Purpose |
| --- | --- | --- |
| `PORT` | Next server / Compose | Listen port; `4000`. |
| `MAILPIT_URL` | `e2e/login.spec.ts` | Mailpit HTTP API; default `http://127.0.0.1:11125`. |
| `E2E_BASE_URL` | `playwright.config.ts` | App origin for Playwright; default `http://localhost:4000`. |
| `E2E_LOAD`, `K9_P95_MS` | `e2e/load.spec.ts` | Enable the 50-user probe (`E2E_LOAD=1`) and set its p95 target (default `5000` ms). |
| `SCREENSHOT_PORT` | `scripts/screenshots.ts` | Temporary screenshot server port; default `3100`. |
| `SCREENSHOT_ONLY` | `scripts/screenshots.ts` | Comma-separated substrings; capture only matching routes (`ROOT` is `/`). |
| `SCREENSHOT_BASE_URL` | `scripts/screenshots.ts` | Use an already-running server instead of starting one. |
| `DOMAIN`, `POSTGRES_DB`, `POSTGRES_USER`, `APP_IMAGE` | `docker/docker-compose.yml` | Compose configuration; `APP_IMAGE` selects the app/worker image. |
| `COMPOSE_PROJECT_NAME`, `ENV_FILE`, `BLUEGREEN_STATE`, `BLUEGREEN_CONF`, `BLUEGREEN_DRAIN` | `scripts/deploy-blue-green.sh` | Blue/green deploy paths and drain delay (default `3` seconds). See [Docker](docker.md). |
| `BUGSINK_SECRET_KEY`, `BUGSINK_ADMIN_PASSWORD`, `BUGSINK_DB_PASSWORD`, `BUGSINK_PORT` | `docker/docker-compose.errors.yml` | Bugsink signing key (50+ characters), first admin password, database role password (letters and digits) and loopback port (default `8000`). |
| `BACKUP_DIR` | `scripts/backup.sh`, `scripts/backup-rustfs.sh` | Output directory for dumps and bucket mirrors. |
| `REGISTRY`, `IMAGE_NAME`, `VERSION` | `scripts/release.sh` | Image target; defaults to `ghcr.io/<lowercase GITHUB_REPOSITORY>` and the git tag or SHA. |
| `APP_VERSION` | `docker/Dockerfile` | Build argument stamped into `public/sw.js` by `scripts/stamp-sw.mjs`; `VERCEL_GIT_COMMIT_SHA` on Vercel, `dev` if unset. |
| `EMAIL_TEST_TO` | `pnpm email:test` | Recipient for the manual email smoke test. |

## Where values come from

- **Host development:** `.env` or `.env.local`, with defaults in `lib/env.ts`.
- **Docker Compose:** `.env.production` plus `secrets/pg_password`; `scripts/stack.sh` creates missing files for each mode. Migrations run manually with `node migrate.js`. See [Docker](docker.md).

## Secret safety

- Never commit real secrets, real email addresses or production URLs in fixtures or tests; use `*.example.test`.
- Keep `.env*`, `.vercel/` and `secrets/` ignored; only `.env.example` is committed.
- Treat `AUTH_SECRET`, `TOTP_ENC_KEY`, `AI_ENC_KEY`, `JOB_SECRET`, `SMTP_PASS` and `RUSTFS_SECRET_KEY` as secrets requiring manual review before rotation.
