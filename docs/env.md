# Environment variables

Environment variables are settings that live outside the code: your public web address, where the database runs, and the secret keys that protect sign-in. You set them when you deploy. In development, safe defaults let you start without configuring anything.

Treat anything marked **Required** or **secret** as a value you must set deliberately in production. For other unfamiliar terms, see [`glossary.md`](glossary.md).

The app reads its runtime configuration once, in `lib/env.ts`, and validates it with Zod. CLI scripts, the worker, migrations and e2e helpers read their own operational variables directly from `process.env`; those are listed in the second table. To get started, copy `.env.example` to `.env` for host development or `.env.production` for Docker Compose. Both files are gitignored.

**In this guide:** the app variables, the operational variables read by scripts, where values come from, a snapshot of one deployment, and the safety rules for secrets.

## App variables (`lib/env.ts`)

These are the variables the app itself reads at startup.

| Variable                                  | Default                                                 | Production                     | Purpose                                                                                                                                                                                      |
| ----------------------------------------- | ------------------------------------------------------- | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                | `development`                                           | Set by Next/Vitest             | Selects `development`, `test` or `production`. In `test`, `db/index.ts` connects to `TEST_DATABASE_URL`.                                                                                     |
| `DATABASE_URL`                            | `postgres://postgres:dev@localhost:55432/app`           | **Required**                   | Postgres connection used by the app, `migrate.js`, `worker.js` and `cli.js`. Use the pooled Neon URL for the app; LISTEN, pg-boss and migrations prefer `DATABASE_URL_UNPOOLED` when set.    |
| `TEST_DATABASE_URL`                       | `postgres://postgres:dev@localhost:55432/app_test`      | Not needed on Vercel           | Dedicated database for Vitest integration tests. Reset helpers refuse to truncate anything else.                                                                                             |
| `DATABASE_URL_UNPOOLED`                   | unset (= `DATABASE_URL`)                                | Required with pooled hosting   | Session-mode connection for LISTEN, pg-boss and migrations, which transaction-mode poolers cannot serve. Set on Vercel (Neon integration injects it); leave unset on Docker.                 |
| `JOB_DISPATCH`                            | `boss`                                                  | `sweep` on Vercel              | `boss`: queue pg-boss jobs for `worker.js` (self-host). `sweep`: leave email/webhook rows pending for the `/api/jobs/*` cron endpoints (serverless).                                         |
| `ALLOW_MOCK_API`                          | `0`                                                     | `0` (off)                      | Serve the read-only mock fixture API (`/api/mock/*`) in production. Demos/screenshot jobs only; never enable on a real deployment.                                                           |
| `JOB_SECRET`                              | unset (dev fallback)                                    | **Required secret**            | Bearer token the standalone worker sends to `/api/jobs/*`. Dedicated to job authorization — never reuse `AUTH_SECRET`. The worker refuses to start in production without it.                 |
| `CRON_SECRET`                             | unset                                                   | **Secret** on Vercel           | Bearer token Vercel Cron sends to `/api/jobs/*`; accepted as a fallback when `JOB_SECRET` is unset. `AUTH_SECRET` is NOT accepted here.                                                      |
| `AUTH_SECRET`                             | `dev-only-auth-secret-change-me`                        | **Required secret**            | HMAC key for login codes and recovery hashes. Rotating it invalidates outstanding codes. The app refuses to start in production with the development default.                                |
| `TOTP_ENC_KEY`                            | `dev-only-totp-encryption-key-change-me-000000`         | **Required secret**            | AES-256-GCM key for stored TOTP secrets and webhook signing secrets. Rotating it requires re-encryption. The app refuses to start in production with the development default.                |
| `AI_ENC_KEY`                              | `dev-only-ai-encryption-key-change-me-000000`           | **Required secret**            | AES-256-GCM key for workspace AI API keys. Rotating it makes saved keys unreadable; owners re-enter them. The app refuses to start in production with the development default.               |
| `AI_ALLOW_PRIVATE_NETWORK`                | `0`                                                     | `0` unless self-hosting Ollama | Allow AI servers on loopback/private networks. Metadata and link-local addresses stay blocked.                                                                                               |
| `LINK_EMBED_ALLOW_PRIVATE_NETWORK`        | `0`                                                     | `0`                            | Allow wiki link-embed (Open Graph) fetches to private/loopback addresses. Separate from the AI flag because any signed-in user can paste a URL; metadata/link-local stay blocked either way. |
| `APP_URL`                                 | `http://localhost:4000`                                 | **Required**                   | Public origin for magic/invite links and the auth `Origin` guard. Must match the deployment host and protocol.                                                                               |
| `OIDC_ISSUER_URL`                         | unset                                                   | Optional                       | SSO provider issuer URL (roadmap Phase 12). SSO is enabled only when all three `OIDC_*` values are set.                                                                                      |
| `OIDC_CLIENT_ID`                          | unset                                                   | Optional                       | OAuth client id registered with the provider for this app.                                                                                                                                   |
| `OIDC_CLIENT_SECRET`                      | unset                                                   | **Secret**                     | OAuth client secret. The redirect URI to register is `<APP_URL>/api/auth/oidc/callback`.                                                                                                     |
| `TRUST_PROXY`                             | `0`                                                     | `1` in Compose or on Vercel    | Trust `X-Forwarded-For` for rate limits only when the sole ingress (Caddy, or Vercel's edge) overwrites the header. Otherwise all unproxied requests share one bucket.                       |
| `SMTP_HOST`                               | `localhost`                                             | Provider-specific              | SMTP server for login/invite/notification email. Local Mailpit: `localhost`; Compose: `mailpit`.                                                                                             |
| `SMTP_PORT`                               | `11025`                                                 | Provider-specific              | Local Mailpit SMTP port is `11025`; Compose internal port is `1025`.                                                                                                                         |
| `SMTP_USER` / `SMTP_PASS`                 | empty                                                   | Provider-specific              | SMTP credentials. Empty is fine for Mailpit.                                                                                                                                                 |
| `SMTP_FROM`                               | `Agile <no-reply@example.test>`                         | **Recommended**                | From address; use a verified domain in production.                                                                                                                                           |
| `RUSTFS_ENDPOINT`                         | `http://localhost:9000`                                 | Attachments                    | Server-side RustFS endpoint. Compose uses `http://rustfs:9000`.                                                                                                                              |
| `RUSTFS_PUBLIC_ENDPOINT`                  | value of `RUSTFS_ENDPOINT`                              | Uploads                        | Host used only for presigned URLs. Production sets `https://files.<DOMAIN>`; Caddy forwards the path unchanged because S3 signatures cover it.                                               |
| `RUSTFS_BUCKET`                           | `attachments` (`attachments-test` when `NODE_ENV=test`) | Attachments                    | Bucket name.                                                                                                                                                                                 |
| `RUSTFS_ACCESS_KEY` / `RUSTFS_SECRET_KEY` | `dev` / `dev-secret-change-me`                          | Attachments secret             | RustFS credentials; replace in production.                                                                                                                                                   |

## Operational variables (read by scripts)

These are not part of the app's runtime config. Scripts, tests and build tooling read them directly when they run.

| Variable                                              | Used by                                         | Purpose                                                                                                                                                         |
| ----------------------------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `MAILPIT_URL`                                         | `e2e/login.spec.ts`                             | Mailpit HTTP API for the login spec; default `http://127.0.0.1:11125`.                                                                                          |
| `E2E_BASE_URL`                                        | `playwright.config.ts`                          | Override the app origin for Playwright; default `http://localhost:4000`.                                                                                        |
| `E2E_LOAD`                                            | `e2e/load.spec.ts`                              | Set to `1` to run the K9 50-user probe (CI does this against the production build).                                                                             |
| `K9_P95_MS`                                           | `e2e/load.spec.ts`                              | p95 target for K9; default `5000` ms.                                                                                                                           |
| `SCREENSHOT_PORT`                                     | `scripts/screenshots.ts`                        | Temporary screenshot server port; default `3100`.                                                                                                               |
| `PORT`                                                | Next server / Compose                           | App listen port; `4000`.                                                                                                                                        |
| `DOMAIN`, `POSTGRES_DB`, `POSTGRES_USER`, `APP_IMAGE` | `docker/docker-compose.yml`, Caddy              | Compose/Caddy configuration; defaults are provided. `APP_IMAGE` selects the app/worker image (published tag in production, `jira-wiki:dev` when built locally). |
| `BACKUP_DIR`                                          | `scripts/backup.sh`, `scripts/backup-rustfs.sh` | Where dumps and bucket mirrors are written.                                                                                                                     |
| `REGISTRY`, `IMAGE_NAME`, `VERSION`                   | `scripts/release.sh`                            | Docker image target; defaults to `ghcr.io/<lowercase GITHUB_REPOSITORY>` and the git tag/sha.                                                                   |
| `APP_VERSION` (Docker build argument)                 | `docker/Dockerfile`                             | Set by `scripts/release.sh` from `VERSION`; stamped into the PWA service worker. `dev` if unset.                                                                |
| `EMAIL_TEST_TO`                                       | `pnpm email:test`                               | Recipient for the manual email smoke test.                                                                                                                      |

`.env.example` intentionally omits secrets; it includes placeholders for the app variables above. Internationalisation adds no environment variables.

## Where values come from

- **Local host development:** `.env` or `.env.local` (gitignored). Defaults in `lib/env.ts` point at local Compose ports.
- **Docker Compose:** `.env.production` plus `secrets/pg_password`. `scripts/dev-up.sh` generates development-only values and applies `docker/dev-host-ports.yml`.
- **Vercel:** project environment variables. Use `vercel env add <NAME> production,preview,development` and `vercel env pull .env.local` to sync locally. Deploys run `pnpm vercel-build` (`node migrate.js && next build`), so pending migrations apply automatically; a failed migration fails the deploy instead of drifting silently. Step-by-step setup is in [`vercel.md`](vercel.md).

The Neon marketplace integration also injects `POSTGRES_URL`, `PGHOST`, `NEON_*` and `AWS_*` variables. The app now reads `DATABASE_URL_UNPOOLED` when present and falls back to `AWS_ENDPOINT_URL_S3` / `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` for the `RUSTFS_*` storage settings; the remaining injected names are ignored.

## Current deployment state

> **Snapshot, not a live check.** This section records how one particular deployment was set up when it was last reviewed. It can be out of date, and `runbook.md` describes the standard self-hosted (Docker + Caddy) setup, which differs from the Vercel/Neon notes below. Confirm the real state of your environment before relying on any line here, and update this section whenever the deployment changes.

- `DATABASE_URL` points at the Neon database `neondb` (us-east-1). Migrations through `0034_sprint_one_active_idx` are applied (caught up on 2026-12-11 after code/DB drift broke admin workspace creation; `vercel-build` now applies migrations on every deploy).
- `AUTH_SECRET`, `TOTP_ENC_KEY` and `APP_URL` are set as Vercel variables.
- `SMTP_*` variables are present in the project env (last pulled 2026-12-12), but delivery itself is unverified: email sending uses the best-effort `deliver()` helper in `lib/email.ts`, whose failures are logged without codes or tokens and do not fail the request. See the Gmail notes and troubleshooting in [`vercel.md`](vercel.md).
- System admins may optionally complete `cli.js setup-admin-2fa` before they can sign in (or enroll later in Account → Security); enrollment is not required to sign in.

## Safety rules

- Never commit real secrets, real email addresses or production URLs to fixtures/tests; use `*.example.test`.
- Generate secrets with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
- Keep `.env*`, `.vercel/` and `secrets/` ignored; only `.env.example` is committed.
- Treat `AUTH_SECRET`, `TOTP_ENC_KEY`, `JOB_SECRET`, `SMTP_PASS` and `RUSTFS_SECRET_KEY` as secrets requiring manual review before rotation.
