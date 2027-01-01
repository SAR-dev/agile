# 10 — Notifications and background jobs

Notifications write rows in Postgres, a live SSE stream refreshes the bell, and email / digests / cleanup / video / webhooks / reminders run in a separate `worker.js` process on top of **pg-boss** (Postgres-backed job queue — no Redis). Email delivery is **best-effort**: a failure is logged without codes or tokens and never fails the originating request.

## From product event to bell and email

```mermaid
flowchart TB
    Prod["Product events<br/>assignee, status, mentions, replies,<br/>page publish/watch, access requests,<br/>due alerts, automation notify"]
    Bus["lib/notifications/bus.ts notifyUser()"]
    Pref["Skip deactivated / system admin;<br/>load notification_prefs + user_settings;<br/>both channels off → return"]
    TX["Transaction:<br/>optional coalesce via advisory lock<br/>or INSERT notifications<br/>(email_pending = emailEnabled)"]
    Notify["pg_notify('agile_notifications', ids only)"]
    SSE["lib/notifications/realtime.ts<br/>one session-mode pg.Client LISTEN<br/>→ /api/notifications/stream SSE"]
    Bell["Bell: SSE event → authenticated refetch<br/>+ 60 s polling fallback"]
    Inbox["Inbox: /w/[ws]/notifications<br/>tabs, snooze, archive, mark read"]
    Mail["Immediate email<br/>(unless daily digest or heavy watcher)"]
    Bus --> Pref --> TX --> Notify --> SSE --> Bell
    TX --> Inbox
    TX --> Mail
    Prod --> Bus
```

Key invariants:

- **No content on the wire:** `pg_notify` payload and SSE `event: notification` carry only ids and timestamps; the browser refetches data through authenticated actions.
- **Access re-check at send time:** `filterViewableByUser()` re-checks project role and page access before composing an email, so a permission change between notification and delivery suppresses the mail.
- **One `pg.Client` for `LISTEN`** using `sessionDatabaseUrl` (transaction poolers cannot `LISTEN`); SSE uses `: ping` every 25 s and `maxDuration = 60` so serverless reclaims the connection and `EventSource` reconnects.
- **Coalescing:** event types that support `coalesce` take `pg_advisory_xact_lock(hashtext('notify-coalesce:...'))` and refresh an existing unread row within a time window instead of inserting duplicates.
- **Heavy watchers** (≥ 10 watched tickets) and users on the **daily digest** skip immediate emails and get grouped digests.
- **Claim-before-send:** `queueNotificationEmails()` and `sendDailyDigests()` atomically set `emailed_at` and `email_pending = false` with `WHERE email_pending = true AND emailed_at IS NULL RETURNING id`; on SMTP failure the claim is released back to pending. Digests run at **08:00 in the user's timezone** (with a UTC `force` option for serverless cron).
- **Automation notifications are in-app only** (`IN_APP_ONLY_TYPES`), never emailed or digested.
- Notification retention: 90 days (`cleanup.expired`); `ticket_events` are retained forever.

## Dispatch modes

```mermaid
flowchart LR
    subgraph Boss["JOB_DISPATCH=boss (Docker / self-hosted)"]
        App["app / services"] -->|"sendJob / enqueueDelivery"| PG[("pg-boss queues<br/>in PostgreSQL")]
        PG --> W["worker.js<br/>13 job handlers<br/>+ UTC schedules"]
        W -->|"POST /api/jobs/*<br/>Bearer JOB_SECRET"| Cron["app/api/jobs/*"]
        W --> SMTP["SMTP"]
        W --> S3["RustFS"]
    end
    subgraph Sweep["JOB_DISPATCH=sweep (serverless)"]
        A2["app leaves rows<br/>email_pending / pending delivery"] --> V["vercel.json crons<br/>GET /api/jobs/*"]
        V --> H["sweep handlers<br/>(FOR UPDATE SKIP LOCKED)"]
        H --> SMTP2["SMTP"]
    end
```

All `/api/jobs/*` endpoints call `authorizedJob()` (`lib/jobs/authorize.ts`): constant-time comparison of `sha256Hex(Bearer)` against `JOB_SECRET` (fallback `CRON_SECRET`), **never `AUTH_SECRET`**, fail-closed when no secret is set. `withJobRequestId` adds correlation IDs. Both POST (worker) and GET (Vercel Cron) are accepted.

## The 13 pg-boss handlers in `worker.js`

Startup validates `JOB_SECRET`, `TOTP_ENC_KEY` and storage credentials, calls `boss.start()`, creates queues, ensures the S3 bucket and CORS, registers workers, installs UTC cron schedules and writes a heartbeat file every 30 s. `traced()` logs a failed job with its job id and rethrows so pg-boss retries.

| Queue | Schedule (UTC) | What it does |
| --- | --- | --- |
| `email.send` | on demand | Sends one email (`transport.sendMail`), marks `emailed_at` / `email_pending = false` when `notificationId` is a UUID; `retryLimit: 5`, exponential backoff |
| `email.catchup` | `0 * * * *` | POSTs `/api/jobs/email-catchup` → `queueNotificationEmails()` (≤ 100 pending rows, claim-before-send) |
| `notification.digest` | `0 * * * *` | POSTs `/api/jobs/digest` → `sendDailyDigests()`, grouping unread rows by workspace at each user's local 08:00 |
| `cleanup.expired` | `17 3 * * *` | Transaction running `cleanupStatements()` (`lib/jobs/cleanup-sql.mjs`): `ai_chats` (> 90 d, unpinned), notifications (90 d), deliveries (30 d), automation runs (180 d), page views (400 d), login codes / sessions (7 d), rate limits (2 h) |
| `cleanup.attachments` | `7 * * * *` | Fails stuck videos, deletes stale `pending` / soft-deleted attachment objects, feedback photos and chat files (≤ 500 per run) |
| `video.process` | on demand | `video-job.js`: `lib/videos/job.ts` `processVideoJob` (ffmpeg-static H.264/AAC, concurrency ≤ 4) |
| `webhook.deliver` | on demand | `handleWebhookDeliver`: signed outbound delivery with advisory lock and retries |
| `meeting.reminders` | `37 * * * *` | POSTs `/api/jobs/meeting-reminders` → `scanMeetingReminders()` |
| `sprint.cycles` | `15 5 * * *` | POSTs `/api/jobs/sprint-cycles` → `runCycleAutomation()` |
| `automation.due_scan` | `30 7 * * *` | POSTs `/api/jobs/automation-due` → `scanDueDateRules()`, `scanDueAlerts()`, `scanStalePageAlerts()` (7-day dedupe) |
| `automation.schedule` | `5 * * * *` | POSTs `/api/jobs/automation-schedule` → `scanScheduledRules()` |
| `git.backfill` | on demand | POSTs `/api/jobs/git-backfill` → `backfillConnection()` |
| `git.comment` | on demand | POSTs `/api/jobs/git-comment` → `commentOnLinkedPullRequests()`; in `sweep` mode it runs after the webhook response |

Serverless sweep endpoints (`vercel.json`) cover `sprint-cycles`, `digest` (`force=true` on GET), `email-catchup`, `webhook-deliveries`, `automation-due`, `automation-schedule` and `cleanup`.

## Next

[11 — AI and workspace chat](11-ai-and-chat.md) shows how AI drafts and context-aware chat are assembled safely.
