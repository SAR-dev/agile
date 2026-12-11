# Notifications: delivery model and triggers

## TL;DR

- **In-app notifications are not realtime.** There is no WebSocket, SSE, or
  polling anywhere in the app. A notification row is created synchronously
  during the action that caused it, but an already-open browser only learns
  about it on the next full page load, workspace switch, or its own
  mark-read action.
- **Email is near-immediate** (when SMTP and the worker are configured): the
  action enqueues an `email.send` job on pg-boss and the worker delivers it,
  unless the recipient opted into the daily digest.

## How the in-app bell updates

`WorkspaceShell` (`components/shell/workspace-shell.tsx`) loads the bell once
per mount/workspace via `notificationBellAction` and keeps it in client
state. The shell layout persists across soft navigation inside a workspace,
so moving between pages does not refetch it. The count/items refresh when:

- the page is fully reloaded,
- the user switches workspace (shell remounts with a new slug), or
- the user marks notifications read (the bell calls `router.refresh()`).

The full inbox at `/w/<ws>/notifications` is server-rendered per visit, so it
is always current. There is deliberately no interval polling in the
shell or the bell.

## Email delivery

`notifyUser` (`lib/notifications/bus.ts`) writes the notification row and,
unless the recipient is on the daily digest, enqueues a ready-to-send
`email.send` job (pg-boss). The worker process (`worker.js`) delivers it over
SMTP and stamps `emailedAt`; `queueNotificationEmails()` is a catch-up pass
that replays still-pending individual emails (e.g. after worker downtime).

Recipients with `emailDigest = daily` instead get one batched email per
user/workspace at 08:00 in their own timezone: the worker's hourly
`notification.digest` cron calls `POST /api/jobs/digest`
(`lib/notifications/digest.ts`), which atomically claims unread,
email-enabled rows before enqueueing so two runs cannot double-send.

Both paths need a running worker and a configured SMTP transport. Email
sending is best-effort (`lib/email.ts` logs failures without failing the
request), and on the Vercel deployment no SMTP provider is configured, so
in practice only the in-app rows are created there (see `docs/env.md`).

## Which actions create notifications

All creation goes through `notifyUser` — there are exactly three call sites.
The actor is never notified about their own action, and recipients are
filtered by access at the call site (the bus itself trusts the caller).

### 1. Issue updates — `lib/issues/update.ts` (`update`, also behind `setStatus`)

| Change                             | Recipients                           | Type             |
| ---------------------------------- | ------------------------------------ | ---------------- |
| Assignee changed to another person | the new assignee                     | `assigned`       |
| Status changed                     | every issue watcher except the actor | `status_changed` |

Notes: assigning someone at issue _creation_ does not notify (the create
path never calls `notifyUser`). Automation rules run through the same update
path, so a rule that reassigns or changes status produces the same
notifications as a manual edit.

### 2. Issue comments — `lib/comments/mutations.ts`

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

## Preferences

Per type (`assigned`, `mentioned`, `replied`, `commented`, `status_changed`,
`page_commented`) each user has independent **in-app** and **email** toggles
(Account → Notifications); with no stored preference both default to on. If
both channels are off for a type, no row is created at all. The separate
digest setting (`off` | `daily`) controls batching of the email channel
only — in-app rows are always written immediately unless in-app is off.

## Explicitly not notified

Issue creation, watcher toggles, reactions, page publish/edit, sprint
create/start/complete, invites and membership changes, and workspace/project
administration produce no in-app notification rows. (Some of these still emit
webhooks/automation events — that is a separate bus, see `lib/webhooks` and
`lib/automations`.)

## What realtime would require

A push transport (SSE is sufficient for one-way bell updates), a per-user
channel keyed by the existing notification rows, and a bell that subscribes
instead of loading once. The write side would not change — `notifyUser`
already creates the row synchronously in the request.
