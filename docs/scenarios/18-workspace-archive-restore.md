# 18 — Workspace archive, API gating and restore

**Duration:** ~5 minutes · **Type:** Tenant lifecycle & security · **Roles:** system admin, workspace owner

## The story

An operator archives an entire workspace, verifies that sessions, REST tokens, feeds and notifications all stop seeing its data immediately, and then restores it without losing content or membership.

## Before you record

1. Start from the base seed (`pnpm seed`); workspace `demo`.
2. Have `owner@example.test` signed in (owner session), a read API token minted, and an active `.ics` calendar feed link.
3. Have `admin@example.test` signed in as system admin in a second context.

## Scene 1: Prepare credentials (0:00–1:00)

**Screen:** Workspace settings → API tokens; Account → Notifications → Calendar feed.

**Do**
1. Mint a read-only API token in `demo` and record the secret once.
2. Create the personal calendar feed link and confirm `GET /api/feed/<token>.ics` returns 200.
3. Confirm `GET /api/v1/workspaces/demo/tickets` with the token returns 200.

**Say:** "Before archiving, an owner has live API and calendar-feed credentials — the real test is whether archiving cuts them off too."

## Scene 2: Archive the workspace (1:00–2:30)

**Screen:** `/admin/workspaces` as system admin.

**Do**
1. Click **Archive** on `Demo Engineering`, read the confirmation ("Its N members lose access right away. Nothing is deleted, and you can restore it from this page."), and confirm.
2. As `owner@example.test`, reload `/w/demo`: show the workspace is gone from the rail and direct URLs return "Page not found".
3. Call the API with the token (401) and fetch the `.ics` feed: show the API is denied and the feed renders an empty calendar (no events leak).
4. On `/admin/workspaces`, show the workspace listed under **Archived** with a **Restore** button.

**Say:** "Workspace archive is enforced in the request context, not just the navigation — sessions, API tokens and personal feeds all lose access at once, while every row stays in the database."

## Scene 3: Restore and verify (2:30–4:00)

**Screen:** `/admin/workspaces` → **Restore**; owner session.

**Do**
1. As system admin, click **Restore** on `Demo Engineering` and confirm.
2. As owner, reload `/w/demo`: show the workspace, projects, tickets and wiki return intact.
3. Call the API with the same token and fetch the same `.ics` feed: show both work again (the token was never revoked).
4. Show `/admin/audit` records both `Archived a workspace` and `Restored a workspace` with actor and timestamp.

**Say:** "Restoration brings the tenant back exactly as it was — memberships, tokens, feeds and content all resume from the stored data, with both transitions audited."

## Scene 4: Health check (4:00–5:00)

**Screen:** `/admin/health` and `/api/health`.

**Do**
1. Show DB latency, storage reachability, jobs and record counts on `/admin/health`.
2. Show `/api/health` returns `{"status":"ok",...}` while the workspace is restored.

**Say:** "Health endpoints verify the underlying services so an operator can tell an archived tenant from a broken installation."

## Expected results

- Archiving removes workspace access through pages, sessions and REST API immediately, and the personal `.ics` feed renders no events.
- No rows or memberships are deleted; restore brings all of them back, including still-valid tokens and feed links.
- Both archive and restore appear in `/admin/audit` with readable labels; `/api/health` stays healthy throughout.

## Feature combinations exercised

Workspace archive/restore · request-context gating · session & API token scope · personal iCalendar feed · system admin plane · audit log · health checks.

## Known errors / corrections (QA 2026-12-28)

None found on the first execution; see [14](14-full-scenario-qa-run.md) for the execution log.
