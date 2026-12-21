# Running on Vercel (free tier)

This guide gets you from an empty Vercel account to a running app on the free tier, using Neon for Postgres, Cloudflare R2 for attachments and Gmail for outgoing mail — a $0/month setup for a small team or personal use.

It is the entry point for this deployment. Details that only matter after a successful start (releases, rollback policy) stay in [`runbook.md`](runbook.md), and every environment variable is listed in [`env.md`](env.md). For the self-hosted equivalent, see [`docker.md`](docker.md).

There are two parts. Do not mix their accounts or secrets:

| Part                     | What happens there                                     | Start here |
| ------------------------ | ------------------------------------------------------ | ---------- |
| **A. External services** | Neon database, R2 bucket, Gmail sending account        | Part A     |
| **B. Vercel project**    | Env vars, crons, first deploy, first workspace, verify | Part B     |

**In this guide:** the stack, Part A (external services), Part B (the Vercel project), what to do after the first launch, free-tier limits, day-2 operations, and troubleshooting.

## The stack

There is no server and no Docker here. Each Compose service maps to a managed equivalent, and the worker is replaced by cron-triggered sweep endpoints:

| Docker service | Vercel equivalent                 | Job                                                                    |
| -------------- | --------------------------------- | ---------------------------------------------------------------------- |
| `app`          | Vercel Functions (Next.js)        | Pages, API, server actions, inbound webhook receiver                   |
| `worker`       | Vercel Cron → `/api/jobs/*`       | Digest, automation scans, sprint cycles, email/webhook sweeps, cleanup |
| `caddy`        | Vercel platform                   | TLS, routing, security headers from `next.config.ts`                   |
| `postgres`     | Neon Postgres (Free)              | Database; pooled URL for queries, unpooled for LISTEN/jobs/migrations  |
| `rustfs`       | Cloudflare R2 bucket              | S3-compatible attachment storage (presigned URLs)                      |
| `mailpit`      | Gmail SMTP (`smtp.gmail.com:587`) | Real outgoing mail                                                     |

**Three rules that prevent most confusion:**

1. Set `JOB_DISPATCH=sweep` on Vercel. Without it the app queues pg-boss jobs (`email.send`, `webhook.deliver`) that nothing will ever consume — there is no worker. Rows stay pending in Postgres and the cron sweeps process them. The Docker deployment keeps the default `boss` mode with its worker. Video compression needs that worker, so in `sweep` mode uploaded videos are stored as they are.
2. Environment changes only apply to **new deployments**. After editing any variable in the dashboard, redeploy (Deployments → ⋯ → Redeploy) or the running functions keep the old values.
3. Migrations run **at build time** here, unlike Docker: `vercel-build` (`node migrate.js && next build`) applies them on every deploy, and a failed migration fails the deploy instead of drifting silently. Keep migrations additive so the previous deployment still runs during rollout.

## Part A — External services

### A1. Neon database

If you imported the project through Vercel's storage integrations, Neon is already attached and injects `DATABASE_URL` (pooled) plus `DATABASE_URL_UNPOOLED` (session-mode) — that split is required: LISTEN/NOTIFY, pg-boss locks and migrations need the unpooled connection, normal queries use the pooled one. If you created Neon separately, create a project, then set both variables in Vercel from the Neon dashboard connection strings (enable the pooler for `DATABASE_URL`, use the direct host for the unpooled one).

Keep Neon autosuspend at its default (5 minutes idle). The Free plan budget is 100 CU-hours/month at the 0.25 CU floor (~400 active hours): anything that keeps the database awake around the clock (a polling worker, minutely crons, many always-open tabs on the SSE stream) burns 0.25 × 720 ≈ 180 CU-hours and gets compute suspended around day 17. Request-driven use that idles overnight fits easily. Storage allowance (~1 GB) is ample for a small team because attachments live in R2, not Postgres.

### A2. R2 bucket for attachments

1. Cloudflare dashboard → R2 → create a bucket, e.g. `agile-attachments`.
2. R2 → Manage API tokens → Create API token: Object Read & Write, scoped to that bucket. Copy the Access Key ID and Secret (shown once).
3. Bucket → Settings → CORS policy → paste this, with your production origin replacing the placeholder (this mirrors what `worker.js` applies to RustFS automatically on the Docker path):

   ```json
   [
     {
       "AllowedOrigins": ["https://YOUR-APP-DOMAIN"],
       "AllowedMethods": ["GET", "PUT", "HEAD"],
       "AllowedHeaders": ["*"],
       "ExposeHeaders": ["ETag", "Content-Length"],
       "MaxAgeSeconds": 3600
     }
   ]
   ```

You will enter the credentials as `RUSTFS_*` variables in B2. The app also falls back to `AWS_ENDPOINT_URL_S3` / `AWS_ACCESS_KEY_ID` / `AWS_SECRET_ACCESS_KEY` when the `RUSTFS_*` names are unset, if your storage integration injects those names instead.

### A3. Gmail SMTP

On the sending Google account: enable 2-Step Verification, then Security → App passwords → create one (e.g. “Agile”) and use that 16-character password (spaces removed) as `SMTP_PASS`. You will enter these in B2:

- `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=587`
- `SMTP_USER` = the Gmail address, `SMTP_FROM` = the same address
  (personal Gmail cannot send as a custom domain; that needs Google Workspace, which also raises the limit below)

Limits to know before you rely on it: **500 recipients/day** rolling cap for personal Gmail (2,000 for paid Workspace), shared by login codes, invites, mention mail and digests. The app logs SMTP failures but never surfaces them to users, so quota exhaustion or a Google “suspicious sign-in” block presents as codes that simply never arrive — check Vercel function logs if that happens.

## Part B — Vercel project

### B1. Connect the repo

Import the GitHub repository in Vercel (or run `vercel link` in a checkout). Vercel auto-detects Next.js; the only build customization is the existing `vercel-build` script in `package.json`, which runs migrations first. Note which branch is the Production branch (Settings → Git) — deploys, crons and the env values below apply to it. Each deploy stamps the PWA service worker with `VERCEL_GIT_COMMIT_SHA` (the `prebuild` step), so installed apps pick up the new version on their next visit.

### B2. Set the environment variables

In Vercel → Settings → Environment Variables (Production scope), set at least:

| Variable                                                            | Production value                                                                                    |
| ------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`                                                      | Neon **pooled** connection string                                                                   |
| `DATABASE_URL_UNPOOLED`                                             | Neon **direct/session-mode** connection string                                                      |
| `APP_URL`                                                           | `https://<domain>` — exact origin, **no trailing slash** (magic links + R2 CORS)                    |
| `AUTH_SECRET`, `TOTP_ENC_KEY`                                       | Fresh random secrets (`openssl rand -hex 32`); rotating later invalidates codes/TOTP                |
| `AI_ENC_KEY`                                                        | Fresh random secret; without it the dev-default key is used and saving workspace AI keys is refused |
| `CRON_SECRET`                                                       | Fresh random secret; Vercel Cron sends it as the bearer token to `/api/jobs/*`                      |
| `JOB_DISPATCH`                                                      | `sweep` (see rule 1)                                                                                |
| `TRUST_PROXY`                                                       | `1` (without it every user shares one auth rate-limit bucket)                                       |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `SMTP_FROM` | Gmail values from A3                                                                                |
| `RUSTFS_ENDPOINT`                                                   | `https://<account-id>.r2.cloudflarestorage.com`                                                     |
| `RUSTFS_PUBLIC_ENDPOINT`                                            | Same value (presigned URLs are browser-facing)                                                      |
| `RUSTFS_ACCESS_KEY` / `RUSTFS_SECRET_KEY`                           | R2 token credentials from A2                                                                        |
| `RUSTFS_BUCKET`                                                     | The bucket name from A2                                                                             |

Optional branding works here too: set `APP_NAME`, `APP_TAGLINE` and `APP_PRIMARY_COLOR` as ordinary variables. There is no bind-mounted `./branding/` folder on Vercel, so host your logo on the `APP_URL` origin (for example in `public/`, in your fork) or on the R2 files origin and set `APP_LOGO_URL` to it. See [Branding](docker.md#branding-make-it-your-own).

`vercel env pull .env.local` syncs these into a local checkout when you need them for CLI steps (B5/B6); `.env.local` is gitignored — never commit it, and never paste secret values into chat/issues.

### B3. Know the crons you are getting

`vercel.json` declares seven **daily** crons (the Hobby maximum frequency; expressions more frequent than once/day fail the deployment on Hobby, and Hobby timing precision is ±59 minutes):

| Schedule (UTC) | Path                            | What it does                                                    |
| -------------- | ------------------------------- | --------------------------------------------------------------- |
| `17 3 * * *`   | `/api/jobs/cleanup`             | Expired codes/sessions/rate limits/receipts; orphan attachments |
| `5 5 * * *`    | `/api/jobs/automation-schedule` | Scheduled automation rules (up to 24h late on this tier)        |
| `15 5 * * *`   | `/api/jobs/sprint-cycles`       | Automatic sprint rollover                                       |
| `0 7 * * *`    | `/api/jobs/digest`              | Forced once-daily digest to all daily-digest users              |
| `20 7 * * *`   | `/api/jobs/email-catchup`       | Pending notification emails over SMTP                           |
| `30 7 * * *`   | `/api/jobs/automation-due`      | Due-soon automations/alerts, stale-page nudges                  |
| `40 7 * * *`   | `/api/jobs/webhook-deliveries`  | Pending outbound webhooks (2xx = delivered, bounded retries)    |

On Vercel Pro you may raise email/webhook/automation-schedule to minutely or hourly expressions; keep the digest cron daily (its GET handler forces a full run, which hourly would turn into hourly mail).

### B4. Deploy

Push/merge to the Production branch (or Deployments → Deploy). The build runs `node migrate.js && next build`; if migrations fail, the deploy fails and the previous deployment keeps serving — fix forward with a new commit. After the first successful deploy, open the **Cron** tab and confirm all seven jobs are registered.

### B5. Create the first workspace and owner

There is no database to shell into, so bootstrap from a checkout with the production database URL in the environment (the shell value wins over `.env.local`):

```bash
DATABASE_URL='<DATABASE_URL_UNPOOLED value>' node cli.js create-workspace \
  --name "My Workspace" --owner-email you@example.com --owner-name "Your Name"
```

> **Never run `pnpm seed` against this database** — it creates known demo users (`example.test` addresses). Production gets its first workspace from this CLI step; later workspaces can be created in the UI at `/admin/workspaces` once a system admin exists.

### B6. (Recommended) Make that owner a system admin

```bash
DATABASE_URL='<DATABASE_URL_UNPOOLED value>' node cli.js promote-admin --email you@example.com
DATABASE_URL='<DATABASE_URL_UNPOOLED value>' node cli.js setup-admin-2fa --email you@example.com
```

2FA enrollment is optional for admins (see `docker.md` B7 for the semantics); hand the printed secret/recovery codes to the admin over a secure channel.

### B7. Verify

```bash
curl -fsS https://<domain>/api/health                          # database reachable
curl -s -o /dev/null -w '%{http_code}\n' https://<domain>/api/jobs/cleanup   # expect 401 (auth works)
```

Then open `https://<domain>`, sign in with the emailed code (this verifies Gmail SMTP end-to-end), and smoke-test: create an issue, attach a file (exercises R2 presigned PUT + CORS), download it back.

### B8. Demo mode (optional)

A click-through demo needs no worker and no email: with `DEMO_MODE=1` the login page offers the three demo roles and `/api/auth/login-code` returns their six-digit codes, so the `sweep` job mode changes nothing for sign-in.

1. **Use a dedicated Neon database.** Demo mode seeds known accounts (`owner@`, `member@`, `admin@example.test` - the admin is a system admin), so it must never share a database with real data.
2. **Load the demo data from a checkout** with the Neon URL: `DATABASE_URL=<neon-url> pnpm seed` (the rich demo workspace; `pnpm seed:base` is the minimal fixture).
3. **Set `DEMO_MODE=1`** in Vercel's env and redeploy.
4. **Reset periodically.** There is no reset endpoint and no cron for it: run `DEMO_MODE=1 DATABASE_URL=<neon-url> pnpm demo:reset` from a checkout (it refuses without `DEMO_MODE=1` and a demo-looking database). It empties every table in the `public` schema and reseeds; uploaded files in R2 are not removed.

> **Warning:** anyone who can reach the deployment can sign in as those three accounts, including the system admin. Keep it a dedicated demo instance and turn `DEMO_MODE` off before it holds anything real.

## After the first launch

1. Enter the code from your inbox. If no code arrives, check the Vercel function logs for SMTP errors: app-password rejection, Google blocking datacenter sign-ins, or the 500/day quota all fail **silently** for users.
2. You land in the empty workspace from B5. Create the first project from the home/projects empty state (**Create your first project**).
3. Invite your team: **Settings → Members** (owners only) emails invites.
4. Smoke-test the moving parts: create an issue, comment with an `@mention` (in-app notification within ~60s via poll; the email arrives at the next 07:20 UTC sweep), attach a file, publish a wiki page.
5. Protect the keys: losing `TOTP_ENC_KEY` locks out stored 2FA secrets and losing `AI_ENC_KEY` makes saved AI keys unreadable. The values live in the Vercel dashboard and your local `.env.local` — back both up somewhere safe and offline before inviting real users.

## Free-tier limitations (vs the Docker deployment)

| Area                    | Docker (worker)                    | This setup (Hobby + sweeps)                         |
| ----------------------- | ---------------------------------- | --------------------------------------------------- |
| Notification email      | Immediate (queued, worker sends)   | Next daily 07:20 UTC sweep                          |
| Outbound webhooks       | Immediate with 30s-backoff retries | Next daily 07:40 UTC sweep; retries next day        |
| Scheduled automations   | Hourly scan                        | Daily scan — fires up to 24h late                   |
| Digests                 | 08:00 in each user's timezone      | One forced run at 07:00 UTC for everyone            |
| Sprint cycles, due scan | Daily                              | Daily ✓ (Hobby jitter ±59 min)                      |
| Realtime bell           | Live via LISTEN/NOTIFY             | 60s poll fallback; SSE capped at 60s per connection |
| Cleanup                 | Daily/hourly in worker             | Daily cron ✓                                        |

Hard ceilings to watch: Neon 100 CU-hours/month (suspends compute at the cap until reset — an always-awake database exhausts it around day 17), Gmail 500 recipients/day, Vercel Hobby allowances (1M invocations, 100 GB transfer, 4 CPU-hours, 360 GB-hours provisioned memory — long-lived SSE tabs are the main memory-hours drain), and Hobby's personal/non-commercial use terms.

## Day-2 operations

| Task              | How                                                                                                                                                                                                                                                                         |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Status / health   | Vercel dashboard · `curl -fsS https://<domain>/api/health`                                                                                                                                                                                                                  |
| Logs              | Vercel → Project → Logs (filter by route, e.g. `/api/jobs/cleanup`)                                                                                                                                                                                                         |
| Cron health       | Vercel → Project → Cron; a job missing runs usually means its route returned non-200 — check that run's logs                                                                                                                                                                |
| Update            | Merge/push to the Production branch; `vercel-build` migrates, then builds                                                                                                                                                                                                   |
| Rollback          | Deployments → ⋯ → Promote previous deployment to Production (instant; safe while migrations stay additive)                                                                                                                                                                  |
| Env change        | Settings → Environment Variables, then **redeploy** (rule 2)                                                                                                                                                                                                                |
| Run a job now     | `curl -H "Authorization: Bearer <CRON_SECRET>" https://<domain>/api/jobs/cleanup`                                                                                                                                                                                           |
| Backups           | Neon: point-in-time restore/branches in the Neon console, plus a manual `pg_dump` against the unpooled URL on a schedule you control. R2: enable bucket versioning or replicate the bucket; the Docker `scripts/backup*.sh` targets Compose volumes and does not apply here |
| Send a test email | Trigger `/api/jobs/email-catchup` after creating a mention, or check the sign-in code flow (B7)                                                                                                                                                                             |

## Troubleshooting

| Symptom                                                       | Likely cause and fix                                                                                                                                                                           |
| ------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Deploy fails: “Hobby accounts are limited to daily Cron Jobs” | A cron expression runs more than once/day. Keep every schedule daily on Hobby (B3); minutely/hourly needs Pro.                                                                                 |
| Cron runs return 401                                          | `CRON_SECRET` in Vercel env doesn't match what Cron sends, or the variable was added after the last deploy — set it and redeploy. (`AUTH_SECRET` alone no longer authorizes job routes.)       |
| Attachments fail with 403 in the browser                      | R2 CORS missing/wrong origin (A2), a trailing slash in `APP_URL`, or `RUSTFS_PUBLIC_ENDPOINT` still pointing at an internal/localhost value.                                                   |
| Login codes never arrive                                      | Gmail App Password wrong/revoked, Google blocking datacenter SMTP auth, or the 500/day quota hit. Check function logs for the SMTP error class; personal Gmail cannot send as a custom domain. |
| Everyone gets rate-limited together                           | `TRUST_PROXY` unset → all requests share the `0.0.0.0` bucket. Set `TRUST_PROXY=1` and redeploy.                                                                                               |
| App suddenly unreachable (`compute is suspended`)             | Neon Free compute allowance exhausted (see Free-tier limitations). Wait for the monthly reset, reduce always-on activity, or upgrade Neon.                                                     |
| Bell updates lag ~60s; “connecting” dot                       | Expected on this tier: LISTEN is best-effort on pooled connections and SSE connections are capped at 60s; the 60s poll still delivers.                                                         |
| Env var changed but nothing changed                           | Rule 2: redeploy. Env edits never apply to already-running deployments.                                                                                                                        |
| Build fails at the migrate step                               | `DATABASE_URL_UNPOOLED` missing/wrong (migrations prefer it), or a migration is incompatible with the pooled endpoint. Check the build log; fix forward.                                       |
| Saving an AI key is refused                                   | `AI_ENC_KEY` unset → the dev-default key is rejected in production. Set a dedicated value (B2) and redeploy.                                                                                   |

## See also

- [`env.md`](env.md) — every variable, its default, and which are secret
- [`docker.md`](docker.md) — the self-hosted Compose deployment this replaces
- [`runbook.md`](runbook.md) — releases, rollback policy, installable-app checks (Docker-oriented where noted)
- [`glossary.md`](glossary.md) — unfamiliar terms (serverless, presigned URL, pooler)
- `README.md` — host-side development and e2e tests
