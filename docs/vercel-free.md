# Free-tier Vercel deployment (Hobby + Neon + R2 + Gmail)

A $0/month topology for small-team/personal use: the Next.js app runs entirely
on Vercel functions, Postgres on Neon Free, attachments on Cloudflare R2, and
mail via Gmail SMTP. There is **no always-on worker** — background work runs
through cron-swept `/api/jobs/*` endpoints instead of pg-boss consumers.

## What the code does (already implemented)

- `JOB_DISPATCH=sweep` switches producers off pg-boss: notification rows stay
  `email_pending` for the email catch-up sweep, webhook delivery rows stay
  `pending` for the delivery sweep, and the digest sends directly over SMTP.
  Default remains `boss` (self-hosted worker path unchanged).
- `DATABASE_URL_UNPOOLED` (session-mode Neon URL, already injected by the
  Neon Vercel integration) is used for LISTEN, pg-boss, and migrations;
  pooled `DATABASE_URL` serves normal queries.
- Storage env falls back to `AWS_*` integration vars, so `RUSTFS_*` names can
  point at R2 without renaming anything in the dashboard.
- `vercel.json` declares daily crons (the Hobby maximum frequency):
  sprint cycles 05:15, automation schedule 05:05, digest 07:00 (forced
  once-daily run to all daily-digest users), email catch-up 07:20,
  automation due-scan 07:30, webhook deliveries 07:40, cleanup 03:17 (UTC).
  Hobby timing precision is ±59 minutes.
- The SSE stream route caps at `maxDuration = 60`; the bell also poll-refetches
  every 60s, so live updates are best-effort on this tier.

Known degradations vs the Docker deployment: notification emails and outbound
webhooks can lag up to a day (daily sweeps), scheduled automations fire up to
24h late, digest arrives at a fixed UTC hour instead of each user's local
08:00, and realtime bell updates arrive via the 60s poll. On Vercel Pro, raise
the email/webhook/automation crons to minutely/hourly frequencies (keep the
digest cron daily — its GET handler forces a full run).

## What you configure (dashboard only — secrets never leave your accounts)

1. **Neon** — nothing to do if the existing integration is attached:
   `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED` are already injected.
   Keep autosuspend at the default 5 minutes; do not add polling clients.
2. **Cloudflare R2** — create a bucket (e.g. `agile-attachments`) and an
   API token scoped to it (Object Read & Write). In the Vercel project's
   Production env, set:
   - `RUSTFS_ENDPOINT` = `https://<account-id>.r2.cloudflarestorage.com`
   - `RUSTFS_PUBLIC_ENDPOINT` = same value
   - `RUSTFS_ACCESS_KEY`, `RUSTFS_SECRET_KEY` = token values
   - `RUSTFS_BUCKET` = bucket name
     Then set this CORS policy on the bucket (R2 dashboard → bucket → Settings
     → CORS policy), replacing the origin with your production `APP_URL`:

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

3. **Gmail SMTP** — on the sending Google account enable 2-Step Verification,
   create an App Password (Google Account → Security → App passwords), then
   set in Vercel Production env: `SMTP_HOST=smtp.gmail.com`,
   `SMTP_PORT=587`, `SMTP_USER=<the gmail address>`,
   `SMTP_PASS=<app password, spaces removed>`,
   `SMTP_FROM=<same gmail address>` (display name optional). Limits: 500
   recipients/day rolling (personal) — login codes, invites, mentions and
   digests all draw from it, and failures are log-only in the app.
4. **Vercel project env (Production)** — set:
   - `TRUST_PROXY=1` (required: otherwise all users share one rate-limit bucket)
   - `JOB_DISPATCH=sweep`
   - `AI_ENC_KEY` and `CRON_SECRET` — generated values are in `.env.local`
     in this repo checkout; copy them into the dashboard (never commit).
   - `APP_URL` must equal the production domain exactly (magic links + CORS).
5. **Redeploy** the production branch after the env changes, then smoke-test:
   sign in by email code, create an issue, mention a teammate, upload an
   attachment, and check the Cron tab in Vercel for the 03:17 cleanup run.

## Cost guardrails on free tiers

- Neon Free: 100 CU-hours/month. Anything that keeps the database awake
  (a polling worker, minutely crons, an always-open LISTEN from many tabs)
  can exhaust it (~0.25 CU × 720h = 180 CU-hours) and suspends compute until
  reset. Keep activity request-driven.
- Vercel Hobby: non-commercial use terms, 1 seat; usage pauses (not bills)
  at limits — 1M function invocations, 100 GB transfer, 4 CPU-hours,
  360 GB-hours provisioned memory (long-lived SSE tabs are the main drain).
- Gmail quota exhaustion presents as silently missing mail (codes/invites);
  if users report missing codes, check the Vercel function logs for SMTP errors.
