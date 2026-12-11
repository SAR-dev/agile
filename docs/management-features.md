# Management & wiki feature research — by wave

Research notes for making day-to-day management easier in this app, organised
**by delivery wave** so the sequence is executable: each wave only contains
items whose prerequisites are in earlier waves (or the same wave, ordered).
Item IDs (A1…, B1…, …) are stable references from the original research
Parts A–G: codebase audit (A), Linear/Jira/Plane management patterns (B),
wiki patterns (C), OpenProject planning rigour (D), per-project role
management (E), ticket watching (F), and dev-tool integrations (G).

Nothing here is committed scope. `docs/roadmap.md` still owns Bulk A
(real-time co-editing, spike-gated) and its explicit non-goals (public
signup, dark mode, offline editing, AI chat assistant, native mobile apps,
plugin marketplace) — ideas below respect those unless marked otherwise.

Effort: **S** days, **M** ~1 week, **L** multi-week.
Priority: **P0** correctness/trust, **P1** daily friction, **P2** power, **P3** later.

---

## Wave 1 — Trust & honesty (mostly S)

Fix surfaces that lie, complete documented behaviour, and remove traps.
No new concepts; everything here is prerequisites for later waves.

- **A1. Rebuild fabricated surfaces** — P0, S–M. Epics page (title-grouped,
  invented numbers, counts as points) and sprint-report "Scope changes"
  (first-3-issues relabelled) rebuilt on `sprint_issue_history` +
  category-based completion; fix completed-report undercount (rollover
  members lost by current-`sprintId` query) at the same time.
- **A3. Webhook secret lifecycle** — P0, S–M. Show-once secret at creation
  (copy button), rotate action, test ping, delivery retry. Receivers
  currently cannot verify `X-Agile-Signature` at all.
- **A2a. Honest list counts** — P0/P1, S. "Showing 50 of N" on board,
  backlog, issues list, epics, roadmap, reports, search (windows today
  truncate silently at 50/200). Server-side sort + pagination is A2b (Wave 3).
- **A8. Sprint-report honesty bundle** — P2, S each. Remove demo defaults
  (`Sprint 15`, fixed Dec 2026 dates) from the start-sprint dialog; burndown
  from `estimateAtAdd` snapshots (+ issue-count fallback for points-less
  teams); "carried over" tile counts this sprint's actual rollover.
- **A4. Create-dialog field parity** — P1, S. Status, due date, release,
  component, watchers at creation (API/service already accept them).
- **A6/F1. Auto-watch on mention + comment; F2. Add/remove other watchers** —
  P1, S / S–M. Make the documented watch behaviour real; maintainer picker
  - API for subscribing others, respecting restricted-project visibility.
- **G5. Create-branch button (clipboard)** — P2, S. Copies
  `git checkout -b <user>/<KEY>-<slug>`; zero credentials, independent of
  the Wave 3 integration core. Earliest dev-loop win available.
- **E1. Unify the two lead concepts** — P1, S–M. `projects.lead_id` vs
  `project_members` lead role diverge silently; make one authoritative
  (setting the lead upserts the row; displays read one source).
- **E2. Last-lead protection** — P1, S. Mirror last-owner guard for the
  final listed lead on restricted projects.
- **A15. Docs drift** — P2, S. `architecture.md`/`decisions.md`: per-project
  roles, roadmaps, service filenames, digest timezone, saved-filter storage.

## Wave 2 — Daily management loop (S–M)

Small-to-medium items that remove everyday friction using existing engines
(automations, notifications, velocity, views). No new infrastructure.

- **A11a. Automation due-scan dedupe** — P1, S. Last-fired per rule+issue;
  prerequisite for B5 recipes and D7 date alerts (daily re-fire spams).
- **B5. Automation recipe gallery** — P1, S–M. One-click starters (auto-assign
  to creator, stale-item nudge, epic-done cascade, subtask estimate rollup,
  due-soon notify) on the existing engine. Needs A11a for due-soon recipes.
- **A12a. Clone issue + restore from trash** — P1, S–M. Highest-frequency
  ticket flows; restore is the inverse of existing soft-delete. (Move to
  project is Wave 3 — number reallocation + field remapping.)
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
  notifications (needs A11a-style dedupe thinking) + `.ics` subscriptions
  for due dates/sprints.
- **D8. Attribute highlighting** — P2, S. Overdue/due-soon/unassigned/blocked
  highlighting in the issues table; cheap once A9 lands (Wave 3) but useful now.
- **D10a. CSV export** — P2, S. Issues/reports export (with B9). Import UI is Wave 4.
- **A14a. Search tolerance** — P2, S. Name-tolerant `status:`/`assignee:`
  resolution (today `status:"In Progress"` silently empties; assignee is
  exact full-name).
- **B10a. Go-to chords** — P2, S. `G` then H/D/E/S/R/N for
  home/dashboard/epics/sprints/roadmap/notifications (only B/I/W exist).
- **E3. Role-change audit + notify** — P1, S–M. Auditable surface +
  notification for project member add/remove/role-change (today: no trail).
- **E9. Bulk member management** — P2, S–M. Paste emails, add many with
  per-row results, copy team from another project.
- **F3. Watch from lists, in bulk** — P1, S. Row hover watch action +
  selection-bar bulk watch (issues list and backlog).
- **F8. Grouped watcher digest** — P2, S–M. Daily rollup for heavy watchers
  on the existing digest machinery.

## Wave 3 — Structural (M–L)

New subsystems and data-model changes. Ordered by dependency inside the wave.

- **B2. Realtime inbox (SSE) + priority inbox/snooze** — P1, M. One-way
  per-user SSE channel; bell subscribes instead of load-once. Then priority
  ordering (mentions/assignments first), snooze, archive/done, grouping.
  Foundation for B1's live triage queue and F9.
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
- **A10. Saved views capture everything** — P1, M. Full `IssueFilters` +
  sort/group/columns serialized; workspace-scope saved searches.
  Prerequisite for F9 saved-view alerts.
- **B1. Triage queue** — P1, M–L. Integration/API/non-member creations land
  in Triage; accept/decline/duplicate-merge/snooze (keyboard 1/2/3/H),
  optional required priority, rotating triage assignee. Rides on B2.
- **B3. Issue templates** — P1, M. Per project/type prefilled title,
  description, checklist, fields, subtask scaffolding; "use template" in
  create dialog, optional per-type default.
- **B4. Recurring issues** — P2, S–M. Schedule trigger on the automation
  engine creating from B3 templates (needs B3).
- **B11. Checklists on issues** — P2, M. Structured checklist items with
  rollup on cards/lists (acceptance criteria / definition-of-done),
  distinct from subtasks. Feeds B3 templates.
- **A12b. Move issue to another project** — P1, M. Number reallocation +
  field remapping (custom fields/labels are per-project). After A12a clone.
- **D2. Status transition rules per type** — P2, M. Legal transitions (+
  optional required fields per transition) enforced in `update()` like
  parent rules. Types already carry `parent_rule`; transitions sit beside it.
- **D3. Custom actions** — P2, M. Named one-click action sets on the issue
  (manual triggers over the automation action executor). Surface for B5 recipes.
- **D4. Baselines** — P2, M. Snapshot a filtered set, diff later
  ("what changed in scope since Monday"). Needs A1's honest history first.
- **D5. Project templates** — P2, M. Clone structure (fields, labels,
  components, spaces, release skeleton) for new projects. Fills A16 gap.
- **C1. Page owners + verification** — P1, M. Owner, verified-by/date,
  review-due date; badges in tree/search; review queue. Foundation for C2.
- **C2. Stale-content radar** — P1, S–M. 90+ day unviewed/unedited pages
  listed for space owners + nudges. Data exists (`page_daily_views`).
- **C3/F9. Watch page/space (generalized watchers)** — P1/P2, M. Extract the
  generic watcher shape (issue F1–F3 stay on current tables); page/space
  subscriptions notify on publish/edit/comment. Saved-view alerts become
  possible after A10.
- **E4→E5. Role presets, then reusable role schemes** — P2, S–M → M–L.
  Presets first (open/core-team/stakeholders); schemes (Jira-style named
  assignments shared across projects) once several projects share a shape.
- **E10. Request-access flow** — P2, M. Unlisted member requests a restricted
  project; lead approves in-app. Same intake-with-approval shape as B1.
- **F4. Watching views** — P2, S. Filter chip + saved view + home widget for
  watched-issue activity (needs A10 for saveable shape).
- **F5. Watch reasons** — P2, S. Record/show why each watcher watches
  (reporter/assignee/mentioned/commenter/manual); cheap hygiene.
- **G1. External-links model** — P2, M (foundation). Generic linked
  branches/PRs/MRs/commits/deployments storage + timeline rendering.
- **G2. Inbound webhook receiver** — P2, M (foundation). HMAC-verified
  `POST /api/integrations/{provider}`; normalized core, GitHub first,
  GitLab/Gitea/Forgejo adapters. Webhook secrets, no OAuth apps.
- **G3. Auto-link by issue key** — P2, S–M. Key in branch/PR title/body/
  commits links automatically (G1+G2).
- **G4. Development panel** — P2, S–M. Linked dev objects with state badges
  on the issue (Jira dev panel). Fed by G1+G2.
- **G6. PR automation presets** — P2, M. New triggers (`pr.opened/ready/
  merged/closed`, checks failed) → status/comment actions via the existing
  engine. Supersedes D9.
- **G9. Generic inbound webhook trigger** — P2, M. "Webhook received"
  automation trigger with payload conditions + external-id dedupe;
  per-workspace tokens, rate limits, payload caps. Multiplies G6/G10.
- **G11. Chat notification presets** — P2, S. One-click Slack/Discord/Teams
  incoming-webhook presets on existing outbound webhooks.
- **A11b. Automation structured pickers + run log** — P1, M / S–M.
  Condition/action pickers replacing raw JSON, dry-run, run-history UI.
  (Visual builder is Wave 4.)

## Wave 4 — Breadth (M)

Depends on Waves 1–3 foundations; several items only if demand shows.

- **B8. Views & layouts** — P2, M each. Calendar by due date (needs nothing
  new — due dates exist); inline cell editing in issues table (needs A5's
  server bulk/update paths); board card-field config + swimlanes by
  label/release/priority.
- **B9. Insights** — P2, M. Lead/cycle time, throughput, aging, WIP limits,
  workload by assignee (from `issue_events`); CSV export is D10a (Wave 2).
- **B7. Project status updates** — P2, M. Periodic health posts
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
- **B12. Intake form** — P3, M. Rate-limited request form → triage issue.
  Needs B1 (Wave 3); submission ≠ access.
- **A16. Onboarding** — P2, M total. Setup checklist on empty workspace;
  settings search across the 20+ settings pages. (Import UI is D10b below;
  instance-config UI stays env-driven by design.)
- **D1. Gantt-lite timeline** — P2, M–L. Start dates on issues first
  (prerequisite field), read-only timeline, then drag editing, then
  dependency-aware auto-scheduling from blocks links.
- **D6. Team planner** — P3, M. Person×time workload calendar with
  overallocation highlighting.
- **D10b. CSV import UI** — P2, M. Guided import over the existing CLI
  importer: field mapping + dry-run report.
- **G7. Deployment tracking** — P3, M. Deployment events (GitHub or G9)
  auto-transition releases; "deployed in v1.2" markers.
- **G8. Smart commits** — P3, M. `#comment`/`#time`/`#done` in commit
  messages; repo allowlists + caps + service-layer validation required.
  Sequence after G2/G3 trust exists.
- **G10. Error/incident intake** — P3, S–M. Sentry/PagerDuty-style alerts →
  triage issues deduped by fingerprint. Lands on G9 + B1.
- **G12. Email-to-issue** — P3, M–L. IMAP polling worker; only if mail
  intake is actually requested (G9 covers machine senders more cheaply).
- **A11c. Visual automation builder** — P1, L. Graphical condition/action
  editor on top of A11b's structured model + run log.
- **E6. Permission matrix per role** — P3, L. Toggleable capabilities
  replacing fixed tiers; biggest `can()` rework. Only if tiers chafe.
- **E7. Project guests** — P2, M. Non-workspace-member viewers scoped to
  listed projects. Only if stakeholder sharing is requested.
- **E8. Groups as role actors** — P3, M–L. Needs a groups concept;
  schemes (E5) can adopt group actors later.
- **E11. View-as-role preview** — P3, M. Impersonation-adjacent; audit
  logging + read-only semantics required. Defer until support load justifies.
- **F6. Per-watch notification level** — P3, M. Only if watch noise is reported.
- **F7. Temporary watches** — P3, S–M. Expiry column + cleanup.
- **F10. Smart watch suggestions** — P3, defer. Revisit with B1 triage data.

## Deferred / explicitly not now

- **D9. Repo integration lite** — superseded by Part G (Wave 3 items
  G1–G6/G9 are the proper design).
- **C12. Share links** — P3, M + security design pass required first;
  external viewers must never widen access beyond the page ACL snapshot.
- **C13. AI summarize/ask on pages** — P3, M. Reuses workspace AI plumbing
  when AI setup becomes common; optional hints only.
- **C14. Suggested edits** — P3, L. Defer unless compliance-style use
  appears; drafts+publish cover solo editing.
- **Notion-style database blocks** — off-model for a Jira+wiki scope.
- **OpenProject portfolio/phase-gates, budgets/cost reporting, meetings,
  forums, placeholder users, external file-system integrations, BIM** —
  enterprise ceremony beyond this app's scale (see Part D notes).
- **GitHub OAuth app installs, in-app PR review/diffs, two-way GitHub
  Issues mirroring, coding-agent delegation, repo browsing/code
  intelligence** — heavier than webhook-secret integrations at this scale
  (see Part G).
- Roadmap non-goals still apply: public signup, dark mode, offline
  editing, AI chat assistant, native mobile apps, plugin marketplace.

---

_Sources: codebase audit of `develop` (2026-12-11); Linear docs (triage,
cycles, inbox, insights, project updates, GitHub integration); Atlassian
Jira automation template library and best-practices guides; Plane
(self-hosted feature pages); OpenProject feature documentation (work
packages, Gantt scheduling, workflows, custom actions, baselines, project
templates, team planner, date alerts, roles & permissions);
Outline/Confluence/Notion wiki governance patterns. Roadmap Bulk A
(co-editing) remains in `docs/roadmap.md`._
