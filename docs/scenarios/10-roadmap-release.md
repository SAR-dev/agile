# 10 — Roadmap to release

**Duration:** ~6 minutes · **Type:** Release planning life cycle · **Roles:** project lead, workspace owner

## The story

A team plans a release across epics and a timeline, spots a dependency, bulk-edits estimates, snapshots a baseline, tracks component and release progress, and ships the release with a clean comparison against the plan.

## Before you record

1. Start from `scripts/reset-and-seed.sh` or create ~15 tickets in `DEMO` with estimates and due dates over the next 6 weeks.
2. Create 3 epics: `Accounts`, `Billing`, `Notifications`.
3. Assign 4–5 child stories/tasks to each epic, with a few subtasks.

## Scene 1: Epic hierarchy and progress (0:00–1:00)

**Screen:** Epics view.

**Do**
1. Show each epic with child ticket counts, progress bar and points.
2. Expand one epic and show its direct children (flat links only — subtasks live under their parent story).
3. Open an epic ticket → **Child tickets** → **Add child ticket**, and show the child inherits the parent ticket (and its sprint, if any).

**Say:** "Epics group related work and show progress from their children; subtasks stay attached to their story so the hierarchy stays valid."

## Scene 2: Timeline and dependencies (1:00–2:15)

**Screen:** Roadmap (`/w/demo/p/DEMO/roadmap`).

**Do**
1. Show epics, stories and subtasks on the timeline with dependency arrows.
2. Drag one epic's bar to a later week and resize another; show dates persist after reload.
3. Add a *blocks* dependency (`Story A` blocks `Story B`), leave A open, and set **B** to Done — show the blocked dialog naming A. (Closing A itself always succeeds; enforcement applies to the blocked ticket entering a done-category status.)
4. Filter the roadmap by epic/assignee and show the filter survives the view.

**Say:** "The roadmap is a scheduled view of the same tickets, with dependencies and drag-to-reschedule. A blocked ticket cannot enter Done while its blocker is open — the enforcement lives on the ticket graph, not just in the drawing."

## Scene 3: Components and releases (2:15–3:15)

**Screen:** Project settings → Components / Releases; project Overview.

**Do**
1. Create a component `Onboarding` with a lead and a release `v2.0 Launch` with start and target dates.
2. Assign several tickets to both, then open the Releases page and show ship progress as **done tickets / total tickets** (components have no progress view — show the component on the ticket field and in Project settings instead).
3. On Overview, show the **Next release** section with its date and progress.

**Say:** "Releases group delivery and report progress as a ticket count; components group ownership, visible on the ticket fields and in settings."

## Scene 4: Bulk edit and baseline (3:15–4:15)

**Screen:** Tickets list → bulk selection; Baselines.

**Do**
1. Select 4 tickets and bulk-change one field at a time (bulk edit applies a single field per run, with a **"N succeeded · M failed"** result and per-ticket `field_changed` activity events, not a confirmation dialog).
2. Create a baseline `v2.0 scope freeze` from this filtered set.
3. Change two estimates and add one ticket **matching the baseline's filter**; reopen the baseline diff to show exactly what moved (tickets outside the filter never appear in the diff).

**Say:** "Bulk edits stay auditable, and a baseline freezes the plan so scope creep is visible instead of argued about."

## Scene 5: Ship the release (4:15–5:30)

**Screen:** Board → Active sprint; Sprints page.

**Do**
1. Move the release tickets to Done and submit; show release progress reach 100%.
2. Complete the active sprint, rolling unfinished tickets to the next planned sprint (or a **New sprint** named `Sprint 2`).
3. Mark the release **Active → Released** manually (reaching 100% does not auto-release it) and show its preset release date plus the sprint's Completed / Carried over results.

**Say:** "Shipping is just the final state of the work: release progress, sprint history and velocity all agree because they read the same events."

## Scene 6: Look back at the plan (5:30–6:00)

**Screen:** Baseline diff, then Velocity.

**Do**
1. End on the baseline diff versus final state and the velocity chart.

**Say:** "That's the difference between what we planned and what we shipped — with the history to explain every change."

## Expected results

- Epic progress updates from children; hierarchy checks hold.
- Roadmap drag/resize persists; dependency blocking enforced on status transitions.
- Release ship progress reflects attached ticket status; bulk edits create activity events.
- Baseline diff shows added/removed/changed items; completion preserves history.

## Feature combinations exercised

Epics & hierarchy · subtasks · roadmap drag/resize · dependencies & blocking · components · releases & ship progress · bulk edit · baselines & diffs · sprint completion & rollover · velocity.

## Known errors / corrections (QA 2026-12-28)

- **No app bugs found; the script overstated several behaviours.** Epic expansion lists direct children only (no subtasks), release progress counts tickets (not points), the Overview page has no component progress section, bulk edit changes one field per run with no confirmation dialog, baseline diffs only include tickets matching the baseline filter, and reaching 100% does not auto-release (release state is manual: Planned → Active → Released). Blocking is enforced when the *blocked* ticket tries to enter Done, not when the blocker closes. Steps above have been corrected.
