# Project Navigation & Overview: Phased Plan

Repo: `SAR-dev/agile`, branch `develop`, commit `e2b9789`.
Basis: static read of routes, nav definitions (`components/shell/nav-items.ts`, `shell-nav.ts`) and page data loading. The app was not run.

## Goal

Make the path from login to useful project work short and obvious. Today a user needs about 6 steps to reach a project, lands on a Board that may be empty, and has no single place to see sprint health, personal work and items needing attention.

## Current State

**Login flow**

1. Login with emailed code.
2. `/` redirects to `/w` (workspace picker). System admins go to `/admin`.
3. Pick workspace, land on Home (`/w/[ws]`).
4. Rail, Projects (`/w/[ws]/projects`).
5. Click project. `/p/KEY` has no page and redirects to `/p/KEY/board`.

No auto-skip for a single workspace. Nothing remembers the last workspace or project.

**Project sidebar (11 flat items):** Board, Backlog, Issues, Triage, Epics, Sprints, Roadmap, Calendar, Meetings, Baselines, Project settings.

**Problems**

1. No project home. The Board is the first screen and says little when no sprint is active.
2. Daily work and admin pages share one flat list (Board next to Baselines).
3. Burndown exists only for completed sprints. Active sprints show only a progress bar. Reports accepts `?project=KEY`, but nothing in the project links to it.
4. Triage is always in the sidebar, even when disabled for the project (page shows an info alert).
5. Releases, components and members live only in Project settings, yet Roadmap and Issues filters depend on them.
6. Projects and wiki are not linked. `db/schema/wiki.ts` has no project reference; meeting agenda pages are the only bridge.
7. Home and Dashboard overlap (my open issues, active sprints).
8. Projects list "Last updated" column shows `project.createdAt`. It is mislabeled.

## Target Experience (Aiko on Monday morning)

| Goal                    | Today                                                     | After                                                                    |
| ----------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------ |
| Open her project        | Code, picker, Home, Projects, ENG, Board (about 6 steps)  | Code, straight to ENG Overview (1 step)                                  |
| What do I do first?     | Scan Home across projects, or filter Board by "my issues" | "My work in ENG" on Overview, ordered by priority, blocked items flagged |
| Is the sprint on track? | Board progress bar only                                   | Active-sprint burndown, days left, committed vs velocity                 |
| Anything to triage?     | Open Triage, visible even when disabled                   | Count badge, shown only when enabled                                     |
| What ships next?        | Roadmap, or dig into Project settings                     | Next release with progress on Overview; Releases page lists the rest     |
| Where are the docs?     | Leave project, go to Wiki, guess the space                | Docs item (Phase 3)                                                      |

## Target Sidebar

Grouped navigation. New items are marked (new).

- **Overview** (new)
- **Work:** Board, Backlog, Issues, Triage (only when enabled, with count), Epics
- **Planning:** Sprints, Roadmap, Releases (new), Calendar, Meetings
- **Insights:** Reports (new), Baselines
- **Docs** (new, Phase 3)
- **Project settings**

Plus a project switcher at the top of the sidebar (starred and recent projects).

---

## Phase 1: Navigation cleanup (low-medium risk, one small schema change)

**Objective:** Fix the obvious friction using mostly what already exists. The only schema change is a per-user "last workspace / last project" record (decision D3, approved).

**Tasks**

- [x] Group the project sidebar into Work / Planning / Insights in `components/shell/nav-items.ts` and `shell-nav.ts`.
- [x] Show Triage only when triage is enabled for the project; add an open-item count badge.
- [x] Move Baselines under Insights.
- [x] Add a project-level link to workspace Reports with `?project=KEY`.
- [x] Fix the Projects list "Last updated" column (`app/w/[ws]/projects/page.tsx`): rename to "Created" or feed it the real last-activity date.
- [x] Store the last workspace and last project per user in the database (small migration: nullable `last_workspace_id` and `last_project_id` on the user settings record, or a settings row if one exists). Update on project/workspace entry; use it on the login redirect.
- [x] Auto-skip the workspace picker (`/w`) when the user has exactly one workspace, going to its Home or the remembered project.
- [x] Add every new string to `messages/en.json` and `messages/ja.json` together.

**Acceptance criteria**

- Sidebar renders three labelled groups on desktop and in `mobile-nav.tsx`.
- Triage is absent when disabled and shows a count when enabled.
- A returning user lands in their last project without passing through the picker, on any device.
- A user with one workspace never sees the picker.
- The migration is additive and nullable; existing users are unaffected until they visit a project.
- The Projects list column label matches the data it shows.
- `biome ci`, `tsc` and relevant tests pass.

**Risks:** Redirect memory must not leak a project the user can no longer access. Check access with `can()` before redirecting and fall back to `/w`. A stale or deleted workspace/project id must also fall back cleanly. The migration was approved under `CLAUDE.md` rule 9 (see Decisions).

---

## Phase 2: Project Overview, switcher, Releases, active-sprint burndown (medium risk, small settings addition)

**Objective:** Give each project a real home and answer "what now / are we on track" in one screen.

**Tasks**

- [x] Add `/p/[key]/page.tsx` as Overview, replacing the redirect to `/board`.
- [x] Overview sections:
  - Sprint card: goal, days left, burndown, committed vs velocity.
  - My work in this project, ordered by priority, blocked flagged.
  - Needs attention: triage count, blocked issues, unassigned issues.
  - Next release with progress.
  - Upcoming meetings.
  - Recent project activity.
- [x] Reuse existing services:
  - `getActiveSprint`, `getRecentVelocityAverage`
  - `sprintBurndown` (exists, currently used only for completed sprints)
  - `listIssues` with `assigneeId` and blocked filters
  - `countIssues` with `inTriage`
  - `listReleases`, `listMeetings`
  - `getDashboardData` filtered by project (for activity)
- [ ] Add project-scoped Reports page (`getAnalytics` already takes `projectKey`). Move or link velocity and cumulative flow from Sprints. — deferred: the project sidebar and Overview link to the existing workspace Reports with `?project=KEY`; a second reports route would duplicate the page.
- [x] Add Releases page: list with state, dates, done/total issues, link to filtered Issues. Needs a small per-release count query.
- [x] Add project switcher at the top of the sidebar (starred and recent projects).
- [x] Landing preference: Overview is the default landing (D2). Add a user setting "open Board instead" so board-first users keep their habit; store it next to the Phase 1 per-user record.
- [x] Shortcut `G O` for Overview (confirm it is unused first).
- [x] Empty states for projects with no active sprint, no release, no meetings.
- [x] Tests (unit plus e2e) and `en`/`ja` strings.

**Acceptance criteria**

- `/p/KEY` renders Overview; no redirect.
- Burndown shows for an active sprint.
- Overview data respects workspace scoping and `can()`.
- Overview loads without N+1 queries (load sections in parallel, stream with Suspense).
- A user with the "open Board" preference lands on Board.

**Risks:** Overview is a heavy page. Budget its queries and use the existing skeleton patterns (`shell-skeleton.tsx`). The sidebar must still render while the page loads (matches the existing no-sidebar-while-loading concern in this repo).

---

## Phase 3: Docs link and Home/Dashboard merge (schema change, approved)

**Objective:** Connect projects to wiki spaces and remove duplicated landing pages.

**Decision:** `CLAUDE.md` rule 9 requires approval for schema design changes. Approved (D1): a nullable `spaces.project_id` FK to projects. A space links to one project; a join table was considered and rejected as heavier than needed.

**Tasks**

- [x] Add nullable `spaces.project_id` and migration (`drizzle.config.ts`, `migrate.js`).
- [x] Docs item in the project sidebar listing linked spaces; "link a space" action in Project settings.
- [x] Show recent project docs on Overview.
- [x] Merge Home and Dashboard into one page: keep the cross-project assigned/watching/mentions/recent/starred content, fold in sprint progress and saved views.
- [x] Redirect the retired route; update the user guide.

**Acceptance criteria**

- A space can be linked to at most the projects the editor can access; links are workspace-scoped.
- Existing spaces keep working with a null project.
- No duplicated "my open issues" or "active sprints" blocks remain.

**Risks:** Schema change and data migration; Home/Dashboard merge changes a page users know.

---

## Cross-cutting rules (all phases)

- Every new string goes into `messages/en.json` and `messages/ja.json` together.
- Access goes through `can()` with workspace scoping.
- UI uses design tokens only.
- Each phase must pass `biome ci`, `tsc` and the relevant tests before merge.
- Work on the current branch (`develop`); no separate phase branch.

## Summary

| Phase | Change                                                                                                                                                | Schema                                            | Risk        |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ----------- |
| 1     | Grouped sidebar, conditional Triage with count, Baselines under Insights, Reports link, column fix, last workspace/project per user, picker auto-skip | Small: per-user last workspace/project (nullable) | Low-Medium  |
| 2     | Overview, project switcher, Releases, Reports, active-sprint burndown, "open Board instead" setting                                                   | Small: one user setting                           | Medium      |
| 3     | Docs link, Home/Dashboard merge                                                                                                                       | `spaces.project_id` (nullable FK)                 | Medium-High |

## Decisions (confirmed 2026-12-19)

| #   | Question                                 | Decision                                                    |
| --- | ---------------------------------------- | ----------------------------------------------------------- |
| D1  | Link wiki spaces to projects?            | Yes: nullable `spaces.project_id` (Phase 3)                 |
| D2  | Default landing                          | Overview; Board is an opt-in user setting                   |
| D3  | Where to remember last workspace/project | Per user, in the database (follows the user across devices) |
| D4  | Single-workspace picker                  | Auto-skip, included in Phase 1                              |

Schema changes in all three phases are covered by the approvals above (`CLAUDE.md` rule 9). No further open questions; adding any new dependency or destructive step still needs a fresh ask.

## Suggested order of work

1. Phase 1: grouped sidebar and Triage badge first (no data changes), then the migration, redirect memory and picker skip.
2. Phase 2: starting with the Overview skeleton and sprint card, then Releases and Reports.
3. Phase 3 once Phases 1 and 2 are in.
