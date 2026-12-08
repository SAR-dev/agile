# Current phase

**Phase 10 — Hardening, Deployment and Launch — in progress** (see `docs/project-plan.md`, section 6). Phase 9 is signed off; Phases 8 and 9b are implemented and still awaiting your sign-off.

Branch: `phase-10-hardening`
Skills used: `deploy-selfhost`, `auth-and-sessions`, `permissions`, `testing`

## Goal

Safe to run for real users.

## Tasks

- [ ] Security review: CSRF protection on mutations, security headers (CSP), cookie flags, upload validation, authorization tests for every route
- [ ] Rate limits on all sensitive endpoints
- [ ] Automated Postgres backups (`pg_dump` nightly + WAL optional) and RustFS bucket backup, **tested restore**
- [ ] Log rotation, health check endpoint, uptime monitoring, error tracking
- [ ] Production Compose file, zero-downtime-ish deploys (build, migrate, restart), documented runbook
- [ ] Email deliverability: SPF, DKIM, DMARC on the sending domain
- [ ] Performance pass: indexes, N+1 checks, pagination everywhere
- [ ] Empty states, error pages, loading skeletons, accessibility pass (focus rings, labels, contrast)
- [ ] E2E suite for critical flows: login + 2FA, create issue, comment with mention, sprint complete, wiki edit; run in CI
- [ ] Seed demo workspace and short user guide

## Done when

A restore from backup is proven, e2e passes in CI, and the app runs on your server with HTTPS, monitoring, and backups.

## Notes / decisions made during this phase

- `e2e/login.spec.ts` reads `MAILPIT_URL` and `e2e/helpers.ts` reads `DATABASE_URL`; set them when a local stack publishes Mailpit on a port other than `11125`. No code change is needed for the port.
- Implemented so far: the `caddy` service is back in Compose, Caddy sets framing/permissions/COOP headers, route handlers and invite resend use the Postgres rate limiter, Postgres and RustFS backup scripts exist, and `scripts/restore.sh` honours the configured Postgres user/database. Still open: the app-level nonce CSP, the full route authorization matrix, an installed nightly schedule plus proven restore, and e2e in CI.

---

**Phase 8 — Sprints and Backlog: implemented, awaiting your sign-off** (task boxes are left
unticked until you say so). Phase 9 is signed off (done); Phase 9b is finished and also
awaiting sign-off.

**Phase 9b: Issue create, view, edit and upload — in progress** (fix and improvement plan from the issue-UX audit)
Branch: `phase-9`
Skills used: `project-conventions`, `design-system`, `testing`, `permissions`

## Goal

Make the core loop work: create an issue, write a description, attach a file, edit a field —
without losing data, and with the side panel showing exactly what the full page shows.

## Tasks

- [ ] P0 fixes: server actions returning 500, description round-trip, comment attachments, due-date
      year, silently discarded edits, double paste upload, deployed-upload endpoint
- [ ] Create dialog: one set of options from every entry point, keyboard-first, rich text and
      attachments, per-project drafts, `defaultStatus` / `defaultSprintId` / `defaultType`
- [ ] One shared `IssueView` fed by `getIssueViewData` for both the full page and the side sheet
- [ ] Read/edit mode with local drafts, navigation warnings and an `expectedUpdatedAt` conflict check
- [ ] Upload queue with per-file progress, cancel and retry; client-side validation before any request
- [ ] Deployment proof for uploads on the `files.` subdomain (Phase 10, `deploy-selfhost`)

## Done when

Create, edit and reload keep everything; a failed upload can be retried; every control in the panel
works; the Playwright flow (create → format → save → reload → upload) passes.

## Notes / decisions made during this phase

- **Decisions taken:** explicit Save with local drafts (no autosave); uploads presign against
  `RUSTFS_PUBLIC_ENDPOINT` (the `files.` subdomain in production) and the live browser proof belongs
  to Phase 10; coverage is a Vitest integration suite plus `e2e/issue-flow.spec.ts`.
- **One loader, one view.** `lib/issues/view-data.ts` builds everything the issue screen needs;
  `app/w/[ws]/issues/[KEY-N]/page.tsx` calls it during render and `IssueSheet` (board, backlog,
  issues list) calls it through `getIssueViewAction`. Both render `components/issues/issue-view.tsx`,
  so the old, poorer `IssuePanel` became a showcase fixture (`app/showcase/issue-panel-demo.tsx`).
- **Rich text is stored as JSON and rendered as JSON.** `descriptionJson` is validated at the
  boundary (`lib/issues/description.ts`: allowed nodes/marks, depth, size, heading level, safe link
  protocols, attachment-only images), the editor is seeded with that JSON, and `jsonToHtml` is gone —
  the lossy HTML rendering was what overwrote good formatting on the next save.
- **Concurrency:** description saves send `expectedUpdatedAt`; the update matches it inside the SQL
  statement and raises a `conflict` error, so the writer's text stays on screen instead of silently
  losing the other person's change.
- **Comment files** are stored under `commentId`, so they are loaded by `listForComments` and rendered
  as chips under the comment; `linkToComment` now requires the caller to own the comment, own the
  files and have finished uploading them.
- **Still Phase 10:** proving one real upload and download behind Caddy, and CI e2e (this spec needs
  the dev stack; it signs in with a database-written login code so it does not need Mailpit).

---

**Phase 9: Board, List Views, Search and Command Palette — done** (see `docs/project-plan.md`, section 6)
Branch: `phase-9`
Skills used: `project-conventions`, `sprints-and-ranking`, `design-system`, `permissions`, `db-schema-drizzle`, `testing`

## Goal

The daily-driver views: working board, list, global search and shortcuts.

## Tasks

- [x] Kanban board for the active sprint (drag between columns updates status; optimistic updates)
- [x] Cards (about 64px): key, title, avatar, priority, points, blocked badge
- [x] Quick filters: assignee, label, type, epic, text
- [x] List view with sortable columns, saved filters, group by
- [x] Global search (Postgres FTS across issues and pages) with `⌘K` command palette: jump to issue, page, project, or action
- [x] Keyboard shortcuts: `C` create, `/` search, `G then B` go to board, `E` edit, `Esc` close
- [x] Starred projects and spaces

## Done when

Board and list handle a few thousand issues smoothly; search returns issues and pages in under 200 ms.

## Notes / decisions made during this phase

- **Scope note:** the board (DnD + optimistic updates), ~64px cards, quick filters and the list
  view (sort/group/columns, built-in saved filters) already shipped with the Phase 8 work, so this
  phase concentrates on the genuine gaps: FTS search, the ⌘K palette, global shortcuts, the real
  active-sprint board header, sidebar STARRED wiring and a working "Save current filter…".
- Search uses the generated `search_vector` columns from migration 0002 (`simple` config, GIN
  indexed) via raw SQL fragments — they are not in the Drizzle schema because the snapshots predate
  the migration. A title/key ILIKE fallback keeps partial words matching; ranking is
  key > title > body.
- Wiki page hits are scoped by space access: workspace owners see every space, everyone else only
  where `coalesce(space_members.access, spaces.default_access) <> 'none'`.
- Saved filters persist per project in `localStorage` (`agile:saved-filters:<KEY>`) rather than a new
  table — the plan lists saved filters in its cut order and section 5 has no table for them.
- Phase 8 sprint CRUD is still missing (`lib/sprints/` only gained read-only `getActiveSprint`,
  `listActiveForWorkspace`, `listForProject` and `getSprintScoped` for the board, home and sprint
  screens); start/complete/rollover remain toast-only until Phase 8 finishes.

### UI consistency pass (audit fixes, same phase)

- **One shell.** `app/w/[ws]/layout.tsx` and `app/account/layout.tsx` render `WorkspaceShell`
  (rail, sidebar, top bar, bell, command palette); the 27 pages lost their `AppFrame` wrapper and
  now start with `<ShellBreadcrumb items={…} />`. Section, project key, space key and settings item
  come from the URL (`components/shell/shell-nav.ts`), so active states follow the route while
  page/sprint/space titles still reach the top bar. The shell's anchors became `next/link` — raw
  `<a>` was forcing a full document load on every nav click.
- **Loading and motion.** `loading.tsx` at `/w/[ws]` and `/account` (skeletons from
  `components/system/skeleton-variants.tsx`) sit inside the shell; nav links show `NavProgress`
  while a route is pending; dialogs/sheets/popovers/menus get 120ms CSS fades (`overlay-in/out`,
  `sheet-in/out` in `globals.css`); a `prefers-reduced-motion` block turns all of it off.
- **Density.** Page wrappers standardised on `gap-5 p-5` (+ `max-w-[1200px]` for list/form pages,
  `max-w-4xl` for settings forms); control heights are `h-8`/`h-7` only (tabs, inline title, link
  dialog, chips; the unused `Button size="lg"` went); `text-[10px]` → the documented `text-[11px]`.
- **Shared pieces.** The copy-pasted muted notice became `components/system/info-box.tsx`
  (`InfoBox`, `ReadOnlyNotice`, on `/showcase`); empty lists use `EmptyState`; inline waits use
  `Spinner` + text.
- **Data, not fixtures.** `formatDate`/`formatDateTime` moved to `lib/format/date.ts` and
  `parseIssueKey` to `lib/utils.ts`; the shell loads the real signed-in user; home, storage,
  profile, 2FA, project settings, pickers and both sprint screens now read Postgres instead of
  `lib/mock`. The `DEMO`/`ENG` alias flip is gone.

---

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

- **Implemented (2026-12-08), pending sign-off:** every task above is built and covered by
  `tests/sprints/lifecycle.test.ts` (15 cases) plus `e2e/sprint-cycle.spec.ts`, which drives
  plan → start → assign an issue → complete → rollback in a real browser.
  - `lib/sprints/service.ts` gained `createSprint`, `updateSprint`, `deleteSprint`,
    `startSprint`, `completeSprint`, `sprintBurndown` and the `recordSprintJoin` /
    `recordSprintLeave` helpers; `app/actions/sprints.ts` exposes them behind the existing
    `sprint:create / manage / start / complete` permissions.
  - **State machine:** `planned → active → completed`. Only one active sprint per project —
    starting a second one fails with _"… is already active. Complete it first."_ Only a
    `planned` sprint with no issues can be deleted.
  - **Complete** moves unfinished issues to the backlog, an existing sprint or a sprint
    created on the spot, and closes a `sprint_issue_history` row per issue with
    `completed` / `incomplete_to_backlog` / `incomplete_to_sprint`. Issues that joined a
    sprint before history existed get a backfilled row.
  - **History is written on every move**: an issue joining a sprint opens a row, leaving
    closes it, so the table always says which issues belonged to a sprint and when.
  - **Burndown** reads that history plus `issue_events` (`status_changed → done`, falling
    back to `updatedAt`), instead of the old linear approximation. Days after today carry
    no actual value while the sprint runs.
  - **Backlog ordering:** dragging now sends a `rank` computed with `rankBetween` (the list
    renders largest first), and `updateIssueAction` persists it; the multi-select move
    parks its batch at the top of the target section in order.
  - **Subtasks inherit the parent's sprint** at creation unless the caller sets one.
  - UI: `SprintActions` (create / start / complete, with the destination picker for
    next-sprint and new-sprint) is shared by the board and backlog headers; the Sprints
    table has per-row Start, Edit and Delete.
- Playwright e2e runs against the local dev stack via `pnpm e2e` (login spec: full sign-in
  through the real code email via Mailpit, plus an unknown-email negative). CI e2e stays in
  Phase 10 (needs Mailpit and a seeded database). `e2e/global-setup.ts` clears dev rate-limit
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
