# 13 — Personal, feedback and system admin

Some features belong to **one person** (to-dos, day plan, private notes, personal calendar feed), one belongs to **the whole installation** (the feedback board), and one belongs to **the operator** (`/admin`). Each has its own access boundary and deliberately stays out of the tenant permission tree.

## Privacy boundaries

```mermaid
flowchart TB
    subgraph Private["Per-user (never shared)"]
        Todo["todos<br/>workspace-scoped, links to source items"]
        Plan["work_plan_items + work_sessions<br/>workspace-scoped, day + timezone"]
        Notes["notes<br/>one global notebook outside workspaces"]
        Feed["personal .ics feed<br/>SHA-256 hashed token in user_settings"]
        Chat["AI chats (see 11)"]
    end
    subgraph Shared["Workspace"]
        WS["tickets · comments · wiki · meetings"]
    end
    subgraph Instance["Instance-wide"]
        FB["/feedback<br/>posts · replies · votes · photos<br/>no workspace_id"]
        Admin["/admin<br/>system plane only"]
    end
    Private -- "source titles & links filtered<br/>by the owner's can() access" --> WS
    Plan -. "team-now: only non-hidden<br/>busy blocks, never titles" .-> Team["/w/[ws]/day-plan?view=team"]
    Admin -. "no workspace memberships" .-> Shared
```

## To-dos

`lib/todos/service.ts` + `lib/todos/sources.ts` + `lib/todos/visibility.ts`:

- Every query filters `user_id = ctx.userId` **and** requires `workspace:view`.
- `sourceType` / `sourceId` link a to-do back to a ticket, page, comment or page comment; `loadSources()` loads source data with the **owner's** access, and `filterVisibleTodos()` drops items whose source became inaccessible.
- A partial unique index `(user_id, source_type, source_id) WHERE done_at IS NULL` means "Add to to-do" reuses the existing open item rather than duplicating it; races are handled on the unique index.
- Open and done lists use `(created_at, id)` cursor pages of 50.

## Day plan, timers and team view

`work_plan_items` carry `day`, `sourceType`/`sourceId` (`text` for plain-text items with `plain_text`), `status`, fractional `rank`, a personal `note`, `hidden_from_others`, optional `planned_start_at` / `planned_end_at` (half-hour instants), and a team-visible `blocked` / `blocked_reason` pair; `work_sessions` carry exact `started_at` / `ended_at` with a unique running session per item (12-hour cap). Display rounds session and meeting times outward to half hours on the viewer's clock (`lib/day-plan/time.ts`); stored times stay exact. No hour totals, durations or CSV exports exist.

```mermaid
flowchart LR
    Sources["Assigned/reported tickets,<br/>planned items, meetings,<br/>wiki pages & comments"] --> Owner["loadDays(): owner's can() access<br/>resolves sources; viewer's access<br/>filters titles & links"]
    Owner --> Plan["/w/[ws]/day-plan<br/>ranked items · notes · timers · planned times<br/>suggestions · blockers<br/>carryover from last planned day"]
    Owner --> Team["/w/[ws]/day-plan?view=team<br/>list (now/next/done, viewer first)<br/>+ 24-hour half-hour blocks<br/>sessions · meetings · planned times;<br/>hidden items excluded for everyone"]
    Plan --> Reports["dailyReport / own rangeReport<br/>(items grouped by day, no durations)"]
    Note["user_settings.dayPlanNoticeSeen"] -. "gates add/start until acknowledged" .-> Plan
```

Team view shows **what teammates coordinate on** (their visible labels, planned times and blocker reasons), never their private notes, hidden items or exact session times (`TeamDay` has its own note-free response type). Session instants and planned times are shown in the viewer's timezone; untimed items stay on the date their owner picked. Titles the viewer cannot access are masked to "Unavailable".

![Personal day plan with planned items, timers and notes](../screenshots/08-day-plan.png)
![Team view now/next/done list](../screenshots/21-team-view.png)

## Private notes

`/notes` is **one global notebook per user**, outside every workspace (`signedInOnly`). `notes` rows hold `title`, `bodyJson`, `bodyText` and fractional `rank`. `lib/notes/service.ts` uses cursor `(rank, id)` with `ILIKE` search, `expectedUpdatedAt` optimistic locking on edit, and `pg_advisory_xact_lock(hashtext('notes:' || userId))` for drag-reorder (with a full renumber fallback). `notes_set_updated_at` fires only on title/content changes, so reordering never changes the displayed date or breaks a pending save. The editor uses the `notes` capability preset — formatting only, no uploads or embeds.

![Private notes notebook](../screenshots/20-notes.png)

## Feedback board

`/feedback` is instance-wide and belongs to **no workspace**, so `can()` does not apply (`lib/feedback/access.ts`):

| Action | Signed-in user | Author | System admin |
| --- | --- | --- | --- |
| Read, post, reply, vote | yes | yes | yes |
| Delete post / reply | no | own | any (audit-logged) |
| Set post status | no | no | yes (audit-logged) |

Posts are plain text only (URLs become React link nodes at render time, no previews). `feedback_photos` is a separate table because `attachments` requires a workspace; it uses its own presigned two-phase upload, MIME sniff allowlist, ClamAV scan, metadata stripping, per-user 100 MB quota (`pg_advisory_xact_lock(hashtext('feedback:' || userId))`) and the `feedback` image policy (server-side WebP by default). Rate limits: posts 10/h, replies 30/10 min, votes 60/min, photos 40/10 min. The mock API intentionally has no feedback fixtures.

## Personal `.ics` calendar feed

`lib/feeds/service.ts` mints a random token, stores only `sha256Hex` plus a 90-day expiry in `user_settings.feed_token_hash` / `feed_token_expires_at`, and renders RFC 5545 with CRLF line endings and UTF-8-safe 75-octet folding (`renderICalendar`). `GET /api/feed/<token>` (or `.ics`) resolves the active user via hash lookup and calls `loadCtxForUser(userId)` so events are filtered through the token owner's `can()` — open assigned/reported due tickets (−7…+30 d), planned/active sprint start/end (−7…+60 d) and attended meetings. Unknown tokens return 404, and `Referrer-Policy: no-referrer` keeps feed URLs out of referrers. `scanDueAlerts()` creates deduped daily `due_soon` notifications via `ticket_due_alerts`.

## System admin plane (`/admin`)

`app/admin/_guard.ts` (`requireAdminPage()`) and `lib/admin/service.ts` (`requireAdmin()`) allow only `users.system_role = 'admin'`, which is CLI-granted and audit-logged in `admin_audit`.

![System admin overview](../screenshots/15-admin-home.png)
![System admin users](../screenshots/16-admin-users.png)
![System admin audit log](../screenshots/17-admin-audit.png)
![System admin settings](../screenshots/18-admin-settings.png)

| Area | Capabilities |
| --- | --- |
| Users | Deactivate/reactivate (last-admin and self-deactivation refused), revoke sessions, reset 2FA, set title — deactivation revokes all sessions and API tokens in one transaction |
| Workspaces | Create with owner setup invite emailed only, resend setup, set owner, quota, archive/restore |
| Settings | Per-context image policy, video policy, virus scanning (`enabled`, `failClosed`, `timeoutMs`), reaction emojis; writes upsert `instanceSettings`, invalidate caches, and log to `admin_audit` |
| Announcements | Up to 10 active announcements with start/end windows, fetched by `/api/announcements/active` for signed-in users |
| Health & activity | `lib/admin/health.ts`: DB latency, pg-boss job counts, RustFS health, object/row counts, last audit action |

Archived workspaces are hidden in the tenant plane for **everyone** including admins; restoration happens here. System admins receive no workspace content notifications.

## Next

[14 — Testing, mock API and operations](14-testing-operations.md) closes the guide with verification and operations.
