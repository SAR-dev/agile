# 12 — Executed sprint QA run (what we actually tested)

**Type:** QA execution notes for scenario 01 · **Branch:** `feat/experimental` · **Date:** 2026-12-28

This file records the sprint lifecycle as it was **actually executed** against the deployed app with a Playwright driver, including the database assertions and the bugs the run uncovered. Scenario [01](01-sprint-lifecycle.md) is the recording script; this is the QA log behind it.

## Setup executed

1. Signed in as `owner@example.test` via a one-time Mailpit login code.
2. Created project `Website` (`WEB`) in workspace `demo`.
3. Created **Sprint 0**, created two 8-point tickets in it, started it, dragged both to Done, submitted, and completed it.
4. Created the five signup-flow tickets with the exact points and priorities from scenario 01, and linked `Welcome page` as *is blocked by* `Verification email`.

## Actions executed (scene by scene)

| Scene | Actions | Result |
| --- | --- | --- |
| 2 | Sprints page → Create sprint `Sprint 1`, 2-week dates, goal `New users can sign up and verify their email` | Pass |
| 3 | Backlog: open `Email signup form` (docked panel), switch to `Password rules`, close; drag all 5 rows into `Sprint 1`, **Submit**; Sprints page → Capacity | Pass — 18 committed vs 16 average |
| 4 | Start `Sprint 1`; Board → **Active sprint**; show days left + goal progress | Pass — 14 days left, goal rendered |
| 5 | Drag `Email signup form` and `Verification email` to In progress, Submit; comment `Template is ready, testing delivery`; drag `Email signup form` to Done, Submit; group by Assignee → None | Pass |
| 6 | Open `Welcome page`; show blocked warning; try status → Done → cancel blocked dialog | Pass — dialog names `WEB-4` blocker, Cancel keeps To do |
| 7 | Create bug `Signup button does nothing on mobile` (2 pts, High, in `Sprint 1`); open Sprint 1 report | Pass — Scope changes + Burndown include the bug |
| 8 | Move `Verification email`, `Password rules`, `Welcome page` and the bug to Done, leave `Signup analytics`, Submit; **Complete sprint** → **New sprint** `Sprint 2` | Pass |
| 9 | Sprint 1 report Completed / Not completed / Carried over; Sprints → Velocity | Pass |

## Database assertions after the run

- `sprints`: `Sprint 0` completed, `Sprint 1` completed with the goal stored.
- `tickets`: 8 tickets total; 7 Done, `Signup analytics` To do with `sprint_id = null`.
- `sprint_ticket_history`:
  - `Sprint 0`: 2 rows `completed`, 16.0 points.
  - `Sprint 1`: 5 rows `completed`, 15.0 points; 1 row `incomplete_to_backlog`, 5.0 points.
- Velocity: 16 (Sprint 0) → 15 (Sprint 1).

## Bugs found by this run (all fixed and deployed)

1. **First click after dragging a board card by its handle did nothing.** `wasDraggingRef` in `components/board/sortable-board-card.tsx` was never cleared when the drag-end click landed outside the card. Fixed with a one-time capture-phase click swallower plus a 250 ms timestamp backstop; regression test added in `e2e/board-dnd.spec.ts`.
2. **Create Ticket from a full ticket page defaulted to the wrong project** (opened "New ticket in DEMO" from a `WEB-1` page). Fixed in `components/shell/command-center.tsx` by deriving the project key from the ticket key in the URL.
3. **Create ticket dialog had no Estimate field**, forcing a second step on each ticket page and leaving `estimate_at_add` null in sprint history. Fixed by adding `EstimatePicker` to `CreateTicketFields` and wiring `estimate` through drafts, form state and `createTicketAction`.
4. **No Report link for an active or planned sprint**, so the mid-sprint Scope changes / Burndown view was only reachable by direct URL. Fixed in `app/w/[ws]/p/[key]/sprints/page.tsx` by showing the Report action for every sprint.

## Driver caveats (not app bugs)

- The create dialog uses plain labelled popovers, so selectors must match `option`/`menuitemradio` by regex rather than exact `role="option"` with the label text.
- Board scope toggles are `role="radio"` inside `radiogroup "Active sprint"`, not buttons.
- The create dialog's sprint option can overlap the dialog footer in the DOM; click with `force: true` if the click is intercepted.
- After a bulk drag into a sprint, wait for the **Submit** toast before reading Capacity — the card briefly shows a stale count while saves settle.

With bugs 1–4 fixed, scenario 01 runs cleanly from start to finish.
