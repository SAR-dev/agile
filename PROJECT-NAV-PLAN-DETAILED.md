# Project Navigation & Overview: Detailed Implementation Plan

Companion to `PROJECT-NAV-PLAN.md` (the phased summary). This document turns each phase into
concrete, code-grounded tasks: exact files, functions to reuse, migration shape, tests and commit
order. Decisions D1–D4 from the summary carry over unchanged.

Researched against the working tree on 2026-12-18 (no app run; static read plus the graphify graph
in `graphify-out/`).

## Verified current state

Facts checked in the code, so the plan builds on what actually exists:

- `app/w/[ws]/p/[key]/page.tsx` is an 11-line redirect to `/board` (`instant = false`).
- `components/shell/shell-nav.ts` maps project URLs to sections. Any unknown `/p/KEY/...` subpath
  falls back to `"board"`, and `/p/KEY` itself has no section. `PROJECT_SECTIONS` in
  `components/shell/nav-items.ts` is the single list that decides the project sidebar and the
  Projects rail active state.
- The project sidebar is built by `sidebarFor()` in `nav-items.ts` as a flat `SidebarItem[]`:
  Board, Backlog, Issues, Triage, Epics, Sprints, Roadmap, Calendar, Meetings, Baselines,
  Project settings. `SidebarItem` has no grouping or badge concept today.
- The shell (`components/shell/workspace-shell.tsx`) is a client component that survives
  navigation. It derives `section`, `projectKey` etc. from `usePathname()`, and loads the STARRED
  section through `starredNavAction` (`app/actions/projects.ts:363`) after first paint.
- `mobile-nav.tsx` is a horizontal strip shown under `md`; it renders the same items with icons.
- Triage is always in the sidebar. `projects.triageEnabled` (default `false`,
  `db/schema/projects.ts:40`) is only read by the triage page, which shows an info alert when off
  (`app/w/[ws]/p/[key]/triage/page.tsx:42`). `countIssues(ctx, ws, key, { inTriage: true })`
  already gives the open-triage count.
- `user_settings` (`db/schema/identity.ts:46`) is keyed by `userId` and already holds per-user
  preferences (timezone, locale, email digest, feed token). It is the natural home for D3.
- Sign-in landing is decided by the sync `defaultHomePath(isSystemAdmin)` in
  `lib/auth/redirect.ts:33`, called from `app/api/auth/verify-code/route.ts` and
  `app/api/auth/magic/route.ts`, and echoed to the client forms (`app/login/code/code-form.tsx`,
  `app/auth/magic/[token]/magic-redirect.tsx`).
- `app/page.tsx` sends signed-in non-admins to `/w`; `app/w/page.tsx` always renders the picker.
- `app/w/[ws]/reports/page.tsx` already accepts `?project=KEY` (plus type, assignee, date range)
  and `getAnalytics()` already takes `projectKey`. Nothing in the project links to it.
- Releases already exist in `lib/projects/releases.ts` (`listReleases`, `createRelease`,
  `updateRelease`) and the mock API serves `/workspaces/:slug/projects/:key/releases`. There is
  no project page for them and the mock is already ahead of the UI here.
- `sprintBurndown()` (`lib/sprints/burndown.ts`) already handles an active sprint: days after
  today carry `actual: null`, so it works for a running sprint, not only a completed one. It is
  used only by the sprint report page today.
- `getActiveSprint`, `listActiveForWorkspace`, `getRecentVelocityAverage`
  (`lib/reports/velocity.ts`), `getDashboardData` (`lib/reports/dashboard.ts`), `listMeetings`
  (`lib/meetings/read.ts`) all exist and are reusable from an Overview page.
- The Projects table's "Last updated" column renders `project.createdAt`
  (`app/w/[ws]/projects/page.tsx:49`), i.e. the label is wrong, exactly as the summary says.
- Existing tests that will be touched: `tests/shell/nav-items.test.ts`, `tests/shell/shell-nav.test.ts`,
  `tests/auth/routes.test.ts`, `tests/preferences/parity.test.ts` (en/ja key parity),
  `e2e/auth-session.spec.ts`, `e2e/triage.spec.ts`, `e2e/dashboard.spec.ts`.

## Decisions taken in this detailed plan

Beyond D1–D4, these are the implementation choices this plan makes. They are reversible but
should be followed for consistency.

1. **Nav grouping is data, not markup.** `SidebarItem` gains `group?: ProjectNavGroup`
   (`"work" | "planning" | "insights" | "docs"`) and `badge?: number`. Rendering (headers in the
   desktop sidebar, dividers in the mobile strip) lives in `app-shell.tsx` / `mobile-nav.tsx`.
2. **Project badges come from one server action.** `projectNavAction({ ws, projectKey })` returns
   `{ triageEnabled, triageCount, spaces? }` and is called by the shell when `projectKey`
   changes, mirroring `starredNavAction`. Results are cached per project in a module-level `Map`
   so client-side navigation back into a project is instant. On error the sidebar falls back to
   the safe default (no badge, Triage hidden only if the action says disabled).
3. **No foreign keys for the last-visited columns.** `db/schema/workspaces.ts` already imports
   `users` from `identity.ts`; adding `references(() => workspaces.id)` inside `identity.ts`
   would create a circular module import. Store plain `uuid` columns and validate on read
   (the resolver already has to tolerate stale ids). This is the same "validate in the service"
   approach used elsewhere for cross-plane ids.
4. **Remembered project is scoped to the remembered workspace.** A `last_project_id` from a
   different workspace than `last_workspace_id` is ignored, so switching workspaces never drops
   the user into an unrelated project.
5. **The last-visited write is a conditional no-op update.** One `UPDATE ... WHERE user_id = $1
   AND last_workspace_id IS DISTINCT FROM $2` per shell load, not a read-then-write.
6. **The project memory is recorded by a thin project layout.** A new
   `app/w/[ws]/p/[key]/layout.tsx` records the visit and renders `children`; it adds no shell or
   suspense of its own.
7. **The "open Board instead" preference (Phase 2) is per user, stored on `user_settings`**, and
   edited in `/account/profile` next to timezone/language (it follows the user, like D3), not in
   project settings.
8. **Phase 3 keeps Home and retires Dashboard.** Home is the rail destination and already holds
   the cross-project content; `/w/[ws]/dashboard` redirects to `/w/[ws]` and its tests/docs move
   with it.

---

## Phase 1: Navigation cleanup

**Status: implemented 2026-12-18** (grouped sidebar, conditional Triage with badge, Reports link,
column rename, last-visited memory, picker skip). Work directly on the current branch
(`develop`) — no separate phase branch or PR. Suggested commits below in order; the first three
need no migration.

### 1.1 Group the project sidebar

**Files:** `components/shell/nav-items.ts`, `components/shell/app-shell.tsx`,
`components/shell/mobile-nav.tsx`, `messages/en.json`, `messages/ja.json`.

- Add `export type ProjectNavGroup = "work" | "planning" | "insights" | "docs";` and
  `group?: ProjectNavGroup`, `badge?: number` to `SidebarItem`.
- In `sidebarFor()`'s project branch, order and group:
  - `overview` (Phase 2; can be added now as a placeholder only if the page exists — otherwise
    leave it out of Phase 1 to avoid a dead link),
  - **Work:** Board, Backlog, Issues, Triage (conditional, 1.2), Epics,
  - **Planning:** Sprints, Roadmap, Calendar, Meetings,
  - **Insights:** Reports (1.4), Baselines,
  - Project settings stays ungrouped at the bottom.
- `Sidebar` renders a small uppercase group label when `item.group` changes
  (`nav.groupWork`, `nav.groupPlanning`, `nav.groupInsights`). Below `xl` (the 52px icon strip)
  render a divider instead of a label. `MobileNav` renders a vertical divider + short label chip
  between groups; keep the strip scrollable.
- Keep `PROJECT_SECTIONS` as the source of truth; grouping only affects presentation.

**Tests:** extend `tests/shell/nav-items.test.ts` to assert group order, that every project item
has a group, and that en/ja keys exist (the existing test already loads both catalogs).

**Acceptance:** three labelled groups on desktop, dividers/labels in the mobile strip, no item
lost, `tests/shell/nav-items.test.ts` green.

### 1.2 Triage only when enabled, with an open count

**Files:** `app/actions/projects.ts` (new action), `lib/projects/schemas.ts` (zod input),
`components/shell/workspace-shell.tsx`, `components/shell/nav-items.ts`,
`app/w/[ws]/p/[key]/triage/page.tsx` (nothing to remove there; the alert stays for deep links),
`messages/en.json`, `messages/ja.json`.

- `projectNavAction(input)`:
  - parse `{ ws, projectKey }`, `requireCtx()`,
  - `workspaceService.getBySlugScoped(ctx, ws)`,
  - `projectService.getScoped(ctx, workspace.id, projectKey)` (this already applies `can()`),
  - `countIssues(ctx, workspace.id, project.key, { inTriage: true })`,
  - return `{ triageEnabled: project.triageEnabled, triageCount }`; a disabled project returns
    count 0 without the count query.
- `WorkspaceShell`: `projectNav` state + `useEffect` keyed on `projectKey`; cache by
  `${ws}:${projectKey}` in a module-level `Map`. Pass `triage` into `sidebarFor()`.
- `sidebarFor()` input gains `triage?: { enabled: boolean; count: number }`. When
  `projectKey` is set and `triage.enabled === false`, omit the Triage item; when enabled, set
  `badge: triage.count` (render nothing at 0).
- Badge rendering: a `text-[10px]` pill in `Sidebar`, a compact count in `MobileNav`.

**Tests:** unit test for the action's scoping (existing project action tests pattern), e2e update
in `e2e/triage.spec.ts`: disabled project → no Triage tab; enabled with 2 items → badge shows 2.

**Acceptance:** Triage absent when disabled, badge matches the queue count, deep link still shows
the info alert.

### 1.3 Baselines under Insights

**Files:** `components/shell/nav-items.ts`.

- Assign `group: "insights"` (order: Reports, Baselines). No behavior change.

### 1.4 Project-level Reports link

**Files:** `components/shell/nav-items.ts`, `messages/en.json`, `messages/ja.json`.

- Add the Insights item `{ id: "reports", label: t("reports"), href: `${base}/reports?project=${projectKey}`, icon: BarChart3 }`.
- Note: `sectionFromPath("/w/x/reports")` returns `"reports"`, so the project sidebar is replaced
  by the workspace sidebar on that page. That is accepted: the `?project=` filter keeps the
  context and the user can go back through the rail. Do not try to keep the project sidebar on
  the workspace reports route in this phase.

### 1.5 Projects list column

**Files:** `app/w/[ws]/projects/page.tsx`, `app/w/[ws]/projects/projects-client.tsx`,
`messages/en.json`, `messages/ja.json`.

- Simplest correct fix: rename the column key/value to "Created" (`projects.createdColumn`),
  keep `createdAt`. If a real last-activity date is wanted later, it needs a `max(issues.updated_at)`
  aggregate per project; not part of Phase 1.

### 1.6 Migration: last workspace / last project

**Files:** `db/schema/identity.ts`, generated `db/migrations/0013_*.sql` +
`db/migrations/meta/*`, `db/handwritten-migrations.json` only if the generator needs it.

```ts
// user_settings
lastWorkspaceId: uuid("last_workspace_id"),
lastProjectId: uuid("last_project_id"),
```

- Run `pnpm drizzle-kit generate`, review the SQL (additive, nullable, no defaults) and commit it
  with the schema change. Do not hand-edit an applied migration.
- Nullable columns mean existing rows and every test factory keep working unchanged.

### 1.7 Last-visited service and redirect memory

**Files:** new `lib/navigation/last-visited.ts`, `app/w/[ws]/layout.tsx`,
new `app/w/[ws]/p/[key]/layout.tsx`, `app/api/auth/verify-code/route.ts`,
`app/api/auth/magic/route.ts`, `app/page.tsx`, `app/w/page.tsx`, `lib/auth/redirect.ts`.

Service API (workspace-scoped, `can()`-checked, no client ids trusted):

```ts
rememberWorkspace(userId: string, workspaceId: string): Promise<void>
rememberProject(userId: string, workspaceId: string, projectId: string): Promise<void>
rememberedPath(ctx: Ctx): Promise<string | null>   // background task, never throws
homePathForUser(userId: string, systemRole: SystemRole): Promise<string>
```

- `rememberedPath(ctx)`:
  1. read `{ lastWorkspaceId, lastProjectId }` from `user_settings`;
  2. if `lastProjectId`: join project + workspace, require `project.workspaceId === lastWorkspaceId`,
     `can(ctx, "project:view", { workspaceId, projectId })` and a live (non-archived) workspace →
     `/w/${slug}/p/${key}`;
  3. else if `lastWorkspaceId`: require membership and a non-archived workspace → `/w/${slug}`;
  4. else `null`.
     Every failed check returns `null`; no error leaks an inaccessible id.
- `homePathForUser`: system admins keep `/admin` (existing tests and behavior); otherwise
  `loadCtxForUser(userId)` (already exported from `lib/permissions/ctx.ts`) → `rememberedPath(ctx)`
  ?? `/w`.
- Write points:
  - `app/w/[ws]/layout.tsx` after the workspace resolves: `rememberWorkspace` (fire-and-forget,
    but awaited so the `UPDATE` cannot outlive the request is also fine; prefer `void` with a
    `.catch(() => undefined)`).
  - `app/w/[ws]/p/[key]/layout.tsx`: resolve params, `getCtx()` (cached), scoped project lookup,
    `rememberProject`, then `{children}`.
- Read points: the two auth routes use `await homePathForUser(...)`; `app/page.tsx` sends a
  signed-in non-admin to `rememberedPath(ctx) ?? "/w"`; `app/w/page.tsx` redirects when the user
  has exactly one workspace (1.8). `defaultHomePath` stays as the documented fallback.
- Keep `next` targets winning over the remembered path (the forms already do `next ?? homePath`).

**Tests:** new `tests/navigation/last-visited.test.ts` (real test DB):

- remembers and resolves a project;
- stale project id → falls back to the workspace;
- project in another workspace → ignored;
- restricted project without membership → falls back;
- archived workspace / removed membership → `/w`;
- admin → `/admin`.
  Update `tests/auth/routes.test.ts` expectations (a user with history now gets their project path
  instead of `/w`) and `e2e/auth-session.spec.ts` if it asserts the redirect.

### 1.8 Auto-skip the workspace picker

**Files:** `app/w/page.tsx` (and the redirect logic from 1.7).

- If `ctx` and `workspaces.length === 1`: `redirect(rememberedPath(ctx) ?? `/w/${workspaces[0].slug}`)`.
  The remembered path itself re-checks that the workspace is still accessible.
- Signed-out visitors and multi-workspace users keep the picker unchanged.
- Decision: this applies to system admins with one workspace too (D4 says the picker is never
  shown); `/admin` stays reachable from the rail and `app/page.tsx`.

### 1.9 Strings

Add to `nav` (en and ja together): `groupWork`, `groupPlanning`, `groupInsights`, any triage
badge aria label (e.g. `triageCount`), and the renamed projects column. Run
`tests/preferences/parity.test.ts`.

### 1.10 Docs and mock surface

- `docs/user-guide.md`: returning users land in their last project; single-workspace users skip
  the picker.
- `docs/architecture.md`: one paragraph for the last-visited service.
- Mock API: no new endpoint in Phase 1, so no `lib/mock/*` change. State that explicitly in the
  PR description.

### Phase 1 commit order

1. `feat(shell): group project sidebar navigation` (1.1, 1.3, tests)
2. `feat(shell): show triage only when enabled with open count` (1.2)
3. `feat(shell): link project to workspace reports` (1.4) + column rename (1.5)
4. `feat(auth): remember last workspace and project` (1.6–1.8, migration + tests)
5. `docs: last-visited navigation` (1.10)

---

## Phase 2: Project Overview, switcher, Releases, active-sprint burndown

**Status: implemented 2026-12-18** except the project-scoped Reports route (the Overview and sidebar
link to the existing workspace Reports with `?project=KEY`). Work directly on the current branch
after Phase 1. Medium risk.

### 2.1 Overview route and section

- `components/shell/shell-nav.ts`: add `"overview"` to `FrameSection`; in `sectionFromPath`,
  `/p/KEY` (no third segment) → `"overview"`. Keep the existing fallback for unknown subpaths.
- `components/shell/nav-items.ts`: add `"overview"` to `PROJECT_SECTIONS`; first item
  `Overview` (`LayoutDashboard` or `Gauge`; check `better-icons` first and `lucide` for an unused
  match), group `work`, href `/p/KEY`.
- `app/w/[ws]/p/[key]/page.tsx`: render the Overview instead of redirecting. Keep
  `instant = false`.
- Redirect to board when the user preference says so (2.5).

### 2.2 Overview sections and their data

New `app/w/[ws]/p/[key]/overview/*` server components (or one page with Suspense-wrapped
sections). Load in parallel, never serially:

| Section                                                       | Source                                                                                                                        |
| ------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Sprint card: goal, days left, burndown, committed vs velocity | `getActiveSprint`, `sprintBurndown(ctx, ws, key, sprint.id, locale)`, `getRecentVelocityAverage`, `daysUntil` from `lib/time` |
| My work in this project, by priority, blocked flagged         | `listIssues(ctx, ws, key, { assigneeId: ctx.userId, openOnly: true })` + the existing priority order                          |
| Needs attention                                               | `countIssues(..., { inTriage: true })`, blocked/unassigned counts via `countIssues` filters                                   |
| Next release with progress                                    | `listReleases` + new per-release counts (2.3)                                                                                 |
| Upcoming meetings                                             | `listMeetings(ctx, ws, ...)` filtered by project and future dates                                                             |
| Recent activity                                               | `getDashboardData(ctx, ws)` filtered by project, or issue events scoped to the project if a project filter is added           |

- Reuse `components/board/burndown-chart.tsx` (through `lazy-charts.tsx`) for the sprint card.
- Empty states for no active sprint, no release, no meetings.
- Budget: each section is one query group; wrap sections in `Suspense` with
  `shell-skeleton.tsx`-style placeholders so the sidebar always paints first.
- `getDashboardData` is workspace-wide today; add an optional `projectKey` parameter rather than
  loading the whole workspace and filtering in memory.

### 2.3 Releases page

- New `app/w/[ws]/p/[key]/releases/page.tsx` + section mapping `"releases"` + sidebar item
  (Planning group). List `ReleaseView` with state, dates and done/total issues, linking to
  `/issues?release=<id>` (the Issues page already builds filters from releases).
- `lib/projects/releases.ts`: add `releaseIssueCounts(ctx, ws, key)` returning
  `Map<releaseId, { total: number; done: number }>` with one grouped query joining `issues` on
  `releaseId` and status category. No N+1.
- Project settings keeps management (create/update); the new page links to it for edits.
- Mock API already serves releases; only update it if the new page adds a new endpoint.

### 2.4 Project switcher

- Extend `starredNavAction` (or add `projectSwitcherAction`) to return every visible project with
  `{ key, name, starred, icon }`. The sidebar title becomes a dropdown (client component) listing
  starred first, then the rest; the current project is marked. "Recent" means the user's last
  visited project (from `user_settings`) until a real recents list exists; note that limit in the
  UI copy/docs rather than adding a recents table in this phase.
- Point starred/switcher hrefs at `/w/WS/p/KEY` (not `/board`) so the landing preference applies.

### 2.5 Landing preference

- `db/schema/enums.ts`: `projectLanding` enum `("overview", "board")`; `user_settings.projectLanding`
  with default `"overview"`; migration `0014_*`.
- `app/w/[ws]/p/[key]/page.tsx` reads the setting (one cheap select) and redirects to `/board`
  only when it is `"board"`.
- UI: a select in `/account/profile` (Preferences), server action with `requireCtx()` and a
  `user_settings` upsert; en/ja strings.
- Existing links to `/p/KEY` now honor the preference everywhere.

### 2.6 Shortcut `G O`

- Check `lib/shortcuts.ts` (and the command palette) for an existing `G` sequence before adding
  it; add `G O → /p/KEY` only if unused. Extend `tests/shortcuts.test.ts`.

### 2.7 Tests, docs, mock

- Unit: overview loaders (project scoping, empty states), `releaseIssueCounts`, landing preference.
- e2e: new `e2e/project-overview.spec.ts` (sections render, board preference redirects, switcher
  navigates), update `e2e/dashboard.spec.ts` only if Phase 3 changes it.
- `docs/user-guide.md` + `docs/architecture.md`; en/ja together.
- Mock: if Overview/Releases pages only consume existing endpoints, no change. If a new endpoint is
  added, update `lib/mock/types.ts`, `lib/mock/data/*`, `lib/mock/api.ts`, the mock route path list,
  README and `tests/mock-api.test.ts` in the same PR.

---

## Phase 3: Docs link and Home/Dashboard merge

**Status: implemented 2026-12-18** (spaces.project_id + Docs group + linked-space settings, Overview
recent docs, dashboard folded into Home with a redirect). Work directly on the current branch after
Phase 2. Highest risk (schema + a familiar page changes).

### 3.1 `spaces.project_id`

- `db/schema/wiki.ts`: nullable `projectId: uuid("project_id")` on `spaces` (D1). Add the FK with
  `onDelete: "set null"` if the projects schema can be imported without a cycle (check
  `db/schema/projects.ts` imports first; if not, plain uuid + service validation, same reasoning
  as decision 3).
- Generate migration `0015_*`; existing spaces keep `NULL` and keep working.
- Index `spaces_project_idx` on `project_id` for the Docs lookup.

### 3.2 Docs surface

- Extend `projectNavAction` to return linked spaces `{ id, key, name }` (one small query).
- Sidebar Docs group lists linked spaces under the project; hidden when none.
- Project settings: "Linked wiki spaces" section with link/unlink actions. Authorization:
  `can(ctx, "project:update", { workspaceId, projectId })` AND the caller must be able to access the
  space (same rule `listSpaces` uses). Workspace-scoped validation on both ids.
- Overview: recent docs from linked spaces (pages ordered by `updatedAt`, 3–5 rows).
- Mock: add `project_id` to the mock space shape only if the mock exposes spaces with project
  links; fixtures stay scoped by workspace.

### 3.3 Home/Dashboard merge

- Keep `/w/[ws]` (Home) and fold in the dashboard's sprint progress and saved views; keep the
  existing assigned/watching/mentions/recent/starred blocks from `app/w/[ws]/page.tsx`.
- `/w/[ws]/dashboard` becomes a redirect to `/w/[ws]`; remove the sidebar Dashboard item and map
  the section for active state (`sectionFromPath` may keep returning `"dashboard"` for the
  redirect, but the rail should highlight Home).
- Update `e2e/dashboard.spec.ts`, `docs/user-guide.md`, and any mock dashboard endpoint if the
  shape changes.

### 3.4 Tests

- Migration test: a space with `project_id = NULL` still lists and opens.
- Permission tests: linking requires project update + space access; unlink is workspace-scoped.
- e2e: docs appear in the project sidebar; dashboard URL redirects.

---

## Cross-cutting checklist (every phase)

- [ ] New strings in `messages/en.json` and `messages/ja.json` together
      (`tests/preferences/parity.test.ts`).
- [ ] Every query workspace-scoped and authorized with `can()`; never trust client ids.
- [ ] Design tokens only; `design-system` rules for new UI; `better-icons` search before adding an icon.
- [ ] `pnpm biome ci .`, `pnpm tsc --noEmit`, `pnpm vitest run`, relevant `pnpm e2e`.
- [ ] Mock API decision made explicitly in the PR (updated or "not needed").
- [ ] Docs updated when behavior changes (`docs/user-guide.md`, `docs/architecture.md`).
- [ ] After structural changes, `graphify update .` to keep `graphify-out/` current.
- [ ] Commit on the current branch (`develop`); no separate phase branch.

## Risks and mitigations

| Risk                                                | Mitigation                                                                                                 |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Redirect memory leaks an inaccessible project       | Resolver checks membership, live workspace and `can("project:view")`; unit tests for each fallback         |
| Circular schema imports from FKs on `user_settings` | Plain uuid columns, validated on read (decision 3)                                                         |
| Triage item flickers while the badge action loads   | Per-project in-memory cache; brief absence only on first visit                                             |
| Overview becomes a slow, N+1 page                   | Parallel loads per section, Suspense per section, a per-release grouped count query                        |
| New `p/[key]/layout.tsx` changes loading behavior   | Thin layout: record visit, render children; no suspense or shell                                           |
| Home/Dashboard merge surprises users                | Redirect the retired route, keep the Home URL, update the guide and e2e                                    |
| Reports link loses project context                  | Accepted for Phase 1: `?project=` keeps the filter; revisit a project-scoped reports route later if needed |
