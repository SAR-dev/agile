# Roadmap: closing the Jira/Confluence gaps, phase by phase

This plan covers the known gaps versus Jira (issues/projects) and Confluence (wiki),
found by comparing the shipped feature set (`docs/user-guide.md`) against those products.
It is sequenced by dependency: each phase only relies on earlier ones, and every phase is
shippable on its own. Sizes are rough (S = days, M = 1–2 weeks, L = several weeks for one
developer) and assume the conventions in `docs/decisions.md` stay in force.

Rules for every phase:

- **Workspace scoping and `can()` are never bypassed.** New tables are workspace-owned and
  every query joins through the workspace from the session context (`lib/permissions/can.ts`).
- **Migrations are forward-only** (Drizzle-generated; hand-written SQL only for extensions,
  triggers, indexes). Destructive steps land one release after the dual-write that precedes them.
- **AuthZ tests per action** (unauthenticated, cross-workspace, member, owner, invalid input),
  plus e2e for each user-visible flow (see the `testing` skill).
- **Update `docs/decisions.md` in the same commit** when a phase changes a recorded decision
  (marked per phase below), and move shipped phases to the appendix at the bottom.

## Phase 0 — Quick wins and foundations (S)

Small, independent items that unblock later phases or close known nits:

- **Digest timezone.** The notification settings expose a timezone that delivery ignores
  (`docs/user-guide.md`). Schedule the daily digest (`worker.js` → `/api/jobs/digest`) per user
  timezone instead of fixed 08:00 UTC: store the offset on the user/notification settings and
  bucket due users hourly. No schema change beyond reusing the existing setting.
- **Admin audit viewer.** `admin_audit` already records privileged actions but has no UI.
  Add a read-only `/admin` section (system admins only): table views are already the admin
  pattern. Completes the "full audit" decision with a visible surface; log export stays out.
- **Server-side saved views.** Replace browser-local saved filters with a `saved_filters` table
  (`workspace_id`, `user_id`, nullable `project_id`, `name`, `query` jsonb, timestamps).
  The issues list writes/reads it; existing `localStorage` filters migrate on first load and are
  then ignored. This is the foundation for Phase 6 (advanced search) and Phase 7 (dashboards).

Out of scope: sharing views with other members (Phase 6 decides sharing rules).

## Phase 1 — Custom statuses (L)

The fixed `todo / in_progress / done` enum (`db/schema/enums.ts`) is the single most
constraining choice: board columns, sprint completion, filters, reports and the palette all
assume it. Replace it with workspace-level statuses that carry a **category**.

- New table `statuses`: `workspace_id`, `key` (stable slug), `name`, `category`
  (`todo | doing | done`), `color_token`, `position` (fractional rank), `archived_at`.
  Per-workspace (not per-project) in v1; per-project workflows stay out.
- `issues.status_id` replaces the enum via backfill: seed one workspace's three defaults
  (`To do`, `In progress`, `Done`) and map existing rows. Dual-write for one release, then drop
  the enum column.
- Board: columns are rendered from statuses ordered by `position`; a column's category drives
  drop behaviour. Sprint completion, burndown and reports bucket by **category**, never by key,
  so "done" means `category = done`.
- Settings UI (owners): rename, recolor (Warm Paper tokens only), reorder, archive a status.
  Archiving is blocked while issues use it (reassign first). Guardrails: at least one status per
  category must exist and stay unarchived.
- Transition rules (guards/validators per transition) are **not** in this phase.

Decision change: "fixed three statuses" is not in `decisions.md` explicitly, but the board's
three columns are product surface; record the category model in `decisions.md` when shipping.

## Phase 2 — Issue configuration: types and custom fields (L)

Depends on Phase 1 only insofar as both reshape the issue core; do them sequentially.

- **Custom fields** (the larger half): `project_fields` (`project_id`, `key`, `label`, `kind`
  in `text | number | select | user | date | checkbox`, `required`, `options` jsonb for select,
  `position`, `archived_at`) and `issue_field_values` (`issue_id`, `field_id`, `value` jsonb,
  unique per pair). Values are validated against the field definition in
  `lib/issues/validate.ts`; rendered in the fields column, create dialog, issues-list columns,
  and backlog rows. Built-in fields stay columns.
- **Configurable issue types**: move the five hardcoded types into a `issue_types` table
  (per workspace: `key`, `name`, `icon/color token`, `parent_rule`:
  `none | epic | issue | subtask-capable`). Epics/subtasks keep their semantics by rule flag, not
  by magic key names — `validateParent` reads the rule instead of comparing literals.
- Importers (`lib/import`) map Jira custom fields to definitions on first import (text/number/
  select only; unsupported kinds import as text with a warning).

Out of scope: field configurations/screens per type, cascading selects, field behaviour rules.

## Phase 3 — Releases, components and roadmap (M)

- `project_releases` (`project_id`, `name`, `state` planned/active/released/archived,
  `start_date`, `release_date`) and `project_components` (`project_id`, `name`, `lead_id`).
  Issues gain nullable `release_id` and `component_id` FKs, shown in the fields column and
  list filters.
- **Roadmap page** per project: releases as timeline bars (start → release date) plus epic
  progress (done/total by category, from Phase 1). Read-only in v1; editing happens on the
  releases settings list.

Out of scope: cross-project roadmap, dependencies-as-Gantt (Phase 5 covers worklogs, not charts).

## Phase 4 — Time tracking (M)

- `worklogs` (`issue_id`, `user_id`, `minutes`, `started_on` date, `comment`, timestamps),
  soft-deletable like comments. Issues show spent time (sum) next to the estimate; the estimate
  stays points-only in v1 (no hourly estimates — the custom-field `number` kind from Phase 2 can
  carry hours if a team wants it).
- Log-time dialog on the issue page (timer is out of scope), per-user totals on the issue
  activity tab. No timesheet approval workflow.

## Phase 5 — Advanced search (M)

Builds on Phase 0 saved views and Phase 2 custom fields.

- **Structured filters move server-side**: `listIssues` filters grow to match the saved-view
  query model (status category, sprint state, labels, assignee, parent/epic, due-date windows,
  custom-field equality). The issues list, board quick filters and palette share one filter
  execution path in `lib/issues/read-model.ts`.
- **Query text syntax** ("JQL-lite") for the search page and palette:
  `key:DEMO-42 assignee:me status:done category:doing label:urgent sprint:active type:bug
  field_<key>:<value> | words…`. Unknown keys fall back to full-text. Parse in
  `lib/search/query.ts` (pure, unit-tested); never build SQL from raw text — parse to the same
  filter model first.
- Saved views gain optional sharing within the workspace (owner + `shared` flag) in this phase.

Out of scope: full JQL (functions like `currentUser()`, ordering clauses beyond rank).

## Phase 6 — Reporting and dashboards (M)

- **Velocity**: completed points per finished sprint from `sprint_issue_history` (already
  recorded) — bar chart on the sprints page.
- **Cumulative flow**: issues per status category over time, derived from `issue_events`
  `status_changed` payloads (already recorded). No new tables.
- **Epic and release progress** come from Phases 1/3 data.
- **Dashboard page** per workspace: widget grid (My open issues, sprint progress, recent
  activity, saved views from Phase 5). Widgets are fixed server components, not configurable
  gadgets.

## Phase 7 — Public REST API and API tokens (L)

- `api_tokens` (`workspace_id`, `name`, `token_hash`, `scopes` text[], `created_by`,
  `last_used_at`, `revoked_at`). Tokens are shown once, hashed at rest, and scoped to one
  workspace. Revocation is immediate and audited.
- Route handlers under `app/api/v1/…` (issues CRUD + transitions, projects, sprints, search,
  wiki spaces/pages read). Auth runs beside the session cookie: a bearer token builds a
  workspace-scoped `Ctx` whose scopes are enforced inside `can()` checks (`read` vs `write`).
  Rate limiting reuses `rateLimitGuard()` keyed by token id.
- Ship an OpenAPI document at `/api/v1/openapi.json` generated from the Zod schemas that already
  guard the actions, plus a short usage section in `docs/runbook.md`.

Decision change: "route handlers are for auth/files/health" in `decisions.md` gains the v1 API.

## Phase 8 — Webhooks and automations (M–L)

- **Webhooks**: `webhook_subscriptions` (workspace admin UI: URL, event list, secret).
  Delivery via a pg-boss queue (`webhook.deliver`) with bounded retries/backoff, HMAC-SHA256
  signature header, and a delivery log (status, attempts) visible to owners. Events emitted from
  the service layer after commit (issue created/updated/status-changed, comment added, sprint
  completed, page published) — one emit helper, no per-action plumbing.
- **Automations-lite**: `automation_rules` (`trigger`, `conditions` jsonb, `actions` jsonb,
  `enabled`, workspace-scoped). v1 triggers: issue created, status changed, assigned, due-date
  approaching (daily job). v1 actions: set field (incl. custom fields), assign, add comment as
  the rule owner, transition status, call webhook. Rules evaluate against the same validation
  path as UI writes.

Out of scope: a visual rule builder (JSON-backed form fields only), cross-workspace rules,
scheduled reports.

## Phase 9 — Wiki: issue macro and embeds (M)

Reverses the recorded omission of an issue-chip node (backlinks currently come from link marks
parsed server-side).

- New TipTap node `issueEmbed` (`attrs: { projectKey, number }`) in the shared extension list,
  validator allowlist and sanitizer. Rendered in `.wiki-prose` as a live card (key, title,
  status lozenge) using data the page view-data already loads for related issues; a deleted or
  inaccessible issue renders as a muted placeholder, never an error.
- Insert via slash menu and toolbar: search issues (reuse the palette/linkable search), pick one.
- Embeds: image attachments already render inline; add a **link embed** card for pasted URLs
  (server-side fetch with the existing SSRF guards — private-network blocking rules apply).
  No oEmbed providers in v1; title/description/images come from Open Graph tags.

Decision change: update the "one editor, one prose style" entry — the node list grows, which is
fine, but the earlier "no issue-chip node" posture is superseded.

## Phase 10 — Wiki: page permissions and extras (M)

- **Page restrictions**: `page_permissions` (`page_id`, `user_id`, `access` view/edit) plus
  `pages.inherit_space_access` (default true). When inheritance is off, the page ACL replaces
  space access for that page. `can()` gains a page resource check; tree and read-model queries
  must filter restricted pages (join + predicate — watch the bounded-window limits).
  UI: page actions menu → "Restrict access".
- **Reactions and views**: emoji reactions on pages (reuse the comment-reaction shape under a
  page target), and a `page_views` counter (one row per page per day-bucket, no per-user
  tracking) shown in the page header meta for editors.
- **Export/print**: print stylesheet for the published view + a `/print` route; PDF via the
  browser's print-to-PDF (no server renderer in v1).
- **Built-in templates**: seed a small library (meeting notes, how-to, decision log, release
  notes) as system templates distinct from user templates.

## Phase 11 — Per-project roles (L)

- `project_members` (`project_id`, `user_id`, `role`: `lead | member | viewer`). Workspace
  owners keep implicit lead everywhere; plain members without a row see all projects as members
  (current behaviour) until a lead restricts a project by adding rows with `restrict` semantics:
  once a project has any rows, non-listed members lose access. This opt-in avoids a migration
  cliff for existing workspaces.
- `can()` learns project-scoped resources; services that today assert workspace-level actions
  (`issue:create`, board/backlog/sprint writes) switch to project checks. This is the widest
  refactor in the plan — do it after Phase 7 so API tokens inherit the same checks.

Decision change: supersedes "per-project roles were deferred" and softens "all members see all
projects".

## Phase 12 — SSO via OIDC (M–L)

- Instance-level provider configured by env (`OIDC_ISSUER_URL`, `OIDC_CLIENT_ID`,
  `OIDC_CLIENT_SECRET`, `OIDC_ALLOWED_DOMAINS` optional). Standard authorization-code flow with
  `state`/`nonce`; route handlers under `app/api/auth/oidc/…` alongside the existing paths.
- **Invite-only still holds**: a first OIDC sign-in creates the user with zero memberships;
  workspace access still requires an invite or membership row. Linking to an existing
  passwordless account happens only from a signed-in session (Account → Security), matched on
  email, and never merges two user ids silently.
- No group→role mapping in v1 (system-admin grants stay CLI-only per `decisions.md`); SAML and
  SCIM are explicitly not planned unless a deployment demands them.

## Phase 13 — Real-time co-editing (XL, spike first)

The largest item. Start with a time-boxed spike behind an env flag, not a big-bang migration.

- Yjs documents per wiki page served by a Hocuspocus-style WebSocket service added to
  `docker/docker-compose.yml` (new public path through Caddy; updates `decisions.md`'s
  one-entry-point rule). Document state persists in Postgres; **Publish** snapshots the Yjs doc
  to TipTap JSON and creates a version through the existing publish path, so versions, diff,
  restore and conflict semantics survive.
- Presence (cursors/selections) in v1; issue descriptions stay explicit-save (the shared
  `IssueView` draft model is unchanged). `localStorage` wiki drafts are replaced by the shared
  doc for pages opened in co-editing mode.
- Gate: spike must prove (a) Caddy WS routing + auth handshake with the session cookie,
  (b) permission checks on join (page ACL from Phase 10), (c) snapshot fidelity for panels/
  tables/embeds, before any production rollout.

## Explicitly not planned

Recorded here so they are not re-litigated per phase (see `docs/decisions.md`):

- **Public signup** — invite-only stays.
- **Dark mode** — light Warm Paper stays the only theme.
- **Offline editing** — the PWA stays online-only; offline work needs its own design.
- **AI chat assistant** — BYO AI drafting stays the only AI surface.
- **Native mobile apps** — the installable PWA is the mobile story.
- **Third-party plugin marketplace** — Phases 7–8 (API/webhooks) are the extension points.

## Sequencing at a glance

| Phase | Theme                         | Size | Depends on                  |
| ----- | ----------------------------- | ---- | --------------------------- |
| 0     | Quick wins + saved views      | S    | —                           |
| 1     | Custom statuses               | L    | —                           |
| 2     | Types + custom fields         | L    | 1 (sequenced, not coupled)  |
| 3     | Releases, components, roadmap | M    | 1                           |
| 4     | Time tracking                 | M    | —                           |
| 5     | Advanced search               | M    | 0, 2                        |
| 6     | Reporting + dashboards        | M    | 1, 3, 5                     |
| 7     | REST API + tokens             | L    | 1, 2                        |
| 8     | Webhooks + automations        | M–L  | 7                           |
| 9     | Wiki macro + embeds           | M    | —                           |
| 10    | Wiki permissions + extras     | M    | —                           |
| 11    | Per-project roles             | L    | 7                           |
| 12    | SSO (OIDC)                    | M–L  | —                           |
| 13    | Real-time co-editing          | XL   | 9, 10 (spike gates rollout) |

Phases 9, 10 and 12 are wiki/identity tracks and can run in parallel with the issue-core track
(1–8) in any order relative to it.

## Bulk execution plan

Phases group into four bulks. Bulk A is genuinely parallel work (disjoint modules); Bulks B
and C are sequential chains packaged as single milestones; Bulk D is last and spike-gated.

### Bulk A — independent phases, any order, safe in parallel (S–M each)

| Phase                               | Why it fits                                                                            |
| ----------------------------------- | -------------------------------------------------------------------------------------- |
| 0 — Quick wins + saved views        | No prerequisites; saved views are a Phase 5 prerequisite, so doing it early only helps |
| 4 — Time tracking                   | New table + issue-page dialog; touches nothing the other bulk-A phases touch           |
| 9 — Wiki issue macro + embeds       | Wiki track; editor nodes only, no issue-core changes                                   |
| 10 — Wiki page permissions + extras | Wiki track; ACL joins in wiki read paths only                                          |
| 12 — SSO (OIDC)                     | Identity track; auth route handlers only, invite-only invariant unchanged              |

### Bulk B — issue core, strictly sequential (1 → 2 → 3 → 5 → 6)

1. **Custom statuses** first: board columns, sprint completion and reports all key off the
   category model it introduces.
2. **Types + custom fields** immediately after: not technically coupled to Phase 1, but both
   rewrite `lib/issues/*`, the board and the filters — sequencing avoids file-level conflicts.
3. **Releases/components/roadmap**, then **advanced search** (needs saved views from Phase 0
   and custom fields from Phase 2), then **reporting/dashboards** (needs 1 + 3 + 5).

### Bulk C — platform, strictly sequential (7 → 8 → 11)

REST API + tokens first (later phases expose/consume it), then webhooks + automations on top of
the token/event plumbing, then per-project roles so API tokens inherit the project checks.

### Bulk D — real-time co-editing (13, spike-gated)

Only after Bulk A's wiki phases (9, 10) ship: the spike needs the macro node in the shared
extension list and page ACLs to authorize socket joins.

Parallelism note: the wiki track (9, 10) and identity track (12) share no files with the
issue-core track, so Bulk A items can run alongside Bulk B/C chains; within a chain, order is
not optional.

## Appendix: shipped phases

_Shipped on the `roadmap` branch; release tag recorded once cut._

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
  documented in `docs/runbook.md`. Note: API-token auth is new attack surface — flag for manual
  security review before production tokens are issued.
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
