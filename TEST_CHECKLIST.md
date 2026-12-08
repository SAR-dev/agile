# Browser test checklist

Exploratory scenarios for the running dev stack (`http://localhost:4000`, seeded `demo` workspace, owner `owner@example.test`). Each scenario is driven in a real browser; console errors and failed requests are recorded, and any defect is fixed and re-checked before moving on.

Status: `[ ]` not run · `[x]` passed · `[!]` defect found (see findings).

## A. Access and authentication

- [ ] A1 Health endpoint and login page load; no console/page errors.
- [ ] A2 Login with a known email: code arrives, correct code lands on `/w`, badge/session established.
- [ ] A3 Unknown email gets the same generic response and sends no email; no account enumeration.
- [ ] A4 Wrong code shows a specific error and creates no session; resend cooldown is enforced.
- [ ] A5 Session list shows the current session; revoking another session works; own session stays valid.
- [ ] A6 2FA setup → confirm → recovery codes → disable requires a fresh code (if time permits).

## B. Shell, navigation and shortcuts

- [ ] B1 Rail and sidebar links navigate with client-side transitions; active item follows the URL.
- [ ] B2 Breadcrumbs show workspace/project/page/sprint/space context on representative pages.
- [ ] B3 `⌘K` palette opens, searches issues/pages, offers jump actions; `Esc` closes.
- [ ] B4 `C` opens create, `/` opens search, `G B`/`G I`/`G W` navigate, `?` shows shortcuts with no phantom keys.
- [ ] B5 Phone viewport (390px): sidebar collapses, board scrolls, controls remain usable.
- [ ] B6 System pages: `/no-access`, `/maintenance`, `/500`, unknown route give the intended states.

## C. Issues

- [ ] C1 Create via `C` and via top bar; toast shows the new key; issue opens with correct fields.
- [ ] C2 Create-dialog draft survives `Esc` and a browser reload; staged paste/drop files attach on create.
- [ ] C3 Description: type/format, paste an image, save, reload; image and text survive; no generic "Invalid input".
- [ ] C4 Stale-save conflict warning appears instead of silently overwriting a newer edit.
- [ ] C5 Inline field edits (status, assignee, priority, sprint, labels, estimate, due date) show toasts and survive reload.
- [ ] C6 Attachments: upload via picker, drop once on the box and once elsewhere, preview image, delete file.
- [ ] C7 Comments: post with `Ctrl+Enter`, one-level reply, `@mention`, reaction, file attachment; reload keeps them.
- [ ] C8 Link an issue (`relates`/`blocks`/`duplicates`), remove a link, watch/unwatch, activity log updates.

## D. Board, list, backlog and sprints

- [ ] D1 Board shows the active sprint header, three columns with counts; drag a card changes status.
- [ ] D2 Quick filters (assignee, label, type, epic, text) narrow the board; clear restores all cards.
- [ ] D3 Issue list sort, group by, column visibility, built-in saved filters, save current filter and restore after reload.
- [ ] D4 Backlog sections expand/collapse; drag reorders rows and moves an issue between sprint and backlog.
- [ ] D5 Sprint list: create, edit, delete (planned only), start; a second active sprint is refused with a clear message.
- [ ] D6 Complete sprint: unfinished issues are moved/handled, history recorded, report shows stats and burndown.

## E. Wiki

- [ ] E1 Wiki home and space overview render real spaces/pages; tree navigation works.
- [ ] E2 Page view → edit → autosave draft → publish → history → restore; no conflict on a clean save.
- [ ] E3 Inline comment on selected text, reply, resolve; issue chip `KEY-N` renders live status.
- [ ] E4 Issue page shows "Mentioned in" backlink for a referenced page; empty state hidden when none.
- [ ] E5 Space settings and page templates behave for an owner.

## F. Search, notifications and settings

- [ ] F1 Search returns issues and pages; exact key `DEMO-1` redirects to the issue; filters and tabs work; empty state reads well.
- [ ] F2 Command palette groups results and does not show content from spaces the user cannot access.
- [ ] F3 Notification bell shows unread count; inbox lists notifications; marking read updates the badge.
- [ ] F4 Profile updates name/avatar; security page shows 2FA state and sessions.
- [ ] F5 Settings: members roles, invite flow, storage list, workspace general settings (owner-only).

## G. Cross-cutting observability

- [ ] G1 Every visited route returns the expected status and throws no uncaught client error.
- [ ] G2 No failed API/server-action requests during the scenarios above (expected 404s noted).
- [ ] G3 Repeated actions do not create duplicate rows/uploads (double-submit and double-drop).

## Findings

| #   | Scenario | Symptom | Fix | Re-check |
| --- | -------- | ------- | --- | -------- |
