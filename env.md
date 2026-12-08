# Environment variables

All environment access is centralised in `lib/env.ts` (Zod-parsed once at startup). No other file should read `process.env` directly. Copy `.env.example` to `.env` for host development or `.env.production` for Docker Compose; both are gitignored.

## Core variables

| Variable                                  | Default                                            | Production           | Purpose                                                                                                                                                                                                                                                                                |
| ----------------------------------------- | -------------------------------------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                | `development`                                      | Set by Next/Vitest   | Selects `development`, `test` or `production`. Usually not set by hand. In `test`, `db/index.ts` connects to `TEST_DATABASE_URL`.                                                                                                                                                      |
| `DATABASE_URL`                            | `postgres://postgres:dev@localhost:55432/app`      | **Required**         | Postgres connection string used by the app, `migrate.js`, `worker.js` and `cli.js`. On Vercel this comes from the connected Neon database. Use the pooled URL for the app; the unpooled URL is safer for migrations.                                                                   |
| `TEST_DATABASE_URL`                       | `postgres://postgres:dev@localhost:55432/app_test` | Not needed on Vercel | Dedicated database for Vitest integration tests. The reset helpers refuse to truncate any other database.                                                                                                                                                                              |
| `AUTH_SECRET`                             | `dev-only-auth-secret-change-me`                   | **Required secret**  | HMAC key for six-digit login codes and recovery-code hashes. Generate 32+ random bytes. Rotating it invalidates outstanding codes and recovery codes.                                                                                                                                  |
| `TOTP_ENC_KEY`                            | `dev-only-totp-encryption-key-change-me-000000`    | **Required secret**  | AES-256-GCM key (32+ characters) for stored TOTP secrets. Rotating it requires re-encrypting existing secrets.                                                                                                                                                                         |
| `APP_URL`                                 | `http://localhost:4000`                            | **Required**         | Public origin used for magic links, invite links and the `Origin` guard on state-changing auth routes. Must match the deployment host and protocol exactly — on Vercel: `https://agile-dusky-psi.vercel.app`.                                                                          |
| `SMTP_HOST`                               | `localhost`                                        | Provider-specific    | SMTP server for login/invite/notification emails. Local Mailpit: `localhost`; Compose: `mailpit`.                                                                                                                                                                                      |
| `SMTP_PORT`                               | `11025`                                            | Provider-specific    | Local Mailpit SMTP port is `11025`; Compose internal port is `1025`.                                                                                                                                                                                                                   |
| `SMTP_USER` / `SMTP_PASS`                 | empty                                              | Provider-specific    | SMTP credentials. Empty is fine for Mailpit.                                                                                                                                                                                                                                           |
| `SMTP_FROM`                               | `Agile <no-reply@example.test>`                    | **Recommended**      | From address. Use a verified domain in production (for example `mail.jhor.express`).                                                                                                                                                                                                   |
| `RUSTFS_ENDPOINT`                         | `http://localhost:9000`                            | Phase 5              | RustFS (S3-compatible object store) endpoint the **server** talks to. Compose uses `http://rustfs:9000`; no browser ever sees it.                                                                                                                                                      |
| `RUSTFS_PUBLIC_ENDPOINT`                  | value of `RUSTFS_ENDPOINT`                         | Phase 9b             | Endpoint used **only to presign**: the host a browser is given for upload and download URLs. Production sets `https://files.<DOMAIN>`, which the Caddy `files.` site proxies to RustFS with the path unchanged (rewriting it breaks the signature). Bucket CORS is set from `APP_URL`. |
| `RUSTFS_BUCKET`                           | `attachments`                                      | Phase 5              | Bucket name.                                                                                                                                                                                                                                                                           |
| `RUSTFS_ACCESS_KEY` / `RUSTFS_SECRET_KEY` | `dev` / `dev-secret-change-me`                     | Phase 5 secret       | RustFS credentials. Replace in production.                                                                                                                                                                                                                                             |

## Where values come from

- **Local host development:** `.env` or `.env.local` (gitignored). Defaults in `lib/env.ts` point at local Compose ports (Postgres `55432`, Mailpit SMTP `11025`).
- **Docker Compose:** `.env.production` plus `secrets/pg_password`. `scripts/dev-up.sh` generates development-only values from `.env.example` and rewrites hostnames to Compose service names.
- **Vercel:** project environment variables. Secrets (`AUTH_SECRET`, `TOTP_ENC_KEY`) are stored encrypted; config values (`DATABASE_URL`, `APP_URL`) are readable. Use `vercel env add <NAME> production,preview,development` and `vercel env pull .env.local` to sync locally.

The Neon marketplace integration also injects `POSTGRES_URL`, `POSTGRES_URL_NON_POOLING`, `PGHOST`, `PGUSER`, `PGPASSWORD`, `NEON_*` and `AWS_*` variables. The app does **not** read them — only `DATABASE_URL` matters.

## Current deployment state

- `DATABASE_URL` is connected to the Neon free-tier database `agile-postgres` (region `iad1`) and migrations have been applied.
- `AUTH_SECRET`, `TOTP_ENC_KEY` and `APP_URL` are set as Vercel secrets.
- No SMTP provider is configured. Email sending uses the best-effort `deliver()` helper in `lib/email.ts`: failures are logged (with recipient/template, never codes or tokens) and do not fail the request. Login codes are created and stored hashed, but not delivered.

## Safety rules

- Never commit real secrets, real email addresses or production URLs to fixtures/tests; use `*.example.test`.
- Generate secrets with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
- Keep `.env*`, `.vercel/` and `secrets/` ignored; only `.env.example` is committed.
- Treat `AUTH_SECRET`, `TOTP_ENC_KEY`, `SMTP_PASS`, `RUSTFS_SECRET_KEY` as secrets requiring a manual review before rotation.
