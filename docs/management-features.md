# Management & wiki feature research

Research notes for making day-to-day management easier in this app, combining:

- a codebase audit of `develop` (what exists, what's partial, what's fabricated),
- patterns from Linear (triage, cycles, inbox, insights, keyboard flows,
  team/guest membership, GitHub linking/status automations),
- Jira project role schemes and OpenProject roles & permissions
  (Part E: per-project role management),
- Jira (automation template library, issue templates, dashboards),
- Plane (self-hosted peer: layouts, cycles, modules, triage),
- OpenProject (Gantt scheduling, workflows, custom actions, baselines,
  project templates, team planner, date alerts),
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

## Part D — OpenProject patterns (planning rigor)

OpenProject's centre of gravity is planning rigour rather than inbox speed:
Gantt scheduling with dependencies, per-type workflows, baselines, and
portfolio/lifecycle governance. Most of its core (types, statuses, custom
fields, relations, watchers, boards, backlogs, roadmaps, worklogs, wiki,
REST API) already exists here; the distinctive gaps worth adopting:

### D1. Gantt-lite timeline with dependencies — P2, M–L

Issues/epics/releases as bars with drag reschedule and arrows from existing
"blocks" links; automatic vs manual scheduling modes. Needs issue **start
dates** first (audit §1: only `dueDate` exists) — the roadmap page today is
release bars only. Sequence: start dates + read-only timeline, then drag
editing, then dependency-aware auto-scheduling.

### D2. Status transition rules per type — P2, M (OpenProject workflows)

Legal transitions per issue type (e.g. Bug can't skip Triage), optionally
with required fields per transition. Today any status → any status.
Natural home: workspace type settings, enforced in `update()` like
parent rules.

### D3. Custom actions — P2, M (OpenProject custom actions)

Named one-click buttons on an issue that run a set of field changes
("Escalate", "Ready for QA"). Our automations are event-triggered only;
custom actions reuse the same action execution with a manual trigger,
and become the surface for the B5 recipe gallery.

### D4. Baselines — P2, M (OpenProject baseline comparison)

Snapshot a filtered issue set (fields + positions) and diff later —
"what changed in this sprint scope since Monday". Fixes the fabricated
scope-change surface (A1) properly by recording history against a named
baseline instead of synthesising it at report time.

### D5. Project templates — P2, M (OpenProject project templates)

Clone a project's structure — custom fields, labels, components, spaces,
release cadence skeleton — as the starting point for new projects.
Directly fills the onboarding gap (A16): today only statuses/types
lazy-seed defaults.

### D6. Team planner / workload — P3, M (OpenProject team planner)

Per-person calendar of assignments with overallocation highlighting
(placeholder/role users are out of scope for our invitation-only model).
Assignee swimlanes exist; person×time capacity does not.

### D7. Date alerts & iCalendar feeds — P2, S–M (OpenProject date alerts/calendar)

Personal notifications when your issues' due dates approach (automation
due-scan exists; personal alerts don't — `docs/notifications.md` lists
due-date notifications as absent), plus `.ics` subscription feeds for
due dates/sprints so external calendars stay current.

### D8. Attribute highlighting — P2, S (OpenProject attribute highlighting)

Conditional highlighting in the issues table (overdue, due-soon,
unassigned aging, blocked) so attention-needed rows are visible at a
glance during grooming/triage. Cheap once B1/A9 land.

### D9. Repo integration lite — P3, M (OpenProject GitHub/GitLab)

Superseded by Part G, which designs the inbound side properly (dedicated
receiver, external-links model, provider adapters) instead of treating
"PR merged → transition" as a lone recipe.

### D10. CSV import/export UI — P2, S(export)/M(import) (OpenProject work-package import)

Export is the quick win (also B9); import wraps the existing CLI importer
(A16) in a guided UI with field mapping + dry-run report.

### Not adopted from OpenProject

Portfolio/programmes and project phases/gates (ceremony beyond this app's
scale — a project "stage" field would cover most of the value if ever
needed), budgets/labour-cost/unit-cost reporting (finance workflow),
meetings module, forums (wiki comments cover discussion), placeholder
users (contradicts invitation-only), share-work-package-to-outsiders
(same security caution as C12), external file-system integrations
(Nextcloud/OneDrive — attachments are self-hosted), BIM/construction
verticals, and enterprise-only add-ons generally.

---

## Part E — Per-project role management

Current model (Phase 11, shipped): workspace `owner/member`, plus opt-in
per-project `lead/member/viewer` rows in `project_members` — once any row
exists, only listed users (workspace owners and system admins are implicit
leads) can see the project; viewers are read-only, leads additionally manage
members and project settings. Roles are assigned per user, one at a time, in
project settings. No groups, no custom permissions, no audit trail for
changes. Ideas, in dependency order:

### E1. Unify the two "lead" concepts — P1, S–M (bug-class)

Projects carry both a single `lead_id` field and a `lead` role row in
`project_members`; the two can silently diverge (reassign the field and the
row still says lead, or vice versa). Make one authoritative: setting the
project lead upserts the lead row, removing lead rows clears the field,
and displays read from the same source.

### E2. Last-lead protection — P1, S

Mirror the existing last-owner guard for projects: refuse demoting/removing
the final listed lead on a restricted project (workspace owners remain
implicit leads, so this is about listed-lead continuity, not lockout).

### E3. Audit + notify role changes — P1, S–M

Project member add/remove/role-change currently leaves no trail and tells
nobody. Record changes in an auditable activity surface and notify the
affected user (new notification type or reuse of existing plumbing).

### E4. Role presets — P2, S–M (lighter than schemes)

One-click starting configurations when restricting a project — "open to
workspace" (no rows), "core team" (leads + members), "stakeholders
view-only" — instead of adding people one row at a time.

### E5. Reusable role schemes — P2, M–L (Jira project role schemes)

Named assignments (role → actors) shared across projects: edit the scheme,
every project on it follows. Supersedes presets (E4) once several projects
share a team shape; presets are the cheap first step.

### E6. Permission matrix per role — P3, L (OpenProject roles & permissions)

Replace the three fixed tiers with toggleable capabilities per project role
(create issue, comment, edit others' issues, delete own/any, manage labels,
manage members, view). Biggest flexibility win; also the biggest `can()`
rework and test surface (five-case authZ tests per action). Only worth it
if the fixed tiers demonstrably chafe.

### E7. Project guests — P2, M (Linear guests, Plane project guests)

Viewers who are not workspace members: an invite grants access scoped to
listed projects only, with no visibility into the rest of the workspace.
Requires relaxing "project members must be workspace members" in
`setProjectMember` and scoping home/search/notifications to guest projects.
Only if stakeholder/client sharing becomes a real request.

### E8. Groups as role actors — P3, M–L (Jira role actors)

Assign project roles to groups of users maintained in workspace settings,
instead of per-user rows. Needs a groups concept first (none exists);
schemes (E5) can adopt group actors later without rework.

### E9. Bulk member management — P2, S–M

Paste a list of emails, add many at once with per-row results, and
"copy team from another project". Removes the one-at-a-time friction of
restricting a project for a whole team.

### E10. Request-access flow — P2, M

An unlisted workspace member who hits a restricted project (404 today) can
request access; a lead approves/rejects in-app with a notification. Pairs
with the triage inbox (B1) as the same "intake with approval" pattern.

### E11. "View as role" preview — P3, M

Leads preview a project as viewer/member to debug access complaints.
Useful support tool, but impersonation-adjacent: needs audit logging and
clear read-only semantics. Defer until support load justifies it.

### Explicitly not now

Expiring/temporary grants (niche, complicates `can()`), subproject role
inheritance (no subprojects in this model — components/releases instead),
and per-issue assignee-style role overrides.

---

## Part F — Ticket watching (followers)

Current behaviour: self-service watch toggle on an issue; reporter and
assignee auto-watch at creation; assignee change adds the new assignee.
Watchers are notified on **status changes** and **new comments** (as
`commented`, unless mentioned/replied). Assignee/priority/due/label/
custom-field changes do not notify watchers, commenting or being mentioned
does not auto-watch (despite the user guide promising mentioned users become
watchers), and nobody can add/remove _other_ watchers.

### F1. Auto-watch on mention and comment — P1, S

Being @mentioned or commenting on an issue adds you as a watcher
(Linear's participants-follow model), making the documented behaviour real.

### F2. Add/remove other watchers — P1, S–M

Maintainer picker in the issue fields column plus API support, so leads can
subscribe stakeholders without granting edit rights. Watcher identity must
respect restricted-project visibility (unlisted users never appear).

### F3. Watch from lists, in bulk — P1, S (Jira lists)

Hover watch/unwatch action on issue rows and bulk-watch from the selection
bar (issues list and backlog), instead of only from the detail fields column.

### F4. Watching views — P2, S

"Watching" filter chip + saved view, and a dashboard/home widget for recent
activity on watched issues. The inbox is adjacent but not identical
(watched ≠ unread).

### F5. Watch reasons — P2, S

Record and show why each watcher watches (reporter / assignee / mentioned /
commenter / manual) in the watcher popover. Cheap hygiene: people prune
stale watches when the reason is visible.

### F6. Per-watch notification level — P3, M (Linear/Jira notification schemes)

Opt-in per-watcher granularity ("mentions + status only" vs. "everything")
instead of one global watcher behaviour. Only worth it if noisy-watch
complaints appear; defaults stay as today.

### F7. Temporary watches — P3, S–M

Watch until a date, then auto-unwatch (stakeholder during a release).
Needs an expiry column + cleanup; pairs naturally with F5 reasons.

### F8. Grouped watcher digest — P2, S–M

Heavy watchers receive one daily rollup ("12 updates on watched issues")
rather than per-event mail, extending the existing digest machinery
(`lib/notifications/digest.ts`) to watched-issue activity summaries.

### F9. Generalize watchers beyond issues — P2, M (enabler)

Build watcher storage/subscription generically (issue now; page/space per
C3; saved-view alerts later — "notify me when this view changes",
Jira/Linear style) so each new surface is subscription + notification
types, not new plumbing. Sequencing note: do F1–F3 on the current
issue-only tables, extract the generic shape when C3 lands.

### F10. Smart watch suggestions — P3, defer

Prompt to watch when mentioned in a related issue or when a component you
lead gets new issues. Low clear value today; revisit with B1 triage data.

---

## Part G — Dev-tool & service integrations (GitHub-class)

Today integrations are **outbound only**: webhook subscriptions
(HMAC-signed, SSRF-guarded delivery) and the `call_webhook` automation
action. There is no inbound endpoint, no external-links model, and issue
timelines only know internal events. Issue keys (`ENG-42`) already work
naturally in branch names and PR titles. Patterns from Linear's GitHub
integration, Jira's development panel/smart commits, and OpenProject's
GitHub/GitLab integrations — adapted to a self-hosted, invitation-only app
(webhook secrets over OAuth apps; GitLab/Gitea/Forgejo alongside GitHub).

### G1. External links model + timeline rendering — P2, M (foundation)

Generic storage for linked branches/PRs/MRs/commits/deployments (provider,
external type/id/url, title, state, author, timestamps), rendered on the
issue timeline and as a "Development" panel (Jira dev panel). Everything
below writes here first; UI second.

### G2. Inbound webhook receiver — P2, M (foundation)

`POST /api/integrations/{provider}` endpoints with HMAC verification
(per-workspace secret, constant-time compare — the mirror of outbound
signing), payload-size limits, and a provider-agnostic normalized event
core. GitHub first, then GitLab/Gitea/Forgejo adapters (similar payload
shapes; the self-hosted audience runs all of them). No OAuth app install
needed at this scope.

### G3. Auto-link by issue key — P2, S–M (Linear/Jira linking)

Key in branch name, PR title/description (including multi-link
"fixes ENG-42, ENG-43"), or commit messages links automatically.
Webhook-secret trust from G2 is sufficient; constrain watched
repos/owners per workspace connection.

### G4. Development panel — P2, S–M (Jira development panel)

Linked branches/PRs/commits with live state badges (open, merged,
checks failing) on the issue, fed by G1+G2. Makes "what's happening with
the code for this ticket" answerable without leaving the issue.

### G5. Create-branch button (clipboard) — P2, S

One click copies `git checkout -b <user>/<KEY>-<slug>` from the issue.
Zero repo credentials; real branch creation via provider API can come
later behind optional tokens. Pairs with G3 (the branch name carries the
key, so linking is automatic once pushed).

### G6. PR automation presets — P2, M (Linear status automations, Jira recipe)

New automation triggers fed by G2 (`pr.opened`, `pr.ready`,
`pr.merged`, `pr.closed`, checks failed) with recipe defaults: opened →
In Progress, ready-for-review → In Review, merged → Done + comment with
PR link, checks failed → comment. Runs through the existing automation
engine/action allowlist; supersedes the generic D9 sketch.

### G7. Deployment tracking — P3, M (Jira deployments, Bitbucket builds)

Deployment events (GitHub deployments or CI webhooks via G9) transition
releases planned → released automatically and mark roadmap/release views.
Also the natural place for "deployed in v1.2" markers on issues.

### G8. Smart commits — P3, M (Jira smart commits)

Commands in commit messages parsed from push events: `ENG-42 #comment
…`, `#time 2h`, `#done`. Beloved by developers, but push events are
trusted input — needs repo allowlists, per-command caps, and the same
validation path as UI writes (worklog/comment/transition services).
Sequence after G2/G3 trust is established.

### G9. Generic inbound webhook trigger — P2, M (self-hosted Zapier)

"Webhook received" as an automation trigger with payload conditions and
dedupe by external id: any sender (CI, uptime checks, scripts, Sentry)
can create/comment/transition issues. Per-workspace tokens, rate limits,
payload caps. This multiplies G6/G7/G10 — build the receiver once (G2),
reuse for every sender.

### G10. Error/incident intake — P3, S–M (Sentry/PagerDuty patterns)

Sentry/PagerDuty (or generic) alert webhooks → triage issues (B1),
deduped/grouped by fingerprint/external id, with the alert payload
attached. Lands almost free on G9.

### G11. Chat notification presets — P2, S (Slack/Discord/Teams)

One-click incoming-webhook presets (formatted messages) on top of
existing outbound webhooks — no chat bot app or OAuth needed. The
cheapest "notify the team where they live" step available.

### G12. Email-to-issue — P3, M–L (OpenProject incoming mail)

IMAP polling worker creating issues from inbound mail (address-routed to
project/inbox). Ops-heavy (mailbox, polling, deduplication) — defer
behind G9, which covers most machine-sender cases without a mailbox.

### Explicitly not now

GitHub OAuth app installs (heavier than webhook secrets at this scale),
in-app PR review/diffs (Linear Diffs — large and off-model), two-way
GitHub Issues mirroring, coding-agent delegation (roadmap non-goal),
and repo browsing/code intelligence.

---

## Suggested sequencing

**Wave 1 — trust & honesty (mostly S):** A1 fabricated surfaces, A3 webhook
secret, A8 sprint-report bundle, A4 create-dialog parity, A6/F1 mention-watch
(plus F2 add-other-watchers), A2 honest counts, A15 docs drift, E1 unify
leads, E2 last-lead guard.

**Wave 2 — daily management loop (S–M):** B11→A11 dedupe first, then
B5 recipes, A12 clone/restore, A13 label colours, B6 cycle automation
(cadence + rollover + capacity), A7 template authoring, C4 TOC, C6 duplicate,
D7 date alerts + iCalendar, D8 attribute highlighting, D10 CSV export,
E3 role-change audit/notify, E9 bulk member management, F3 list/bulk watch,
F8 grouped watcher digest.

**Wave 3 — structural (M–L):** B2 realtime bell (+priority inbox/snooze),
B1 triage, B3 issue templates (+B4 recurring), A5 server bulk endpoint,
A9/A10 view persistence, C1–C3 wiki governance (owners/verification,
stale radar, watch), D2 transition rules, D3 custom actions, D4 baselines,
D5 project templates, E4 presets → E5 role schemes, E10 request-access,
F4 watching views, F5 watch reasons, F9 generalized watchers (with C3),
G1 external-links model + G2 inbound receiver → G3 auto-link + G4 dev
panel + G6 PR presets, G9 generic inbound trigger, G11 chat presets,
G5 clipboard branch button (any time, S).

**Wave 4 — breadth (M):** B8 calendar/inline-edit, B9 insights, B7 status
updates, C5/C9 wiki analytics/inbox, A14 search boolean layer + pagination,
B10 keyboard expansion, A16 onboarding, D1 Gantt-lite (after start dates),
D6 team planner, D10 import UI, G7 deployment tracking, G8 smart commits,
G10 error/incident intake, G12 email-to-issue (only if mail intake is
requested), E6 permission
matrix (only if fixed tiers chafe), E7 project guests (only if stakeholder
sharing is requested), E8 groups, E11 view-as-role, F6 per-watch granularity
(only if watch noise is reported), F7 temporary watches, F10 watch
suggestions.

**Explicitly not recommended now:** Notion-style database blocks (off-model
for a Jira+wiki scope), suggested-edit workflows (C14), share links (C12)
without a security design pass, AI chat/Q&A (roadmap non-goal + A16 notes),
any plugin marketplace (roadmap non-goal), and OpenProject-style
portfolio/phase-gate governance, budgets/cost reporting, meetings and
forums modules (see Part D).

---

_Sources: codebase audit of `develop` (2026-12-11); Linear docs (triage,
cycles, inbox, insights, project updates, GitHub integration); Atlassian Jira automation
template library and best-practices guides; Plane (self-hosted feature
pages); OpenProject feature documentation (work packages, Gantt/chart
scheduling, workflows, custom actions, baselines, project templates, team
planner, date alerts); Outline/Confluence/Notion wiki governance patterns.
Roadmap Bulk A (co-editing) remains in `docs/roadmap.md`._
