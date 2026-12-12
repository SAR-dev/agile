# Notifications: how they reach you

Notifications tell you that something happened that involves you: you were
assigned an issue, someone mentioned you, a page you watch changed. They can
arrive in the app (the bell and the inbox) and by email. This page explains
where each kind comes from, how quickly it arrives, and how to turn it off.

## In short

- **The in-app bell is live.** Each signed-in browser keeps a Server-Sent
  Events (SSE) connection open at `/api/notifications/stream`. When a
  notification is created, Postgres `LISTEN/NOTIFY` wakes every app process,
  which forwards a small ping to that user's open streams. The bell refetches
  through an authorized action, so the stream itself never carries the
  notification's content.
- **There is a safety net.** The bell also refetches every 60 seconds, so a
  dropped connection or a missed ping only delays an update, never loses it.
- **Email depends on your setup.** With SMTP and a worker (Docker), email
  goes out almost immediately. With the serverless deployment there is no
  worker: emails wait for the daily cron sweeps instead (see
  [`vercel.md`](vercel.md)). Digest recipients get one batched email: at
  08:00 in their own timezone on Docker, or in one forced 07:00 UTC run on
  Vercel.

## The live bell

The top-bar bell is loaded once by `WorkspaceShell`
(`components/shell/workspace-shell.tsx`) after the shell paints, through
`notificationBellAction`. The shell keeps the result in client state and
updates it in two ways:

- **Push:** `useNotificationStream` opens an `EventSource` to
  `/api/notifications/stream`. On a `notification` event, the shell calls
  `loadBell` again. The stream sends only ids and a type
  (`lib/notifications/realtime.ts`); the bell then asks the server for the
  current data, so nothing is exposed that you are not allowed to see.
- **Poll:** a 60-second interval calls `loadBell` as a fallback.

On the server, `notifyUser` (`lib/notifications/bus.ts`) inserts the
notification row and publishes an event with `pg_notify` on the
`agile_notifications` channel. Every app process holds one `LISTEN`
connection and dispatches to the subscribers for that user. The stream route
(`app/api/notifications/stream/route.ts`) sends a heartbeat comment every 25
seconds so proxies keep the connection open.

The full inbox at `/w/<ws>/notifications` is server-rendered on each visit,
so it is always current. Its client component also subscribes to the same
stream and refreshes when an event arrives.

## Email and digests

`notifyUser` writes the notification row and decides whether to email it:

- **Immediate email.** In the Docker deployment, unless you are on the daily
  digest, the app enqueues an `email.send` job (pg-boss). The worker process
  (`worker.js`) delivers it over SMTP and stamps `emailedAt`.
  `queueNotificationEmails()` is a catch-up pass that replays still-pending
  emails, for example after worker downtime.
- **Daily digest.** If your setting is `daily`, you instead get one batched
  email per user and workspace at 08:00 in your own timezone. The worker's
  hourly `notification.digest` job calls `POST /api/jobs/digest`
  (`lib/notifications/digest.ts`), which claims unread, email-enabled rows
  atomically before sending so two runs cannot double-send. Heavy watchers
  (people watching 10 or more issues) also have watched-issue comment activity
  grouped into the digest instead of one email per comment.

Both paths need a configured SMTP transport. Email is best-effort:
`lib/email.ts` logs failures without failing the request that caused the
notification.

On the serverless (Vercel) deployment, `JOB_DISPATCH=sweep` replaces the
worker with cron endpoints. Pending notification emails go out in the daily
`/api/jobs/email-catchup` sweep, and the digest runs once, forced, at 07:00
UTC. See [`vercel.md`](vercel.md) for the exact schedules and limits.

## What triggers a notification

Every notification is created through `notifyUser`. The actor is never
notified about their own action, and recipients are filtered by access at
the call site (the bus itself trusts the caller).

### 1. Issue updates — `lib/issues/update.ts` (`update`, also behind `setStatus`)

| Change                             | Recipients                           | Type             |
| ---------------------------------- | ------------------------------------ | ---------------- |
| Assignee changed to another person | the new assignee                     | `assigned`       |
| Status changed                     | every issue watcher except the actor | `status_changed` |

Notes: assigning someone at issue _creation_ does not notify (the create
path never calls `notifyUser`). Automation rules run through the same update
path, so a rule that reassigns or changes status produces the same
notifications as a manual edit.

### 2. Issue comments — `lib/comments/mutations.ts` via `notifyAll` in `lib/comments/shared.ts`

| Event                            | Recipients                                        | Type        |
| -------------------------------- | ------------------------------------------------- | ----------- |
| Comment created with `@mentions` | each mentioned workspace member except the author | `mentioned` |
| Reply to a comment               | the parent comment's author                       | `replied`   |
| Comment created (fallback)       | issue watchers not already covered above          | `commented` |
| Comment edited                   | only _newly added_ mentions                       | `mentioned` |

Mentions are parsed from the body (`lib/comments/mentions.ts`) and resolved
against workspace membership. Watchers are de-duplicated against
mentioned/replied recipients; a parent author who is also mentioned can
receive both a `mentioned` and a `replied` row.

### 3. Wiki page comments — `lib/wiki/page-comments.ts`

| Event                            | Recipients                                                  | Type             |
| -------------------------------- | ----------------------------------------------------------- | ---------------- |
| Comment created with `@mentions` | each mentioned member except the author                     | `mentioned`      |
| Reply to a comment               | the parent comment's author (unless already mentioned)      | `replied`        |
| Comment created (fallback)       | the page creator, if not the actor and not already notified | `page_commented` |
| Comment edited                   | only _newly added_ mentions                                 | `mentioned`      |

Page and space watchers also receive `page_commented` for new page comments,
deduplicated against the recipients above.

### 4. Wiki page watches — `lib/wiki/watch.ts` (from `lib/wiki/drafts.ts` and `lib/wiki/versions.ts`)

When a page is published or edited, its watchers and the space's watchers
get `page_published` (first version) or `page_updated`, except the person who
made the change.

### 5. Stale page reviews — `lib/wiki/stale.ts`

The daily stale-page scan, and a space admin's manual nudge, send
`page_review_due` to the page owner. The same page is not nudged again for
seven days.

### 6. Project access and roles

- `access_requested` goes to a restricted project's leads when someone asks
  for access (`lib/projects/access-requests.ts`).
- `access_decided` tells the requester when a request was declined.
- `role_changed` tells a person when their project role changes
  (`lib/projects/service.ts`, `lib/projects/presets.ts`). Approving a request
  that grants a role uses this type too.

### 7. Due-date alerts — `lib/feeds/due-alerts.ts`

The daily scan sends `due_soon` to the assignee of an issue whose due date is
approaching. Each user, issue and due date is alerted once.

## Your preferences

Under **Account → Notifications** you can switch **in-app** and **email**
independently for eight types: `assigned`, `mentioned`, `replied`,
`commented`, `status_changed`, `page_commented`, `due_soon` and
`role_changed`. With no stored preference, both channels are on. If both
channels are off for a type, no row is created at all.

The separate digest setting (`off` or `daily`) batches the email channel
only. In-app rows are still written immediately unless in-app is off.

## What does not notify you

These actions do not create notification rows:

- issue creation,
- toggling a watcher,
- reactions,
- sprint create, start or complete,
- workspace invites and workspace membership changes,
- workspace administration such as renaming or storage settings.

Some of them still emit webhooks or automation events; that is a separate
bus. See `lib/webhooks` and `lib/automations`.

## Platform notes

| Behaviour          | Docker (worker)                | Vercel (Hobby + cron sweeps)                                                                                             |
| ------------------ | ------------------------------ | ------------------------------------------------------------------------------------------------------------------------ |
| Bell updates       | Live via LISTEN/NOTIFY and SSE | Same mechanism; LISTEN is best-effort, each SSE connection is capped at 60s and reconnects, and the 60s poll covers gaps |
| Notification email | Immediate, sent by the worker  | Next daily `/api/jobs/email-catchup` sweep                                                                               |
| Digest             | 08:00 in each user's timezone  | One forced run at 07:00 UTC for everyone                                                                                 |

On the serverless plan, a long-lived stream also costs function time; the
connection is deliberately capped at 60 seconds (`maxDuration = 60` in the
stream route) and `EventSource` reconnects automatically. The full list of
Vercel limits is in [`vercel.md`](vercel.md).
