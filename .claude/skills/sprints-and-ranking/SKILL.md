---

name: sprints-and-ranking
description: Sprint lifecycle and backlog ranking rules for the lightweight Jira + wiki project. Use this skill for any sprint CRUD or state change, backlog page work, moving issues between sprint and backlog, fractional rank ordering, sprint completion/rollover, sprint_issue_history, sprint summaries or burndown.
---

# Sprints and Ranking

Source of truth: `docs/project-plan.md` section 6 (Phase 8) and section 5 (schema). The schema is
already built (`db/schema/sprints.ts`, migration 0002 partial unique index). Phase 8 replaces the
mocked sprint descriptors with a real service.

## Current state (what is mock, what is real)

- **Real:** `sprints` and `sprint_issue_history` tables, `issues.sprint_id` + `issues.rank`,
  `sprints_one_active_per_project_idx` (partial unique index, `state = 'active'`),
  `lib/rank.ts` (`rankBetween`), `listIssues` with a `sprintId` filter, the backlog page layout
  (`app/w/[ws]/p/[key]/backlog/page.tsx` — real issues, mock sprint metadata),
  `BurndownChart`, `ScopeChangeList`, `StatTile` components.
- **Mock (replace in Phase 8):** `MOCK_SPRINTS` in `backlog/page.tsx`, the sprints list page
  (`app/w/[ws]/p/[key]/sprints/page.tsx` uses `mockApi`), the sprint report page
  (`app/w/[ws]/p/[key]/sprints/[id]/page.tsx` uses `mockApi`), and the "toast-only" sprint planning
  note in `backlog-actions-client.tsx`.

## Sprint lifecycle

- States: `planned → active → completed` (`sprint_state` enum). No other transitions.
- **One active sprint per project** is enforced by the partial unique index. Code that starts a
  sprint must catch the unique violation and surface a friendly error ("Start or complete the
  current sprint first") — never rely on the constraint alone.
- `start`: set `state = 'active'`, `started_at = now()`. Requires the sprint to be `planned`.
- `complete`: set `state = 'completed'`, `completed_at = now()`, close every open
  `sprint_issue_history` row (see below). Only from `active`.
- Editable while `planned`: name, goal, start/end dates. An `active` sprint's goal is editable;
  its dates and membership changes go through the move/rollover flows below.

## Sprint membership and `sprint_issue_history`

- Membership is `issues.sprint_id`. The history table records membership for reports and burndown.
- **Open row** = `removed_at IS NULL`. An issue in a sprint always has exactly one open row for
  that sprint.
- **Adding** an issue to a sprint (from backlog or another sprint): set `issues.sprint_id`,
  insert a history row with `estimate_at_add = issues.estimate` (or null).
- **Removing** an issue (to backlog or to another sprint): close its open row
  (`removed_at = now()`, `outcome` per the table below), then if the target is a sprint insert the
  new open row.
- **On sprint completion**, close each remaining open row with `estimate_at_end = issues.estimate`
  and outcome: `completed` (issue status `done`), `incomplete_to_backlog`, `incomplete_to_sprint`,
  or `removed` (issue archived/deleted in the meantime).
- Subtasks: when a parent moves to a sprint, its open subtasks follow the parent's sprint by
  default (same transaction; their own history rows). Moving a subtask alone keeps it with the
  parent's sprint unless explicitly moved.
- Every membership change writes an `issue_events` row (`sprint_changed`) and keeps
  `updated_at` current via the trigger.

## The move transaction (plan section 5.6, rule 3)

One transaction: close the old open history row (if any) → update `issues.sprint_id` (and `rank`)
→ insert the new open history row (if any) → move subtasks → write `issue_events`. On unique
violation or permission error, roll back. Authorization: `can(ctx, "issue", "update", ...)` from
`lib/permissions` — sprint assignment is part of updating an issue.

## Ranking (fractional index)

- One `rank` per issue, `text COLLATE "C"`, used for backlog, sprint and board order (board
  columns only filter by status). Always generate new ranks with `rankBetween(before, after)`
  from `lib/rank.ts`; never renumber a whole list on a normal move.
- Ordering query: `ORDER BY rank COLLATE "C"` within `(project_id, sprint_id)`; unscheduled
  issues are `sprint_id IS NULL` ordered by rank the same way.
- When two neighbours are too close for `rankBetween` to fit, re-rank that section (rare path).

## Backlog page

- Collapsible sections: one per non-completed sprint (planned first by start date, active last or
  first — follow the existing client), then "Backlog" (unscheduled). Rows 32px, drag an issue
  between sections to change sprint (server action per move above).
- Header: unscheduled count and points. Sprint sections show committed vs completed points.
- Story points: `issues.estimate` (numeric). "Committed" = sum of estimates of issues in the
  sprint; "Completed" = sum where status `done`.

## Start / complete flows

- **Start sprint dialog:** name, goal, start/end dates (dates pre-filled from the sprint if
  editing an existing planned sprint). Starting is the only path from `planned` to `active`.
- **Complete sprint flow:** lists unfinished issues in the active sprint; for each, choose
  "move to backlog" or "move to <next planned sprint>"; confirm completes the sprint, performs
  all moves in one transaction, closes history rows with `estimate_at_end`, and writes a
  `sprint_report` event. The report page then shows the finished sprint.

## Sprint report (completed sprint page)

- Summary: completed vs incomplete issue counts and points (`StatTile`), scope changes
  (`ScopeChangeList` from history rows whose outcome differs from "completed"), burndown
  (`BurndownChart`, computed from `sprint_issue_history` day buckets; can slip to post-MVP).
- Read-only: a completed sprint's issues are no longer editable from the report; they live in
  the backlog or the next sprint.

## Tests (per `testing` skill)

- Service-level integration tests against `TEST_DATABASE_URL`: create → start → add issues →
  complete with rollover; assert exactly one open history row per issue, correct outcomes,
  `estimate_at_add`/`estimate_at_end`, subtask follow, one-active enforcement (second start
  rejected with a friendly error), rank ordering stable across moves.
- No UI mocks for sprints after Phase 8: delete `MOCK_SPRINTS` and the `mockApi` usage from the
  sprints list/report pages; the seeded demo workspace gets its sprints from the seed if useful.
