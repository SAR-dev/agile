# Current phase

**Phase 8: Sprints and Backlog — in progress** (see `docs/project-plan.md`, section 6)
Branch: `project-plan`
Skills used: `sprints-and-ranking` (write first), `db-schema-drizzle`

## Goal

Full sprint management.

## Tasks

- [ ] Sprint CRUD (name, goal, dates); states `planned → active → completed`; enforce one active sprint per project
- [ ] Backlog page: collapsible sprint sections plus backlog, 32px rows, drag issues between sections (fractional ranking via `rank`)
- [ ] Start sprint dialog (dates, goal)
- [ ] Complete sprint flow: list unfinished issues, move to backlog or next sprint, record `sprint_issue_history`
- [ ] Subtasks follow the parent's sprint by default
- [ ] Story point totals per sprint
- [ ] Sprint summary: completed vs incomplete issues and points
- [ ] Burndown chart (simple, computed from history); can slip to post-MVP if time is tight

## Done when

A full cycle works: plan, start, work, complete, with correct rollover and a summary.

## Notes / decisions made during this phase

- Playwright e2e runs against the local dev stack via `pnpm e2e` (login spec: full sign-in
  through the real code email via Mailpit, plus an unknown-email negative). CI e2e stays in
  Phase 11 (needs Mailpit and a seeded database). `e2e/global-setup.ts` clears dev rate-limit
  counters before each run so repeated runs never exhaust the 5/hour code budget.
- `POST /api/auth/login-code` returns 429 `rate_limited` when the rate limit trips (checked
  before the user lookup, so surfacing it is safe); the login form shows a specific
  "too many codes" message for it instead of the generic send failure.
- `graphify-out/` (code knowledge graph) is a local, gitignored and biome-ignored artifact.
  Query it for structural questions (`graphify query` / `path` / `explain` / `affected`) and
  re-extract with `graphify update .` after structural changes; build with `graphify . --code-only`.

---

Previous: **Phase 7 — Wiki — complete.**
Wiki spaces (create, key, settings; view/edit/admin permissions), page tree with drag-to-reorder
and nesting (same-space moves), TipTap editor (headings, tables, code, callouts, task lists, images,
760px column, outline), autosave drafts + explicit publish, version history with diff and restore,
edit-conflict warning on stale base version, page comments with anchored inline comments
(`{from, to, quote}`), replies and resolve, issue chips with live status on pages, `page_issue_refs`
backlinks shown as "Mentioned in" on the issue (hidden when empty), page templates, attachments
reusing Phase 5, and archive/restore. 177 tests pass in total; screenshot run 38/38 routes with 0
failures.

Decisions and fixes made during this phase:

- Plain-text `KEY-N` references in page content are extracted server-side into `page_issue_refs`;
  the wiki page renders them as live-status chips and the issue page renders the backlink.
- TipTap HTML is generated client-side only: `generateHTML` (ProseMirror `DOMSerializer`) and
  `sanitizeHtml` (`DOMParser`) need the browser DOM, so SSR crashed with `window is not defined`.
  The page view fills its content in a post-hydration effect; the editor window-guards its HTML
  conversion.
- The `__Host-session` cookie is always `Secure`: the `__Host-` prefix requires it unconditionally
  or browsers drop the cookie entirely. The old dev-only `Secure` broke every browser-based login
  (dev and CI screenshot runs) while integration tests stayed green because they set the cookie
  directly.
- Screenshot script: spawn the Next CLI via node directly (pnpm/next `.cmd` shims are not
  spawnable on Windows), no `detached` on Windows (pops a console window) with `taskkill /T`
  cleanup, load `.env` via `tsx --env-file-if-exists=.env` so script and server share `AUTH_SECRET`,
  and wiki routes point at the seeded `DOCS` space.
- Caveats (follow-ups): "Create issue from selection" is not wired; @mentions in wiki comments
  render as plain text (no notification fan-out yet); page-level stars need a schema change and
  were deferred; space default access "Can edit" means all members can edit by default.

---

Previous: **Phase 6 — Linked Issues — complete.**
Canonical link storage in `issue_links` (`blocks` blocker → blocked, `duplicates` dup → original,
symmetric `relates` with the lower UUID as source — enforced by the `issue_links_relates_canonical_check`
constraint in migration 0003); self-links, duplicates and inverse pairs rejected; cross-project links
within a workspace allowed, cross-workspace hidden as not found; live-search "Link issue" dialog
(`searchLinkableIssuesAction`); per-chip remove; blocked badge on list rows (cards and issue header
already had it); `link_added` / `link_removed` events on both issues; done blockers clear the badge.
Relation labels are the full set: `blocks`, `is blocked by`, `relates to`, `duplicates`, `is duplicated by`
(service, types, UI and plan agree). 6 new link tests; 145 tests pass in total.

## Completed phases

- [x] Phase 0 — Foundation and Infrastructure
- [x] Phase 1 — Authentication
- [x] Phase 2 — Design System, Workspaces and Projects
- [x] Phase 3 — Issues Core
- [x] Phase 4 — Comments, Replies, Mentions, Notifications
- [x] Phase 5 — Attachments
- [x] Phase 6 — Linked Issues
- [x] Phase 7 — Wiki

Caveats: deployment of the empty app to the server over HTTPS, Vercel email delivery, and Playwright end-to-end coverage are still follow-ups. The auth code still needs the manual security review noted above.

---

Previous: **Phase 5 — Attachments — complete.**
RustFS private bucket, two-phase presigned uploads (25 MB, blocked extensions, MIME sniffing),
issue page upload/list/preview/delete, comment composer attachments, inline paste/drop images
in the description editor (stored as issue-scoped attachments, validated on render),
download through permission check + short-lived signed URL, orphan cleanup job, per-workspace
quota. 20 attachment tests + 12 comment tests pass.

---

Previous: **Phase 4 — Comments, Replies, Mentions, Notifications — complete.**
24 new integration tests (12 comments, 12 notifications); 119 tests pass in total.
`UI_CHECKLIST.md` was reset to the Phase 4 confirmation list and has been reviewed; the supplied UI fixes patch has been applied.
