# Roadmap: closing the Jira/Confluence gaps, phase by phase

Everything on the original gap list has shipped. The appendix records what landed, phase by phase. Of the OpenProject-inspired additions approved below, workflow transition rules, enforced blocking, the interactive Gantt roadmap, the draw.io embed, GitHub/GitLab deepening and chat webhook presets have shipped; the calendar view has now shipped too; meetings have now shipped too; semantic search phase 1 remains, with the UI work for each staged in `/showcase` first. `Pending` below means the product feature is not built — every item's showcase demos are staged regardless.

## OpenProject-inspired additions (approved 2026-12-15)

Evaluated against OpenProject's feature set on 2026-12-15 (yes/no per item). Effort: **S** ≤ 1 day, **M** 2–3 days, **L** ~1 week, **XL** multi-week/spike. Priority: **P1** build first, **P2** next, **P3** when time allows. Status: **Shipped** (merged to `main`), **Pending**, **Deferred**.

| Feature                                                                            | Priority | Effort | Status   | Shape                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------------------------------------------------------------------------- | -------- | ------ | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Interactive Gantt roadmap (start dates, dependency arrows, drag-to-reschedule)     | P1       | L      | Shipped  | `issues.start_date` migration (0007, start≤due CHECK); roadmap is a timeline over epics/issues/releases using existing relations; dragging a bar shifts successors transactionally with per-issue optimistic markers (`lib/issues/reschedule.ts`). Shipped 2026-12-16. Foundation for the calendar below.                                                                                                                                                   |
| Enforced blocking                                                                  | P1       | S      | Shipped  | Refuse/hand-confirm transitions to Done-category statuses while blockers are open, inside the status-update path. Relations already exist. Shipped 2026-12-15: enforced in `lib/issues/update.ts` over `listOpenBlockers` (`lib/issues/blockers.ts`); project leads/workspace owners hand-confirm with `confirmBlocked` (`issue:overrideBlocked`), recorded on the `status_changed` event.                                                                  |
| Workflow transition rules (per-type transition matrix + required-field validators) | P1       | L      | Shipped  | Admin matrix over existing statuses/types, per issue type (the role dimension was descoped 2026-12-15 — see Explicitly not planned); enforced in the same status-update engine as enforced blocking, which is built into that engine rather than configured per edge.                                                                                                                                                                                       |
| draw.io embed (diagrams in wiki, descriptions, comments)                           | P1       | M–L    | Shipped  | `diagram` editor block storing only an attachment id; the diagram is a PNG/SVG attachment with embedded XML (inherits permissions, thumbnails, lightbox). Double-click opens the embed editor (postMessage, origin-checked against `DIAGRAMS_URL`, narrow CSP `frame-src` in `proxy.ts`); save uploads a new attachment and repoints the node. Exports render via `<img>` only. Shipped 2026-12-16 (comments exclude diagrams, mirroring other rich nodes). |
| Calendar view (month by start/due date)                                            | P2       | S–M    | Shipped  | Project calendar page (`/w/[ws]/p/[key]/calendar`) over the dates Gantt introduced: month grid with start-to-due spans clamped to the visible grid, category filter, URL-declared month (`?month=YYYY-MM`), chips open the issue; personal iCal feed already exists. Shipped 2026-12-16.                                                                                                                                                                    |
| GitHub/GitLab deepening (webhook auto-linking + dev activity on issues)            | P2       | L      | Shipped  | Signed webhook ingestion matching issue keys in branches/PRs/MRs/commits; status surfaced in the existing dev-links/activity surface. Shipped earlier as G2/G7 (`lib/integrations/`, Development panel); the Pending status was stale.                                                                                                                                                                                                                      |
| Chat webhook presets (Slack/Discord/Teams)                                         | P3       | S      | Shipped  | UI presets over generic webhooks; transport already works. Shipped earlier as G11 (`lib/webhooks/chat-presets.ts`, webhook settings tiles); the Pending status was stale.                                                                                                                                                                                                                                                                                   |
| Meetings (lightweight)                                                             | P3       | M      | Shipped  | Meeting records per project (`/w/[ws]/p/[key]/meetings`): agenda as a wiki page created in a chosen space, outcomes, attendees, and one-click action-item → issue creation in the project. No separate meetings module. Shipped 2026-12-16.                                                                                                                                                                                                                 |
| Semantic search, phase 1 (AI expansion over FTS)                                   | P3       | M      | Pending  | Query expansion + highlighting/summarization via the workspace AI provider over the existing `tsvector` search.                                                                                                                                                                                                                                                                                                                                             |
| Semantic search, phase 2 (vector embeddings)                                       | Deferred | XL     | Deferred | pgvector-backed embeddings over issues/wiki/comments; only if phase 1 proves insufficient.                                                                                                                                                                                                                                                                                                                                                                  |

## UI components: `/showcase` first

Per `docs/architecture.md`, UI changes start in the `/showcase` catalogue (`app/showcase/`) with demo data, before any route uses them. Each item below lists the demos for that item, in priority order, and the showcase file they belong in — all of them staged in `/showcase` by 2026-12-15. Where a planned component name was built inline inside its section rather than as a separate export, the planned name is still listed. Reused primitives (`MonthCalendar`, `TransitionMatrix`, `SecretReveal`, `EventLog`, `IssueChip`, `BlockedBadge`, the due-date picker) are named where they apply rather than rebuilt.

**Every showcase section must:**

- Add strings to both `messages/en.json` and `messages/ja.json`, and make sure the namespace is in `SHOWCASE_NAMESPACES`.
- Use the `Section` wrapper with a short `nav` label so the side nav stays readable.
- Declare a `group` (one of the nine ids in `app/showcase/groups.ts`) so the chip bar can filter the page: sections outside the active group render nothing, and the DOM-discovered nav and jump-to select scope themselves automatically.
- Pass the no-horizontal-overflow check at 390px and 1280px (see `e2e/showcase-overflow.spec.ts`; wide content scrolls inside its own container).

### P1

**Interactive Gantt roadmap** — new file `gantt-demos.tsx`

- `GanttTimeline`: scale header, today marker, grouped rows over epics, issues and releases.
- `GanttBar`: default, hover, dragging, resizing and progress states.
- `GanttDependencyArrow`: normal and violated links, drawn from existing relations.
- `GanttRowTree`: expandable left-hand list with expanded and collapsed groups.
- `GanttZoomControls`: day, week, month and quarter.
- `RescheduleConfirmDialog`: previews which successors shift when a bar is dragged.
- `StartDatePicker`: shown beside the existing due-date picker.
- Demo states: empty, loading skeleton, and a wide timeline scrolling inside its own container.

**Enforced blocking** — `shared-ui-demos-2.tsx`, next to the transition-condition section

- `BlockedTransitionDialog`: blocker list plus a hand-confirm override.
- Refused variant with no override, for roles that cannot override.

**Workflow transition rules** — extend the existing transition-matrix section

- `WorkflowMatrixEditor`: wraps `TransitionMatrix` and adds the per-type dimension.
- `TransitionRuleCell`: a single allow/deny cell.
- `RequiredFieldValidatorPicker`: chooses which fields a transition requires.
- `TransitionBlockedNotice`: inline error naming the missing required fields.

**draw.io embed** — `wiki-demos.tsx`, with the editor and panels sections

- `DiagramBlock`: thumbnail in wiki, description and comment contexts (reuses lightbox and attachments).
- `DiagramEditorFrame`: full-screen overlay with a loading state (mocked, no real iframe).
- `DiagramErrorState`: unconfigured or blocked origin.
- `DiagramInsertMenuItem`: slash-menu and toolbar entry.

### P2

**Calendar view** — extend the existing `MonthCalendar` demo

- `CalendarToolbar`: month navigation and filters.
- `CalendarIssueChip`: start-to-due span, built on `IssueChip`.
- `CalendarDayOverflowPopover`: the "+N more" popover.

**GitHub/GitLab deepening** — `issues-demos-extra.tsx`

- `DevActivityTimeline`: branch, PR/MR and commit entries (extends `dev-link-panel`).
- `PullRequestStatusBadge`: open, merged, checks failed.
- `GitIntegrationSettings`: webhook URL, secret reveal (`SecretReveal`) and delivery log (`EventLog`).

### P3

**Chat webhook presets** — `settings-demos.tsx`

- `WebhookPresetPicker`: Slack, Discord and Teams tiles.
- `PresetPayloadPreview`: sample message preview.

**Meetings** — `meetings-demos.tsx` (rendered by `wiki-demos-extra.tsx`)

- `MeetingList` and `MeetingCreateDialog`.
- `MeetingDetail`: agenda (embedded wiki page), outcomes and attendees.
- `ActionItemRow`: one-click "Create issue" action with a created state.

**Semantic search, phase 1** — `generic-demos.tsx`, beside the command-palette section

- `ExpandedQueryChips`: AI-expanded terms the user can remove.
- `SearchResultSnippet`: highlighted excerpts.
- `AiSearchSummaryCard`: loading and provider-not-configured states.

Semantic search phase 2 (vector embeddings) is deferred and needs no UI.

## Explicitly not planned

These are recorded here so they are not re-litigated per phase (see `docs/decisions.md`):

- **Public signup** — invite-only stays.
- **Dark mode** — light Warm Paper stays the only theme.
- **Offline editing** — the PWA stays online-only; offline work needs its own design.
- **Real-time co-editing** — wiki pages stay explicit-save with drafts and versions; no Yjs/WebSocket service.
- **AI chat assistant** — BYO AI drafting stays the only AI surface.
- **Native mobile apps** — the installable PWA is the mobile story.
- **Third-party plugin marketplace** — Phases 7–8 (API/webhooks) are the extension points.
- **Per-role transition matrix** — workflow transition rules are per issue type only (descoped 2026-12-15); role-based edge restrictions are not planned unless a concrete need appears.

## Appendix: shipped phases

This appendix is a record, not a plan. It keeps the original phase notes so you can see what shipped and which migrations and files each phase introduced.

_Shipped on the `roadmap` branch and merged to `main`; release tag recorded once cut._

- **Phase 0 — Quick wins and foundations.** Digest now sends at 08:00 in each user's timezone
  (hourly worker schedule + per-user due-hour filter). `/admin/audit` is a read-only viewer over
  `admin_audit` (system admins only, action filter). Issue-list saved filters are server-side
  per user+project (`saved_filters`) with one-time migration from `localStorage`.
- **Phase 4 — Time tracking.** `worklogs` table (soft-deleted), log/delete from the issue page
  with totals, activity events, author/owner delete rights.
- **Phase 9 — Wiki macro + embeds.** `issue` chip node (slash/toolbar insert via issue picker,
  live title/status in the published view, muted when missing) and `linkEmbed` cards from
  pasted bare URLs (server-side Open Graph fetch with DNS pinning and redirect revalidation).
- **Phase 10 — Wiki permissions + extras.** Per-page restrictions (`inherit_space_access` +
  `page_permissions` grants, space admins manage, owners bypass) enforced across page reads,
  tree, recents, backlinks, search, attachments and AI summarize; page reactions; daily view
  counters shown to editors; print view at `…/print`; two additional built-in templates seeded
  (How-to guide, Release notes) alongside the originals from migration 0004.
- **Phase 12 — SSO (OIDC).** Optional single-provider sign-in (`OIDC_*` env): authorization-code
  flow with JWKS-verified ID tokens, JIT provisioning with no memberships, account linking from
  Account → Security, TOTP pending sessions preserved, system-admin grants stay CLI-only.
- **Phase 1 — Custom statuses.** Workspace `statuses` rows (`key`, `category`, color token,
  rank) replace the fixed enum; board columns are dynamic, completion/reporting bucket by
  category, and owners manage statuses at `/w/[ws]/settings/statuses` (migrations 0022–0023).
- **Phase 2 — Issue types + custom fields.** Workspace `issue_types` with `parent_rule`
  (`none | epic_child | subtask | any`) replace the fixed enum — `validateParent` and the
  `issues_validate_parent` trigger read the rule, never magic keys (migrations 0024–0026);
  owners manage types at `/w/[ws]/settings/types`. Per-project custom fields
  (`project_fields` + EAV `issue_field_values`, kinds text/number/select/user/date/checkbox,
  kind immutable) are validated on create/update, edited in the issue fields column and the
  create dialog, and managed from project settings. Follow-ups not in this phase: custom-field
  columns in the issues list/backlog, and mapping Jira custom fields to definitions on import
  (the importer maps types to rows).
- **Phase 3 — Releases, components, roadmap.** `project_releases` (planned → active → released,
  archived from anywhere; start/release dates) and `project_components` (optional lead), managed
  from project settings (migrations 0027–0028). Issues carry nullable `release_id`/`component_id`,
  edited in the fields column, with Release/Component columns, filter chips, and grouping on the
  issues list. The project Roadmap page plots release bars on a timeline (with a today marker)
  plus epic child progress; editing stays on the settings lists.
- **Phase 5 — Advanced search.** `listIssues` executes one resolved filter model in SQL
  (category/open-only, sprint state, labels, parent, priorities, blocked-only, due windows,
  custom-field equality, unassigned); the issues list drives it from URL params (chips and the
  text box are links/debounced replaces, sorting/grouping stay client-side), and the board
  shares the model's client predicate (`lib/issues/filter-model.ts`). JQL-lite
  (`lib/search/query.ts`, pure parser) powers the search page and palette: `key:`, `assignee:`
  (`me` or name), `status:`, `category:`, `label:`, `sprint:`, `type:`, `release:`,
  `component:`, `parent:`, `due:`, `field_<key>:` — unknown keys fall back to full text, and
  nothing builds SQL from raw text. Saved views gained a `shared` flag (migration 0029):
  workspace members see shared views, only the creator can share/unshare/delete.
- **Phase 6 — Reporting and dashboards.** Velocity (completed points per finished sprint from
  `sprint_issue_history`) and cumulative flow (issues per status category per day over 30 days,
  derived from `status_changed` event payloads, legacy keys mapped) chart on the project sprints
  page (`lib/reports/`, no new tables). The workspace dashboard (`/w/[ws]/dashboard`, sidebar
  item) is a fixed widget grid: My open issues, active sprint progress, recent activity, and
  saved views (deep-linked through the Phase 5 chip→params mapping). Epic/release progress
  continues to live on the roadmap page from Phase 3.
- **Phase 7 — REST API v1 + API tokens.** `api_tokens` (hashed at rest, shown once, scoped to
  one workspace; migration 0030), managed by owners at `/w/[ws]/settings/tokens` with immediate,
  audited revocation. Bearer auth builds a workspace-confined `Ctx`; `read`/`write` scopes are
  enforced inside `can()` (system-admin bypass confined to the token's workspace), rate-limited
  300/min per token. Routes under `/api/v1/workspaces/{ws}/…`: projects, issues CRUD + status
  transitions, sprints (create/start/complete), search (full-text + JQL-lite), wiki spaces/pages
  read, and token admin. `/api/v1/openapi.json` is generated from the route Zod schemas; usage
  documented in `docs/runbook.md`. API-token auth received its pre-production security review on
  2026-12-13; the outcome and accepted residual risks are recorded in `docs/decisions.md`.
- **Phase 8 — Webhooks and automations.** `webhook_subscriptions` + `webhook_deliveries`
  (migrations 0031–0032): owners manage endpoints/events at `/w/[ws]/settings/webhooks`; one
  post-commit emit helper (`lib/webhooks/emit.ts`) records deliveries for issue
  created/updated/status-changed, comment added, sprint completed, and page published, and the
  worker's `webhook.deliver` job posts them with HMAC-SHA256 signatures, SSRF-guarded URLs
  (no redirects, private targets need `AI_ALLOW_PRIVATE_NETWORK`), and bounded backoff retries
  (5 attempts). `automation_rules` (trigger + JSON conditions/actions) run in the service layer
  through the same validation path as UI writes — triggers issue created/status changed/
  assigned, plus a daily due-date scan job (worker → `/api/jobs/automation-due`); actions set
  status/fields (incl. custom), assign, comment as the rule owner, or call a webhook.
  Automation writes never re-trigger rules (depth guard). Managed at
  `/w/[ws]/settings/automations`.
- **Phase 11 — Per-project roles.** `project_members` (`lead | member | viewer`, migration 0033)
  with opt-in restriction: projects with no rows keep legacy all-members access; once rows exist,
  only listed users (workspace owners are implicit leads) keep access, and restricted projects
  are hidden (lists, search, notifications, dashboard activity) rather than merely forbidden.
  `can()` resolves effective project roles from context-loaded caches (`loadCtxForUser`), and the
  project-scoped services (issues lookup, sprints, labels, fields/releases/components, project
  settings) now assert with `projectId` — viewers read-only, leads administer the project,
  members work as before. Managed from project settings → Project members. API tokens inherit
  the same checks.
- **OpenProject additions — enforced blocking, status reconciliation (2026-12-15).**
  Moving an issue into a Done-category status is refused while its `blocks` relations
  point at issues that are neither done nor deleted; the refusal (`status: blocked_by_open_issues`)
  names only blockers in projects the caller can view, while the refusal itself counts every
  open blocker. Project leads and workspace owners may hand-confirm past them
  (`confirmBlocked` on issue update / status transition / REST API, gated by the
  `issue:overrideBlocked` action in `can()` — write-scoped API tokens included), and the
  override is recorded on the `status_changed` event (`blockedOverride`, visible `blockerKeys`).
  Enforced in the shared `lib/issues/update.ts` path, so the issue page dialog, board drag,
  bulk update, automations and REST API all refuse identically; only the issue page offers
  the override dialog. No migration. Same pass: GitHub/GitLab deepening and chat webhook
  presets were already shipped (G2/G7, G11) and are now marked as such above; the workflow
  transition matrix is per issue type only (role dimension descoped).
- **OpenProject additions — interactive Gantt roadmap + draw.io embed (2026-12-16).**
  Gantt: `issues.start_date` (migration 0007, partial index, `issues_start_on_or_before_due`
  CHECK; the rule is also judged on merged values in create/update). The project roadmap page
  is a timeline over releases, epics (with derived spans) and dated issues, with `blocks`
  dependency arrows (red when violated), zoom levels and a today marker. Dragging or
  edge-resizing a bar previews the transitive successor shifts and confirms through
  `rescheduleIssue` (`lib/issues/reschedule.ts`), which recomputes successors server-side and
  writes the moved issue plus every shifted successor in one transaction under per-issue
  `updatedAt` markers. Start dates are editable in the issue fields column and the create
  dialog (including its per-project draft) and exposed via the REST API. Draw.io: a `diagram`
  TipTap node storing only an attachment reference (validated in `lib/editor/validate-content.ts`);
  the diagram itself is an SVG attachment with embedded draw.io XML. The embed overlay
  (`components/issues/diagram-editor-frame.tsx`, pure protocol helpers in
  `lib/editor/diagram-protocol.ts`) origin-checks every postMessage against `DIAGRAMS_URL`
  (runtime-configured via `/api/diagrams/config`; CSP `frame-src` in `proxy.ts` allows exactly
  that origin) and validates exports before they become file bytes — rendering is `<img>` only.
  Insert is available in the wiki editor and issue descriptions (toolbar + slash menu);
  comments deliberately exclude diagram nodes, matching panels/issue chips/link embeds.

- **OpenProject additions — calendar view (2026-12-16).** Project calendar at
  `/w/[ws]/p/[key]/calendar`: issues placed by start date (falling back to due date) through
  due date, expanded and clamped to the visible month grid (`lib/projects/calendar-model.ts`,
  promoted from the showcase demo). Month and status-category filter live in the URL
  (`?month=YYYY-MM&category=…`); chips open the issue, crowded days use the shared
  `MonthCalendar` overflow popover, and narrow screens get its agenda list. Sidebar gains a
  Calendar item next to Roadmap. Undated issues are excluded (same 200-issue loading cap as
  the roadmap timeline).

- **OpenProject additions — meetings (2026-12-16).** Lightweight meeting records per project
  (`meetings`, `meeting_attendees`, `meeting_action_items`; migration 0008): creating a meeting
  also creates its agenda as a real wiki page in a chosen space (with an Agenda/Notes
  skeleton published as v1), attendees are workspace members, outcomes are editable text on the
  meeting, and each action item converts to an issue in the meeting's project in one click
  (idempotent; stamped with the new issue). Agenda links respect wiki page access — a meeting
  in a restricted space shows no agenda to members who cannot view that page. Meetings are
  exposed read-only through the mock fixture API; mutations are server actions only.
  Follow-up fixes (2026-12-16): action-item conversion locks the item row across issue
  creation so concurrent double-submits stamp exactly one issue; `meetings.updated_at` is
  maintained by trigger (migration 0009); meeting creation is atomic after the agenda page
  (page archived on failure); agenda page title and the untouched skeleton date line follow
  meeting renames/reschedules; skeleton headings localize by creator locale; the detail page
  edits title/date/attendees; restricted vs missing agendas are distinguished, with agenda
  recreation for missing ones; attendees re-validate membership on read; the list splits
  upcoming/past and the create dialog defaults the date to today.

  Second follow-up pass (2026-12-16, no migration): the detail page pins the meeting to the
  project in the URL (`getMeeting(..., { projectKey })`, a mismatch is a 404 rather than one
  project's meeting under another project's breadcrumb and edit rights); `updateMeeting` takes an
  optional `expectedUpdatedAt` save marker compared under a row lock (a stale save is a
  `ConflictError`, the editor keeps its text), attendee edits apply as a difference and still
  move the marker; `createMeeting` rolls back its agenda page only for failures before the meeting
  committed (a failing read-back no longer archives a live agenda); `recreateAgendaPage` relinks
  only while the meeting still points at the missing agenda, so racing recreations cannot fork
  it; open action items can be edited and deleted (converted ones are kept as the record of
  their issue); the list resolves agenda access in one batch (one lookup per space, checks in
  parallel) instead of two sequential round trips per meeting; the detail page warns before
  leaving with unsaved edits.

  Third follow-up pass (2026-12-16, no migration): action-item conversion is atomic with issue
  creation (`createWithin(tx, ...)` in `lib/issues/create.ts` inserts the issue inside the
  caller's transaction; `finishCreate` runs the subtasks, read-back and automations after the
  commit), so a failed stamp can no longer leave an unlinked issue or a duplicate on retry;
  `create()` itself is unchanged for every other caller. Service errors are catalog keys under
  `errors.meetings.*` (en and ja) instead of English-only strings. The list is paged with a
  keyset cursor on `(meeting_date, created_at, id)`, with the upcoming/past split and the order
  done in the database (`listMeetings(..., { scope, today, limit, cursor })`, 25 per page, "Load
  more" in the UI; the cursor pins the first page's "today"). `updateMeeting` returns
  `agendaSynced`, and the detail page tells the user when the agenda page did not follow a
  rename/reschedule. `createMeeting` takes an injectable read-back so the failed-read-back path
  is tested. The agenda skeleton no longer has an Outcomes heading: the meeting's own outcomes
  field is the single place outcomes live (existing agenda pages keep whatever they have). Every
  meeting write goes through one `assertCanEditMeeting` check (still `issue:edit`, behaviour
  unchanged) so a future archive/reschedule rule lands in one place. The detail client and the
  list have component tests (conflict toast, sync warning, unsaved-changes guard, paging), and
  the e2e spec covers item edit/delete and the leave guard. Still open: meeting delete/archive
  and action-item reordering (need approval/a migration), and who may reschedule or archive
  (product decision).
- **Meetings improvements B–I (2026-12-16, migration 0010).** Calendar and
  personal iCal feed now include meetings (attended-only in the feed; a Meetings toggle on the
  project calendar, timed events render as instants). Search and the command palette return
  meeting hits (title/outcomes/action-item labels, project-restricted, archived excluded) and a
  `meeting.created` webhook exists. Issues created from action items show a "From meeting" link
  back (`IssueDetail.meeting`). Action items gained assignee/due date (carried onto the created
  issue; an ineligible assignee converts unassigned with a warning) and fractional-rank reorder
  (drag buttons + keyboard-friendly move up/down). Meetings gained optional start time/duration,
  location, https-only video link and kind (standup/planning/retro/review/other), with
  `meeting_date` derived from the start instant in the creator's zone. Attendees are notified on
  invite and reschedule, with a deduped day-of/hour-before reminder from the hourly
  `meeting.reminders` worker job. Meetings can be soft-archived/restored (creator, project lead
  or workspace owner) and archived meetings leave every list, feed, search and reminder query.
  Rich-text outcomes and recurring meetings (idea J) were explicitly not implemented.
