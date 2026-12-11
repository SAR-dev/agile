# Management & wiki feature research

Research notes for making day-to-day management easier in this app, combining:

- a codebase audit of `develop` (what exists, what's partial, what's fabricated),
- patterns from Linear (triage, cycles, inbox, insights, keyboard flows),
- Jira (automation template library, issue templates, dashboards),
- Plane (self-hosted peer: layouts, cycles, modules, triage),
- Outline/Confluence/Notion wiki practices (verified pages, page analytics, TOC).

Nothing here is committed scope. `docs/roadmap.md` still owns Bulk A
(real-time co-editing, spike-gated) and its explicit non-goals (public signup,
dark mode, offline editing, AI chat assistant, native mobile apps, plugin
marketplace) — ideas below respect those unless marked otherwise.

Effort key: **S** days, **M** ~1 week, **L** multi-week. Priority: **P0**
correctness/trust, **P1** daily management friction, **P2** power features,
**P3** later/optional.

---

## Part A — Codebase audit findings (fix before adding features)

### A1. Fabricated surfaces — P0

Two pages present invented data as real:

- **Epics page** groups children by ancestor _title string_, invents issue
  numbers, counts completion by the hard-coded status key `"done"`, and
  passes child counts as points. Empty epics never appear. The roadmap
  page's epic progress (category-based, from history) is the honest version.
- **Sprint-report "Scope changes"** labels the first three issues as
  added/removed, while `sprint_issue_history` already stores true
  added/removed timestamps and outcomes.

Fix: rebuild both on `sprint_issue_history` + category-based completion.
Effort **S–M**. Also fix the completed-sprint report undercount (it re-queries
by current `sprintId`, losing rolled-over members) while there.

### A2. Silent 50-item windows — P0/P1

Board, backlog sections, issues list, epics, roadmap, reports and search all
truncate silently (default limit 50, cap 200; documented scale ceiling is
~500 active issues). Sorting/grouping/column hiding on the issues list are
client-side over that window, and the sort menu offers Updated/Created/Due
orderings the sorter doesn't implement (falls back to issue number).

Fix path: honest counts ("showing 50 of N") everywhere first (S), then
server-side sort + cursor pagination for issues list/search (M–L).

### A3. Webhook secrets are unrecoverable — P0 (arguably a bug)

Subscriptions are HMAC-signed (`X-Agile-Signature`), but the secret is
generated, encrypted, and never surfaced again — no reveal, rotate, or
test-ping. A receiver cannot verify signatures. Fix: show-once secret at
creation with copy button, rotate action, "send test ping", delivery
retry/replay. Effort **S–M**.

### A4. Create-vs-edit field asymmetry — P1

The create dialog exposes project/type/summary/description/assignee/
priority/sprint/estimate/labels/parent/custom fields, but **status, due
date, release, component and watchers** can only be set after creation —
the API/service already accept all of them. Parity is **S**.

### A5. Dead bulk buttons on the Issues page — P1

`BulkActionBar` renders Priority/Move/Delete even when no handler is passed
(clicking does nothing); status/assign bulk edit is a client loop of
single-issue actions. Fix: conditional rendering (as done for the backlog
toolbar) plus a server-side bulk endpoint for status/assignee/priority/
labels/sprint/release/due/custom, with per-item failure reporting. **M**

### A6. Mentions don't watch — P1

The user guide promises mentioned users become watchers; the code writes
`mentions` rows only. Commenting also doesn't auto-watch the author.
Watchers are self-service only (no add/remove others). Fix: add watcher on
mention and on comment; allow maintainers to add/remove watchers. **S**

### A7. Custom wiki templates are blank — P1

The settings UI creates templates with `contentJson: null`; there is no
authoring editor, edit, delete, or "save page as template", and templates
can only seed brand-new pages (no insert-into-existing). Fix: template
editor (reuse page editor), CRUD, save-as-template, insert-at-cursor. **M**

### A8. Sprint report/benchmark honesty bundle — P2

- Start-sprint dialog ships demo defaults (`Sprint 15`, fixed Dec 2026 dates)
  when callers pass none.
- Burndown uses _current_ estimates instead of `estimateAtAdd` snapshots,
  and renders nothing for points-less teams (issue-count fallback?).
- Completed-sprint "carried over" tile counts all unscheduled open issues,
  not this sprint's rollover.

Effort **S** each.

### A9. Board ignores the sprint; filters evaporate — P1

The board loads the project's top-50 by rank regardless of sprint (the
active sprint only drives header actions), and board/backlog filter state
(assignee/label/type/mine/blocked/grouping) is client-only — reload loses
it, and there are no saved views there. Fix: sprint scope selector
(backlog / active / all) persisted in URL, board/backlog saved views
sharing the issues-list saved-filter model. **M**

### A10. Saved views capture a subset — P1

Saved filters store chips + text only; status/sprint/due/custom-field URL
filters, sort, grouping and columns can't be saved faithfully. Views are
per-project; no workspace-scope saved searches. Fix: serialize the full
`IssueFilters` model + sort/group into the saved query. **M**

### A11. Automation editing is raw JSON; due-scan re-fires daily — P1

Rules are edited as hand-written JSON textareas (the client says so), with
no run history, no dry-run, and the daily due-date scan re-fires every day
for every in-window issue (comment-spam risk). Fix order: (1) last-fired
dedupe per rule+issue (**S**), (2) structured condition/action pickers
(**M**), (3) run log UI (**S–M**), (4) visual builder (**L**).

### A12. Clone / move / restore — P1

No issue clone, no move-to-project (project immutable post-create), no
merge, no trash restore (soft-delete is one-way in UI). These are the
highest-frequency "just duplicate this ticket" flows in Jira/Linear.
Clone **S–M**, restore **S**, move-project **M** (number reallocation +
field remapping).

### A13. Label colours are decorative — P2

Every creation path sends the default grey; settings can rename/delete but
never recolour. Colour picker in create/picker/settings. **S**

### A14. JQL-lite boolean layer & search pagination — P2

No AND/OR/NOT/parens (repeated keys overwrite, labels excepted), no
`project:`/`priority:`/`reporter:`/`created:` keys, `status:` matches the
key exactly (`status:"In Progress"` silently empty), assignee is
exact-full-name, and search caps at 50 with no continuation. Fix in order:
pagination (S), name-tolerant status/assignee resolution (S), boolean
layer (M).

### A15. Docs drift — P2 (cheap)

`architecture.md`/`decisions.md` still claim no per-project roles/roadmaps,
name non-existent service files, UTC-only digest, "saved filters live in
the browser". Fix while touching related code. **S**

### A16. Onboarding gaps — P2

No setup checklist (project → invite → sprint → first page), import is
CLI-only (Jira CSV/Confluence importer exists server-side), instance
config is env-only with no settings surface, 20+ settings pages with no
search. Fix: checklist on empty workspace, import UI wrapping the existing
importer, settings search. **M** total.

---

## Part B — Management features (Linear / Jira / Plane patterns)

### B1. Triage queue — P1, M–L (Linear)

Issues created by integrations, API tokens, automations, or non-project
members land in a **Triage** holding state instead of the backlog.
Review actions: accept to backlog, decline with reason, mark duplicate
(merge into canonical issue, moving attachments), snooze. Optional:
require priority before leaving triage; rotating triage assignee
(round-robin over eligible members); recent-activity auto-advance.
Our automation engine can later encode triage rules (route by label/
component). _Why:_ separates "someone filed this" from "we planned this" —
the single biggest backlog-quality lever in Linear.

### B2. Realtime inbox bell (SSE) + priority inbox/snooze — P1, M

Notifications are DB rows already; delivery is the missing piece
(`docs/notifications.md`). A one-way SSE channel per user, bell subscribes
instead of loading once. Then: priority ordering (mentions/assignments
first), snooze, archive/done state, grouping by issue. B1's triage queue
rides on the same channel later.

### B3. Issue templates — P1, M (Jira/Linear)

Per project (optionally per issue type): prefilled title, description,
checklist, field defaults, subtask scaffolding. Applied from the create
dialog ("use template"), optionally default per type. The localStorage
create-draft is a private version of this; templates make it shareable.
Pairs with B4.

### B4. Recurring issues — P2, S–M (Jira Smart Templates)

Schedule-driven creation (weekly duties, monthly checks) on the existing
automation engine + worker cron — e.g. "every Monday 09:00 create from
template in ENG, assign on-call". Needs a schedule trigger type.

### B5. Automation recipe gallery — P1, S–M (Jira template library)

One-click starter rules in the automations UI: auto-assign unassigned
new issues to creator, stale-item nudges ("no update in 5 days"),
epic-done cascades children, sum subtask estimates to parent, notify on
due-soon (exists as trigger; needs recipe + dedupe from A11). Engine and
triggers mostly exist; this is content + wiring.

### B6. Cycle automation for sprints — P1, M (Linear cycles/Plane)

- Auto-create future sprints on a cadence (duration weeks, start weekday,
  how many ahead) — worker cron, skips existing overlapping sprints.
- Auto-rollover unfinished issues at sprint end instead of manual dialog
  (keep manual dialog as override).
- Capacity hint at planning time: committed points vs. average of last
  3 completed sprints (velocity data exists).
- Sprint goal field exists; surface goal progress on board header.

### B7. Project status updates — P2, M (Linear)

Short periodic posts per project (health: on-track / at-risk / off-track

- narrative), shown on the roadmap page and optionally emailed weekly.
  Roadmap page already renders release bars; updates give it a pulse.

### B8. Views & layouts — P2, M each (Plane)

- **Calendar view** by due date (project + workspace scope) — due dates
  exist everywhere, no surface shows them spatially.
- **Inline cell editing** in the issues table (status/assignee/priority
  in place) — the spreadsheet pattern makes triage/grooming fast.
- **Board card field config** (due date, labels, release on cards) and
  swimlanes by label/release/priority (assignee/epic exist).

### B9. Insights beyond velocity/CFD — P2, M (Linear Insights)

Lead time & cycle time per status (from `issue_events`), throughput,
issue aging ("in Doing > 14 days"), WIP per column with limits/alerts,
workload by assignee. Velocity + cumulative flow shipped; these reuse the
same event history. Also: CSV export for issues/reports (**S**, frequently
requested in Jira migrations).

### B10. Keyboard-first flows — P2, S–M (Linear)

Palette already searches + jumps + creates. Add: go-to chords for
dashboard/epics/sprints/roadmap/notifications (G then H/D/E/S/R/N),
issue-page actions from keyboard (assign A, status, comment C),
j/k navigation in lists/board, X multi-select, palette actions on the
_current_ issue (assign/transition/comment), recent-items in palette.

### B11. Checklists on issues — P2, M (Jira Smart Templates)

Lightweight checklist items inside the description (or a dedicated block)
with per-item state and progress rollup on cards/lists — distinct from
subtasks for acceptance criteria and definition-of-done. TipTap task
lists partially cover this today; structured data would enable rollups.

### B12. Intake form — P3, M

Public/internal request form → creates a triage issue (needs B1),
rate-limited, no account required to submit. Fits the invitation-only
model: submission ≠ access.

---

## Part C — Wiki features (Outline / Confluence / Notion patterns)

Current wiki is strong (spaces/ACLs, tree, drafts+publish conflicts,
versions+diff, templates, comments, embeds, print, search). Gaps:

### C1. Page owners + verification — P1, M (Outline verified pages)

Owner ( defaults to creator, reassignable), verified state with verifier

- date, review-due date. Badges in tree/search, "my pages needing review"
  queue. Attacks stale-trust — the top wiki failure mode.

### C2. Stale-content radar — P1, S–M (Confluence governance)

Pages not viewed/edited in 90+ days listed for space owners; nudge owner
via existing notifications. Data exists (`page_daily_views`, `updated_at`).

### C3. Watch page/space — P1, M

Follow a page or space → notify on publish/edit/comment. Today only the
creator gets fallback comment notifications. New notification type(s) +
watchers table mirroring issue watchers.

### C4. Table of contents + heading anchors — P1, S

Sticky TOC sidebar on long pages; copy-link-to-heading. (Audit found an
outline exists in editor contexts; a reader-facing TOC/anchors is the gap.)

### C5. Space analytics — P2, S–M

Most-viewed pages, orphan pages (no views/backlinks), never-viewed pages,
per space. View data is already collected daily.

### C6. Duplicate page — P2, S

Copy a page (subtree later) including comments/attachments optionally.

### C7. Page backlinks panel — P2, M

Pages linking to this page (internal-link graph). Issue↔page refs exist;
page↔page refs don't.

### C8. Pinned pages & space home curation — P2, S

Pin key pages in a space; curated space landing instead of raw tree.

### C9. "My unresolved comments" inbox — P2, S–M

Cross-wiki aggregation of threads awaiting you (assigned via mention or
authorship). Thread/resolve data exists.

### C10. Markdown import/export — P2, M / S

Paste/import GitHub-flavored markdown into a page; export page as .md
(print-to-PDF already exists).

### C11. Space default template — P2, S–M

New pages in a space start from the space's template automatically
(templates themselves need A7 first).

### C12. Share links — P3, M (security review required)

Signed-out read-only links with expiry/revoke for specs/handovers.
Invitation-only posture means this needs deliberate ACL design first —
external viewers must never widen access beyond the page ACL snapshot.

### C13. AI summarize/ask on pages — P3, M

Reuse workspace AI plumbing ("summarize this page"). Optional hints only;
AI setup is owner-configured per workspace today.

### C14. Suggested edits — P3, L

Propose-change review flow for restricted pages. Defer unless
compliance-style use appears; drafts+publish already cover solo editing.

---

## Suggested sequencing

**Wave 1 — trust & honesty (mostly S):** A1 fabricated surfaces, A3 webhook
secret, A8 sprint-report bundle, A4 create-dialog parity, A6 mention-watch,
A2 honest counts, A15 docs drift.

**Wave 2 — daily management loop (S–M):** B11→A11 dedupe first, then
B5 recipes, A12 clone/restore, A13 label colours, B6 cycle automation
(cadence + rollover + capacity), A7 template authoring, C4 TOC, C6 duplicate.

**Wave 3 — structural (M–L):** B2 realtime bell (+priority inbox/snooze),
B1 triage, B3 issue templates (+B4 recurring), A5 server bulk endpoint,
A9/A10 view persistence, C1–C3 wiki governance (owners/verification,
stale radar, watch).

**Wave 4 — breadth (M):** B8 calendar/inline-edit, B9 insights + CSV
export, B7 status updates, C5/C9 wiki analytics/inbox, A14 search
boolean layer + pagination, B10 keyboard expansion, A16 onboarding.

**Explicitly not recommended now:** Notion-style database blocks (off-model
for a Jira+wiki scope), suggested-edit workflows (C14), share links (C12)
without a security design pass, AI chat/Q&A (roadmap non-goal + A16 notes),
and any plugin marketplace (roadmap non-goal).

---

_Sources: codebase audit of `develop` (2026-12-11); Linear docs (triage,
cycles, inbox, insights, project updates); Atlassian Jira automation
template library and best-practices guides; Plane (self-hosted feature
pages); Outline/Confluence/Notion wiki governance patterns. Roadmap Bulk A
(co-editing) remains in `docs/roadmap.md`._
