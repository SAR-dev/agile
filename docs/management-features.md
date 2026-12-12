# Management & wiki feature research — by wave

Research notes for making day-to-day management easier in this app, organised
**by delivery wave** so the sequence is executable: each wave only contains
items whose prerequisites are in earlier waves (or the same wave, listed in
order). Wave 0 builds all new UI components first. Waves 4–7 are separate
tracks: each depends only on Waves 1–3, so they can be reordered or run in
parallel. The primary goal is making the
app easier to use day to day, so heavy items with little everyday benefit
sit in a separate **Later** section outside the waves.

Item IDs are stable references from the original research. The letter is
the source area:

| Letter | Area                                                        |
| ------ | ----------------------------------------------------------- |
| A      | Codebase audit (gaps and broken surfaces found in this app) |
| B      | Linear / Jira / Plane management patterns                   |
| C      | Wiki patterns                                               |
| D      | OpenProject planning rigour                                 |
| E      | Per-project role management                                 |
| F      | Ticket watching                                             |
| G      | Dev-tool integrations                                       |

Nothing here is committed scope. `docs/roadmap.md` still owns Bulk A
(real-time co-editing, spike-gated) and its explicit non-goals (public
signup, dark mode, offline editing, AI chat assistant, native mobile apps,
plugin marketplace). Every item below respects those non-goals and
`CLAUDE.md` golden rule 1 (invitation only): nothing lets a non-member
create, read or submit anything.

Claims about current behaviour ("today: …") come from an audit of `develop`
at commit `24d7bcd`; re-check them before starting an item.

**Effort:** **S** days, **M** ~1 week, **L** multi-week. Every estimate
includes tests and `messages/en.json` + `messages/ja.json` strings
(golden rule 10).
**Priority:** **P0** correctness/trust, **P1** daily friction, **P2** power,
**P3** later.
**⚑ schema:** likely needs a schema change or data migration. Ask before
designing it (golden rule 9); migrations get human review (golden rule 7).

## Critical paths

- Wave 0 (UI kit) → every feature wave
- E1 → E2 (Wave 1)
- A11a → B5, D7 (Wave 2)
- B2 → B1 → G10
- A10 → F4, F9 saved-view alerts
- A1 → D4
- B11 → B3 → B4
- A2b → A14b
- G1 + G2 → G3 / G4 / G6 / G9 → G10

---

## Wave 0 — UI kit first (L)

**Status: complete and verified** (2026-12-11, `7454b8c`). All 28 new components
and 11 extensions below have `/showcase` demos covering their states, en+ja
strings, keyboard and screen-reader checks, and Warm Paper tokens only.
Browser-confirmed at 360–1440px in `en`/`ja`; `biome ci`, `tsc`, i18n checks,
645 Vitest tests, `pnpm build` and the showcase-overflow regression spec are
green. No page uses the new components yet — the rule below still applies.

Build every new UI component the planned waves need **before** any feature
work starts, each with a `/showcase` demo. After this wave, feature items
only compose existing components and wire them to real data; nobody designs
new UI mid-feature. This follows the `design-system` skill ("add it to
`components/ui` and to `/showcase` before using it in a page") but does it
for the whole plan up front.

Scope: Waves 1–8 only. Items in **Later** get their UI when they are pulled
into a wave. Components are presentational: props in, callbacks out, mock
data in the showcase, no server calls.

**Done when:** every component and extension below has a `/showcase` demo
covering its states (empty, loading, error, disabled, long text, many rows),
strings in both `messages/en.json` and `messages/ja.json`, keyboard and
screen-reader behaviour checked, and Warm Paper tokens only (no raw hex,
no `dark:`). No page uses them yet.

**Rule after Wave 0:** if a feature turns out to need a component that is
not here, stop, add it to this list and to `/showcase`, then continue. Never
build one inline in a page.

### New components

Generic pieces go in `components/ui/`; feature-specific ones in their
feature folder (`components/issues/`, `components/wiki/`, …), as today.

| Component                             | What it is                                                                                                                               | Used by              |
| ------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | -------------------- |
| SecretReveal                          | One-time secret/token display: masked value, copy, "won't be shown again" warning, rotate action. Builds on `copy-button`.               | A3, D7, G2, G9       |
| EventLog                              | History rows: status lozenge, time, expandable detail, retry action.                                                                     | A3, A11b, G2, G9     |
| ResultCount                           | "Showing 50 of N" footer with load-more / cursor continuation.                                                                           | A2a, A2b, A14b       |
| WatcherList                           | Watchers with avatars, add/remove picker, watch-reason lozenge. Builds on `avatar-group` and existing pickers.                           | A6/F1, F2, F5, C3/F9 |
| LabelColorPicker + colored label chip | Swatch picker over a fixed palette of design tokens; chip renders the chosen token.                                                      | A13                  |
| OptionCard grid                       | Selectable cards (title, description, icon, "use" action) for presets and recipes.                                                       | B5, E4, G6, G11      |
| ScheduleInput                         | Cadence picker: daily / weekly (days) / monthly (day), start date, preview of next runs.                                                 | B6, B4               |
| CapacityMeter                         | Committed points vs. recent velocity average, with over-capacity state. Builds on `progress`.                                            | B6                   |
| HeadingAnchor                         | Hover link icon on headings with copy-link-to-heading.                                                                                   | C4                   |
| Row tone states                       | Table row and card highlights for overdue / due soon / unassigned / blocked, with a legend.                                              | D8, D8 follow-up     |
| PerItemResults                        | Per-row success/failure summary after a batch action, with retry-failed.                                                                 | A5, E9, D10b         |
| SnoozeMenu                            | Snooze presets (later today, tomorrow, next week) + custom date/time.                                                                    | B2, F7               |
| SavedViewMenu                         | Save, rename, share, set default and delete saved views.                                                                                 | A9, A10, F4          |
| DisplayOptions                        | Popover for sort, group, visible columns and card fields.                                                                                | A10, B8              |
| ReviewRow                             | Queue row with accept / decline / mark-duplicate / snooze actions and key hints.                                                         | B1, E10, C1          |
| Checklist + checklist progress chip   | Checklist items (add, edit, reorder, check) and an "n/m" chip for cards and lists.                                                       | B11, B3, A16         |
| FieldMappingTable                     | Source field → target field mapping with "unmapped" warnings and a dry-run summary.                                                      | A12b, D10b           |
| TransitionMatrix                      | Status × status grid of allowed transitions, with optional required fields per cell. Follows the `notification-settings-matrix` pattern. | D2                   |
| ConditionBuilder                      | Rows of field / operator / value conditions and action rows, plus dry-run result. Replaces raw JSON.                                     | A11b, D3, G9         |
| SetDiff                               | Added / removed / changed issue list between two snapshots.                                                                              | D4                   |
| VerificationBadge                     | Verified / review due / stale badge with owner and date.                                                                                 | C1, C2               |
| DevLinkItem + development panel       | Branch / PR / commit / deployment row with state badge; grouped panel for the issue.                                                     | G1, G4               |
| HealthBadge + status update post      | On track / at risk / off track badge and a dated update card with narrative.                                                             | B7                   |
| MonthCalendar                         | Month grid with issue chips per day, overflow "+n" and drag target.                                                                      | B8                   |
| EditableCell                          | Table cell that switches to an inline editor (text, select, date, user) on click or Enter.                                               | B8                   |
| WIP limit indicator                   | Column header count vs. limit with over-limit state.                                                                                     | B9                   |
| QueryInput                            | Search field with token highlighting, key/value autocomplete and error hint.                                                             | A14a, A14b           |
| SetupChecklist                        | Onboarding steps with done state and links. Builds on Checklist.                                                                         | A16                  |

### Extensions to existing components

Change these in place (and on `/showcase`) instead of creating copies.

| Existing component                                     | Extension                                                               | Used by         |
| ------------------------------------------------------ | ----------------------------------------------------------------------- | --------------- |
| `issues/watch-button`                                  | Page and space targets; optional expiry.                                | C3/F9, F7       |
| `wiki/template-picker`                                 | Issue templates beside wiki templates; "save as template".              | A7, B3, B4      |
| `settings/members-table`                               | Primary-lead marker; "lead roles to review" list; bulk-add entry point. | E1, E2, E9      |
| `issues/bulk-action-bar`                               | Show only wired actions; hand results to PerItemResults.                | A5              |
| `wiki/outline`                                         | Sticky table-of-contents sidebar mode for long pages.                   | C4              |
| `notifications/notification-item`, `notification-bell` | Snooze, archive, done actions; priority grouping; live-update state.    | B2              |
| `issues/issue-card`, `board/board-column`              | Checklist chip, configurable card fields, WIP indicator, row tone.      | B11, B8, B9, D8 |
| `board/scope-change-list`, `board/epic-row`            | Real-data layout and a "partial history" state.                         | A1              |
| `issues/create-issue-fields`                           | Status, due date, release, component and watchers fields.               | A4              |
| `system/no-access-page`                                | "Request access" action and pending state.                              | E10             |
| `board/start-sprint-dialog`                            | Empty defaults instead of demo values.                                  | A8              |

## Wave 1 — Trust & honesty (S–M)

**Status: complete and verified** (2026-12-11, `4d8b986`). G5 create-branch
button, A15 docs drift, A2a honest counts on board/backlog/issues/epics/
roadmap/reports/search, A8 snapshot burndown + history carryover, A1 epics
and sprint-report rebuilds on real relations/`sprint_issue_history` (partial
history marked, never estimated), A4 create-dialog parity incl. watchers,
A6/F1+F2 auto-watch and add/remove-other-watchers, A3 webhook secret
lifecycle (show-once, rotate in place, test ping, manual retry; encryption/
signing/backoff retries already existed), E1 lead unification (migration
`0036` additive backfill; member role authoritative; primary-lead invariant)
and E2 last-lead guard. Browser-verified; biome/tsc/i18n clean, 675 Vitest
tests and targeted Playwright specs (sprint-cycle, board-dnd, attachments,
wiki-editor, showcase-overflow) green. A post-implementation review patch is
included: lead upsert only on restricted projects (an open project's primary
lead stays a display pointer), watcher visibility filtering, home
assigned-to-me server filter, and the report partial-history badge.

Fix surfaces that lie, complete documented behaviour, and remove traps.
Most items are prerequisites for later waves; G5 and A15 are independent
quick wins that fit here.

**Done when:** no screen shows invented or silently truncated numbers,
webhook receivers can verify signatures, and every project has one
authoritative lead.

- **A1. Rebuild fabricated surfaces** — P0, S–M. Epics page (title-grouped,
  invented numbers, counts as points) and sprint-report "Scope changes"
  (first-3-issues relabelled) rebuilt on `sprint_issue_history` +
  category-based completion; fix completed-report undercount (rollover
  members lost by current-`sprintId` query) at the same time. Sprints closed
  before `sprint_issue_history` covers them may not be fully recoverable:
  their reports show what history exists, marked "partial history", never
  estimated figures.
- **A3. Webhook secret lifecycle** — P0, S–M, ⚑ schema. Show-once secret at
  creation (copy button), rotate action, test ping, delivery retry with
  backoff on the existing job queue. Receivers currently cannot verify
  `X-Agile-Signature` at all. HMAC signing needs the raw secret, so
  "show once" means the UI never displays it again, not hashed storage: the
  secret is stored encrypted with a key from the environment (golden rule 6)
  and never logged.
- **A2a. Honest list counts** — P0/P1, S. "Showing 50 of N" on board,
  backlog, issues list, epics, roadmap, reports, search (windows today
  truncate silently at 50/200). Server-side sort + pagination is A2b
  (Wave 3).
- **A8. Sprint-report honesty bundle** — P2, S each. Remove demo defaults
  (`Sprint 15`, fixed Dec 2026 dates) from the start-sprint dialog; burndown
  from `estimateAtAdd` snapshots (+ issue-count fallback for points-less
  teams); "carried over" tile counts this sprint's actual rollover.
- **A4. Create-dialog field parity** — P1, S. Status, due date, release,
  component, watchers at creation (API/service already accept them).
- **A6/F1. Auto-watch on mention + comment; F2. Add/remove other watchers** —
  P1, S / S–M. Make the documented watch behaviour real; maintainer picker
  and API for subscribing others, respecting restricted-project visibility.
- **G5. Create-branch button (clipboard)** — P2, S. Copies
  `git checkout -b <user>/<KEY>-<slug>`; zero credentials, independent of
  the Wave 7 integration core. Earliest dev-loop win available.
- **E1. Unify the two lead concepts** — P1, M, ⚑ schema. `projects.lead_id`
  (one user, settings) and the `project_members` lead role (any number,
  drives permissions) diverge silently. Decision: the member role is
  authoritative for permissions; `lead_id` is the primary lead shown in the
  UI and must hold the lead role. Setting the lead upserts the member row.
  Backfill is additive only: each current `lead_id` holder gets the lead
  role; extra lead roles are kept and listed for a lead to review; no
  columns are dropped.
- **E2. Last-lead protection** — P1, S. Mirror last-owner guard for the
  final listed lead on restricted projects. Needs E1.
- **A15. Docs drift** — P2, S. `architecture.md`/`decisions.md`: per-project
  roles, roadmaps, service filenames, digest timezone, saved-filter storage.

## Wave 2 — Daily management loop (S–M)

**Status: complete and verified** (2026-12-11, `bd4584d`). A11a due-scan
dedupe (`2840354`), B5 recipe gallery (`92765b2`), A12a clone/restore
(`4244785`), A13 label colours (`02bd7fa`), B6 cycle automation (`2a9f8eb`),
A7 wiki template authoring (`6e53792`), C4 TOC + heading anchors (`7398ac3`),
C6 duplicate page (`2bc6874`), D7 due alerts + iCalendar feeds (`4f33482`),
D8 row tones (`e53f474`), D10a CSV export (`0e8dc04`), A14a tolerant search
(`39be215`), B10a G-chords (`d084759`), E3 role-change audit (`937f95d`), E9
bulk members (`98a62d2`) and F8 grouped watcher digest (`bd4584d`). Migrations
`0037`–`0040` additive (dedupe table, cycle fields, due-alert/feed token,
member-change audit + two notification enum values). Biome/tsc/i18n clean,
full Vitest suite green, build compiled, targeted Playwright (sprint-cycle,
palette) green; each item browser-verified desktop/mobile where UI changed.
A post-implementation review patch is included: subtask rollup no longer
wipes a parent estimate when no subtask is estimated, cycle automation
skips lead actors who cannot act in the project, and seeded labels store
colour tokens.

Small-to-medium items that remove everyday friction using existing engines
(automations, notifications, velocity, views). No new infrastructure.

**Done when:** recurring sprint, automation and watch chores need no manual
workarounds.

- **A11a. Automation due-scan dedupe** — P1, S, ⚑ schema. Last-fired per
  rule+issue; prerequisite for B5 recipes and D7 date alerts (daily re-fire
  spams).
- **B5. Automation recipe gallery** — P1, S–M. One-click starters (auto-assign
  to creator, stale-item nudge, epic-done cascade, subtask estimate rollup,
  due-soon notify) on the existing engine. Needs A11a for due-soon recipes.
- **A12a. Clone issue + restore from trash** — P1, S–M. Highest-frequency
  ticket flows; restore is the inverse of existing soft-delete. (Move to
  project is A12b, Wave 4 — number reallocation + field remapping.)
- **A13. Label colours** — P2, S. Picker in create/picker/settings; today
  every path sends default grey and settings can't recolour.
- **B6. Cycle automation** — P1, M. Auto-create future sprints on cadence
  (worker cron), auto-rollover unfinished at sprint end (manual dialog
  stays as override), capacity hint vs. last-3-sprint velocity average,
  sprint-goal progress on board header. Velocity/history data exist.
- **A7. Wiki template authoring** — P1, M. Template editor (reuse page
  editor), CRUD, save-page-as-template, insert-into-existing-page.
  Prerequisite for C11.
- **C4. Table of contents + heading anchors** — P1, S. Reader-facing TOC
  sidebar + copy-link-to-heading on long pages.
- **C6. Duplicate page** — P2, S. Single page first (subtree later).
- **D7. Date alerts + iCalendar feeds** — P2, S–M. Personal due-date
  notifications (reuses A11a's dedupe) + `.ics` subscriptions for due
  dates/sprints, behind per-user feed tokens.
- **D8. Attribute highlighting** — P2, S. Overdue/due-soon/unassigned/blocked
  highlighting in the issues table only. Board and backlog get the same
  highlighting as a small follow-up after A9 (Wave 3).
- **D10a. CSV export** — P2, S. Issues list and sprint/report export. B9
  (Wave 8) reuses the same exporter; import UI is D10b (Wave 8).
- **A14a. Search tolerance** — P2, S. Name-tolerant `status:`/`assignee:`
  resolution (today `status:"In Progress"` silently empties; assignee is
  exact full-name).
- **B10a. Go-to chords** — P2, S. `G` then H/D/E/S/R/N for
  home/dashboard/epics/sprints/roadmap/notifications (only B/I/W exist).
- **E3. Role-change audit + notify** — P1, S–M. Auditable surface +
  notification for project member add/remove/role-change (today: no trail).
- **E9. Bulk member management** — P2, S–M. Paste emails of existing
  workspace members, add many with per-row results, copy team from another
  project. Unknown emails are reported, never invited implicitly.
- **F8. Grouped watcher digest** — P2, S–M. Daily rollup for heavy watchers
  on the existing digest machinery.

## Wave 3 — Inbox, lists & views (M, two M–L)

**Status: complete and verified** (2026-12-12, `2dd0c3a`). B2 realtime SSE
inbox with priority ordering, snooze and archive (`4f0f34f`), A2b server-side
sort + cursor pagination (`9f907ef`, plus weekend-burndown fix `f0b88b7`),
A5 server bulk endpoint with per-item results (`b8e0b6d`), A9 board sprint
scope + URL-persisted filters + saved views (`a0e171f`), A10 full saved views

- workspace-scope saved searches (`6f423dc`), B1 triage queue (`00d2446`),
  F5 watch reasons (`9222b97`) and F4 watching views (`2dd0c3a`). Migrations
  `0041`–`0044` additive (notification snooze/archive, saved-view scopes,
  triage fields/settings, watch reasons). Biome/tsc/i18n clean, 790 Vitest
  tests green, build compiled, targeted Playwright (board-dnd, palette,
  sprint-cycle) green; each item browser-verified where UI changed.
  A post-implementation review patch is included: bulk error messages are
  sanitized, clone watch reasons no longer copy reporter/assignee onto the
  wrong people, cursor paging truncates to milliseconds so rows sharing one
  instant are not skipped, triage items stay out of regular lists/search
  until accepted, and triage decline/merge archive under issue:edit rights
  (archive first, so a refusal changes nothing).

The shared foundations later tracks build on: realtime notifications,
honest pagination, bulk editing and complete saved views. Listed in
dependency order.

**Done when:** notifications arrive live, lists paginate server-side, bulk
actions report per-item results, and saved views round-trip every filter.

- **B2. Realtime inbox (SSE) + priority inbox/snooze** — P1, M, ⚑ schema.
  One-way per-user SSE channel; bell subscribes instead of load-once. Then
  priority ordering (mentions/assignments first), snooze, archive/done,
  grouping. Foundation for B1's live triage queue and F9.
- **A2b. Server-side sort + cursor pagination** — P1, M–L. Issues list and
  search (board/backlog windows follow); replaces client sort over the
  50-window and implements the promised Updated/Created/Due orderings.
- **A5. Server bulk endpoint + honest bulk bar** — P1, M. Bulk
  status/assignee/priority/labels/sprint/release/due/custom with per-item
  failure reporting; render bar buttons only when wired (backlog toolbar
  already fixed this way). Also decides backlog Assign/Delete for real.
- **A9. Board sprint scope + persisted filters** — P1, M. Sprint selector
  (backlog/active/all), filters in URL, saved views for board/backlog
  sharing the issues-list model.
- **A10. Saved views capture everything** — P1, M, ⚑ schema. Full
  `IssueFilters` + sort/group/columns serialized; workspace-scope saved
  searches. Prerequisite for F4 and F9 saved-view alerts.
- **B1. Triage queue** — P1, M–L, ⚑ schema. Issues created by integrations or
  the API land in Triage; accept/decline/duplicate-merge/snooze (keyboard
  1/2/3/H), optional required priority, rotating triage assignee. Rides
  on B2.
- **F5. Watch reasons** — P2, S, ⚑ schema. Record/show why each watcher
  watches (reporter/assignee/mentioned/commenter/manual); cheap hygiene.
- **F4. Watching views** — P2, S. Filter chip + saved view + home widget for
  watched-issue activity (needs A10 for saveable shape).

## Wave 4 — Planning rigour (S–M to M)

**Status: complete and verified** (2026-12-12, `03b75d2`). B11 checklists
with card/list rollup (`2a93006`), B3 issue templates (`498a990`), B4
recurring issues on a schedule trigger (`12e8089`), A12b move-issue (`5b3e59a`),
D2 status transition rules with required fields (`615043e`), D3 manual custom
actions (`03dc099`), D4 baselines (`7698e28`), D5 project templates
(`7ae98e7`) and A11b structured automation pickers + dry-run + run history
(`03b75d2`), plus a screenshot-route registration fix (`f660cea`). Migrations
`0045`–`0051` additive (checklist items, issue templates, automation schedule
run timestamps, status transitions, baselines, project templates, automation
runs). Biome/tsc/i18n clean, 832 Vitest tests green, build compiled, targeted
Playwright (board-dnd, palette, sprint-cycle) green; each item browser-verified
where UI changed.

Review patch (2026-12-12): resuming a paused recurring rule now restarts its
cadence instead of back-filling the paused days (B4); a manual custom action
whose steps are blocked (e.g. by a D2 transition rule) now fails with the
reason instead of reporting success (D3); the create dialog drops an
auto-applied per-type default template when the type changes to one without a
default (B3) and its reset effect passes biome. Project templates (D5) no
longer carry wiki spaces: like Jira project templates they copy project
configuration only, and spaces stay workspace-owned and are created separately
(legacy template rows keep a `spaces` key that is now ignored; no migration).

Richer issue structure and workflow control. Depends on Waves 1–3 only.

**Done when:** teams can template, schedule, constrain and snapshot their
work without manual copying.

- **B11. Checklists on issues** — P2, M, ⚑ schema. Structured checklist items
  with rollup on cards/lists (acceptance criteria / definition-of-done),
  distinct from subtasks. Feeds B3 templates.
- **B3. Issue templates** — P1, M, ⚑ schema. Per project/type prefilled
  title, description, checklist, fields, subtask scaffolding; "use
  template" in create dialog, optional per-type default.
- **B4. Recurring issues** — P2, S–M, ⚑ schema. Schedule trigger on the
  automation engine creating from B3 templates (needs B3).
- **A12b. Move issue to another project** — P1, M. Number reallocation +
  field remapping (custom fields/labels are per-project). After A12a clone.
- **D2. Status transition rules per type** — P2, M, ⚑ schema. Legal
  transitions (+ optional required fields per transition) enforced in
  `update()` like parent rules. Types already carry `parent_rule`;
  transitions sit beside it.
- **D3. Custom actions** — P2, M, ⚑ schema. Named one-click action sets on
  the issue (manual triggers over the automation action executor). Surface
  for B5 recipes.
- **D4. Baselines** — P2, M, ⚑ schema. Snapshot a filtered set, diff later
  ("what changed in scope since Monday"). Needs A1's honest history.
- **D5. Project templates** — P2, M, ⚑ schema. Clone structure (fields,
  labels, components, spaces, release skeleton) for new projects. Fills
  part of the A16 onboarding gap.
- **A11b. Automation structured pickers + run log** — P1, M / S–M.
  Condition/action pickers replacing raw JSON, dry-run, run-history UI.
  (Visual builder is A11c, in Later.)

## Wave 5 — Wiki governance (S–M to M)

**Status: complete and verified** (2026-12-12, `3d02a0e`). C1 page owners +
verification with review queue (`57964d6`), C2 stale-content radar with
deduped owner nudges (`83cc5c0`) and C3/F9 watch page/space (`3d02a0e`).
Migrations `0052`–`0054` additive (page ownership/verification columns,
`page_review_due` notification type, page/space watcher tables +
`page_published`/`page_updated` types). Biome/tsc/i18n clean, 852 Vitest tests
green, build compiled, targeted Playwright (board-dnd, palette, sprint-cycle,
wiki-editor, wiki-lifecycle) green; each item browser-verified where UI changed.
A post-implementation review patch is included (`3fc7253`): email verbs for
the new notification types, ownership/clear-verification edits no longer
reset the C2 stale clock, and the review-queue due boundary aligned with
the badge state (due today is not yet due).

Keep wiki content owned and current. Depends on Waves 1–3 only.

**Done when:** every space has owners, stale pages surface on their own,
and people can follow pages they care about.

- **C1. Page owners + verification** — P1, M, ⚑ schema. Owner,
  verified-by/date, review-due date; badges in tree/search; review queue.
  Foundation for C2.
- **C2. Stale-content radar** — P1, S–M. 90+ day unviewed/unedited pages
  listed for space owners + nudges. Data exists (`page_daily_views`).
- **C3/F9. Watch page/space (generalized watchers)** — P1/P2, M, ⚑ schema.
  Extract the generic watcher shape (issue F1/F2 stay on current tables);
  page/space subscriptions notify on publish/edit/comment. Saved-view
  alerts use A10 (Wave 3).

## Wave 6 — Roles (S–M to M)

**Status: complete and verified** (2026-12-12, `5d65f09`). E4 role presets
(open/core-team/stakeholders, derived labels, no schema change) (`f483439`)
and E10 request-access flow (`5d65f09`). Migration `0055` additive
(project access requests + two notification types). Biome/tsc/i18n clean,
859 Vitest tests green, build compiled, targeted Playwright (board-dnd,
palette, sprint-cycle, project-roles) green; each item browser-verified
where UI changed. The D17 project-roles spec now expects the E10 access
gate instead of a bare 404 for unlisted members. A post-implementation
review patch is included: core-team/stakeholders presets now refuse a
lead-less project instead of silently opening it, and access approval no
longer restricts a since-opened project or demotes an already-listed user.

Make per-project access easier to manage at scale. Depends on Waves 1–3
only (E1/E2 in Wave 1 are the base).

**Done when:** new projects get sensible roles in one step and members can
ask for access without side channels.

- **E4. Role presets** — P2, S–M, ⚑ schema. One-click presets
  (open/core-team/stakeholders) for new and existing projects.
- **E10. Request-access flow** — P2, M, ⚑ schema. A workspace member not
  listed on a restricted project requests access; a lead approves in-app.
  Same approval shape as B1.

## Wave 7 — Dev-tool integrations (S to M)

**Status: complete and verified** (2026-12-12, `a5d9d12`; detailed design in
`docs/wave7-plan.md`). G1 external-links model + Development panel
(`b7a80a5`), G2 inbound webhook receiver for GitHub/GitLab/Gitea/Forgejo
(`b28257f`; G3 auto-link by issue key landed inside G1's extractor and G2's
adapters), G6 PR lifecycle automation triggers (`9a7d4b4`), G9 generic
webhook trigger (`7e8a8fd`) and G11 chat presets (`a5d9d12`). Migrations
`0056`–`0057` additive (dev links + timeline event types, integration
endpoints + receipts). Biome/tsc/i18n clean, 876 Vitest tests green, build
compiled, targeted Playwright (automations, notifications, board-dnd) green;
each item verified (signed-delivery receiver tests, browser panel/settings).

Link code activity to issues with webhook secrets only (no OAuth apps).
Depends on Waves 1–3 only; A3's secret handling is the model to follow.

**Done when:** pushing a branch or PR that names an issue key shows up on
the issue and can move its status.

- **G1. External-links model** — P2, M (foundation), ⚑ schema. Generic linked
  branches/PRs/MRs/commits/deployments storage + timeline rendering.
- **G2. Inbound webhook receiver** — P2, M (foundation), ⚑ schema.
  HMAC-verified `POST /api/integrations/{provider}`; normalized core, GitHub
  first, GitLab/Gitea/Forgejo adapters. Webhook secrets, no OAuth apps.
- **G3. Auto-link by issue key** — P2, S–M. Key in branch/PR title/body/
  commits links automatically (G1+G2).
- **G4. Development panel** — P2, S–M. Linked dev objects with state badges
  on the issue (Jira dev panel). Fed by G1+G2.
- **G6. PR automation presets** — P2, M. New triggers (`pr.opened/ready/
  merged/closed`, checks failed) → status/comment actions via the existing
  engine. Supersedes D9.
- **G9. Generic inbound webhook trigger** — P2, M, ⚑ schema. "Webhook
  received" automation trigger with payload conditions + external-id
  dedupe; per-workspace tokens, rate limits, payload caps. Multiplies
  G6/G10.
- **G11. Chat notification presets** — P2, S. One-click Slack/Discord/Teams
  incoming-webhook presets on existing outbound webhooks.

## Wave 8 — Breadth (S to M)

Depends on Waves 1–7 foundations; several items only if demand shows.

**Done when:** pulled item by item on demand; no wave-level exit criterion.

- **B8. Views & layouts** — P2, M each. Calendar by due date (needs nothing
  new — due dates exist); inline cell editing in issues table (needs A5's
  server bulk/update paths); board card-field config + swimlanes by
  label/release/priority.
- **B9. Insights** — P2, M. Lead/cycle time, throughput, aging, WIP limits,
  workload by assignee (from `issue_events`); export reuses D10a (Wave 2).
- **B7. Project status updates** — P2, M, ⚑ schema. Periodic health posts
  (on-track/at-risk + narrative) on the roadmap page, optional weekly mail.
  Pairs with B2 digests.
- **C5. Space analytics** — P2, S–M. Most-viewed/orphan/never-viewed pages
  per space (daily views already collected).
- **C9. My unresolved comments inbox** — P2, S–M. Cross-wiki threads awaiting
  you; data exists.
- **C7. Page backlinks** — P2, M. Page↔page internal-link graph panel
  (issue↔page refs exist today).
- **C8. Pinned pages / space-home curation** — P2, S.
- **C10. Markdown import/export** — P2, M/S. Paste/import GFM; export .md
  (print-to-PDF exists).
- **C11. Space default template** — P2, S–M. Needs A7 (Wave 2).
- **A14b. JQL boolean layer + search pagination** — P2, M. AND/OR/NOT/parens,
  `project:`/`priority:`/`reporter:`/`created:` keys, continuation past 50
  (needs A2b).
- **B10b. Deeper keyboard flows** — P2, S–M. j/k navigation, X multi-select,
  issue-page actions (A assign, C comment), palette actions on the current
  issue, palette recents.
- **A16. Onboarding** — P2, M total. Setup checklist on empty workspace;
  settings search across the 20+ settings pages. (Import UI is D10b below;
  instance-config UI stays env-driven by design.)
- **D10b. CSV import UI** — P2, M. Guided import over the existing CLI
  importer: field mapping + dry-run report.
- **G10. Error/incident intake** — P3, S–M. Sentry/PagerDuty-style alerts →
  triage issues deduped by fingerprint. Lands on G9 + B1.
- **F7. Temporary watches** — P3, S–M, ⚑ schema. Expiry column + cleanup.

## Later — low value for the effort

Items whose benefit to everyday use is small next to their cost: P3 items
of M or more, and P2 items of M–L or L. They stay specced so nothing is
lost, but no wave plans them. Pull one into a wave only when real usage
asks for it.

- **A11c. Visual automation builder** — P2, L. Graphical condition/action
  editor on top of A11b's structured model + run log. Promote if
  automations still cause friction after A11b ships.
- **D1. Gantt-lite timeline** — P2, M–L, ⚑ schema. Start dates on issues
  first (prerequisite field), read-only timeline, then drag editing, then
  dependency-aware auto-scheduling from blocks links.
- **E5. Reusable role schemes** — P2, M–L, ⚑ schema. Jira-style named role
  assignments shared across projects. Revisit once several projects share
  the same role shape and E4 presets stop being enough.
- **E6. Permission matrix per role** — P3, L, ⚑ schema. Toggleable
  capabilities replacing fixed tiers; biggest `can()` rework. Only if tiers
  chafe.
- **E8. Groups as role actors** — P3, M–L, ⚑ schema. Needs a groups concept;
  schemes (E5) can adopt group actors later.
- **E11. View-as-role preview** — P3, M. Impersonation-adjacent; audit
  logging + read-only semantics required. Defer until support load
  justifies.
- **F6. Per-watch notification level** — P3, M. Only if watch noise is
  reported.
- **D6. Team planner** — P3, M. Person×time workload calendar with
  overallocation highlighting.
- **G7. Deployment tracking** — P3, M. Deployment events (GitHub or G9)
  auto-transition releases; "deployed in v1.2" markers.
- **G8. Smart commits** — P3, M. `#comment`/`#time`/`#done` in commit
  messages; repo allowlists + caps + service-layer validation required.
  Sequence after G2/G3 trust exists.

## Deferred / explicitly not now

- **D9. Repo integration lite** — superseded by the Wave 7 integration items
  (G1–G6/G9 are the proper design).
- **F10. Smart watch suggestions** — P3. Revisit with B1 triage data.
- **C14. Suggested edits** — P3, L. Defer unless compliance-style use
  appears; drafts+publish cover solo editing.
- **Notion-style database blocks** — off-model for a Jira+wiki scope.
- **OpenProject portfolio/phase-gates, budgets/cost reporting, meetings,
  forums, placeholder users, external file-system integrations, BIM** —
  enterprise ceremony beyond this app's scale.
- **GitHub OAuth app installs, in-app PR review/diffs, two-way GitHub
  Issues mirroring, coding-agent delegation, repo browsing/code
  intelligence** — heavier than webhook-secret integrations at this scale.
- Roadmap non-goals still apply: public signup, dark mode, offline
  editing, AI chat assistant, native mobile apps, plugin marketplace.

---

_Sources: codebase audit of `develop` at `24d7bcd` (2026-12-11); Linear docs
(triage, cycles, inbox, insights, project updates, GitHub integration);
Atlassian Jira automation template library and best-practices guides; Plane
(self-hosted feature pages); OpenProject feature documentation (work
packages, Gantt scheduling, workflows, custom actions, baselines, project
templates, team planner, date alerts, roles & permissions);
Outline/Confluence/Notion wiki governance patterns. Roadmap Bulk A
(co-editing) remains in `docs/roadmap.md`._
