# Notifications

Notifications help people stay in the loop when something needs their attention — like mentions, assignments, replies, or page updates.

Agile can notify you in two places:

- **In the app** (bell + inbox)
- **By email** (immediate or daily digest, depending on settings and deployment)

## Quick summary

- **The bell updates live.** Agile uses a live connection (SSE) so new notifications show up quickly.
- **There's a safety net.** The bell also refreshes periodically, so a dropped connection doesn't lose updates.
- **Email delivery depends on your setup.**
  - Docker/worker setups can send email quickly.
  - Serverless (Vercel cron) setups deliver on scheduled sweeps (if you use Vercel, see the Vercel deployment guide in the repository: `docs/vercel.md`).

## In-app notifications (bell + inbox)

### How the bell stays up to date

The top-bar bell loads your notification summary and keeps it fresh in two ways:

1. **Live updates (SSE):** the browser listens for notification events.
2. **Polling fallback:** the app refreshes the bell every 60 seconds.

When a live event arrives, the app fetches the latest notification data through normal authenticated actions. The live event itself does **not** include sensitive notification content.

### Inbox page

The notifications page (`/w/<ws>/notifications`) is rendered from the server when opened, so it shows current data. It also refreshes when live notification events arrive.

## Email notifications and digests

Notification delivery is controlled by user preferences and by the deployment's email/job setup.

### Immediate emails

If you're not using a daily digest, Agile may queue an email for a notification (in worker-based deployments).

### Daily digest

If you choose **daily digest**, Agile groups unread notification emails into a digest.

- Docker/worker setup: sent around **08:00 in your local timezone** (from user settings).
- Vercel cron setup: sent on the scheduled digest run (UTC-based schedule; see Vercel docs).

### Important notes

- Email delivery requires SMTP to be configured.
- Email is best-effort: a mail failure should not break the original action that created the notification.

## What creates a notification?

Notifications are created by product events (and filtered so people don't get notified about their own actions). Access checks also apply.

### Issue updates

Examples:
- **Assignee changed** → new assignee gets notified
- **Status changed** → issue watchers get notified

Notes:
- Assigning someone during issue creation does not create the same "assigned" notification event.
- Automation-driven updates can trigger the same notifications as manual updates.

### Issue comments

Examples:
- **Mentions** in a comment notify mentioned users
- **Replies** notify the parent comment author
- **Other comments** can notify watchers (with deduping)

Editing a comment only notifies **newly added mentions**.

### Wiki page comments

Examples:
- Mentions notify mentioned users
- Replies notify the parent comment author
- Page comment notifications can also notify relevant watchers (depending on context)

### Wiki page watches

When a watched page is published/updated, watchers can receive page published/updated notifications (except the person who made the change).

### Stale page review reminders

Stale-page review flows can notify the page owner when a page needs review (with cooldown/deduping).

### Project access / role changes

Examples:
- Access requested (to project leads)
- Access request declined (to requester)
- Project role changed

### Due-date reminders

If a due date is approaching, the assignee may receive a due-soon reminder (deduped).

### Automation notifications

Automation rules can send in-app notifications as an action.

> **Note:** Automation notification actions are in-app only (not emailed/digested).

## Notification preferences

In **Account → Notifications**, you can control delivery by event type (in-app and/or email for supported types).

- If a preference is not set, the default is usually "on".
- If both channels are off for a type, that notification may not be created at all.
- Digest settings affect email batching, not the in-app inbox.

## What does *not* create a notification

Some actions do not create notification rows (even though they may appear in activity/history elsewhere), for example:

- Issue creation
- Toggling a watcher
- Reactions
- Sprint create/start/complete
- Workspace invites/membership changes
- Some workspace admin actions

(Other systems like webhooks or automations may still react to some events.)

## Deployment differences (Docker vs Vercel)

| Behavior | Docker (worker) | Vercel (cron sweeps) |
| --- | --- | --- |
| Bell updates | Live SSE + polling fallback | Live SSE (connection capped/reconnects) + polling fallback |
| Immediate email | Sent by worker | Sent on scheduled catch-up sweep |
| Digest | Around 08:00 in each user's timezone | Scheduled UTC digest run |

If you're running on Vercel, see the Vercel deployment guide in the repository (`docs/vercel.md`) for the exact schedules and limits.
