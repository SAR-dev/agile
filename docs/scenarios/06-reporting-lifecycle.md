# 06 — Reports, filters and baselines

**Duration:** ~5 minutes · **Type:** Analytics & reporting life cycle · **Roles:** workspace member

## The story

A team builds a reusable filter, snapshots a baseline, works through the tickets, then reads flow, aging, workload and sprint reports to see how the work actually moved.

## Before you record

1. Use `scripts/reset-and-seed.sh` (1,000 imported tickets) or at least 30 tickets in `DEMO` with varied statuses, priorities, assignees and dates spread over the last 60 days.
2. Have at least one completed sprint and one active sprint in `DEMO`.
3. Log 2–3 worklogs on different tickets.

## Scene 1: Saved filters (0:00–1:00)

**Screen:** Tickets list (`/w/demo/p/DEMO/tickets`).

**Do**
1. Use plain-text search to find a title fragment; show the Filters panel for assignee, unassigned, priority and dates.
2. Apply `Priority = High` and `Assignee = Unassigned`.
3. Save the view as `High unassigned` (**Saved → Save current filter…**) and reopen it from the **Saved filters** menu.

**Say:** "Search is plain text and filters carry the real work. Saved views let anyone reopen the exact same slice."

## Scene 2: Baseline snapshot (1:00–2:00)

**Screen:** Baselines.

**Do**
1. From the tickets list itself, click **Snapshot baseline** to create `Scope freeze` from the current filter (the Baselines page only lists and diffs).
2. Change statuses and estimates on a few of those tickets over the next few minutes.
3. Reopen the baseline and show the **diff**: added, removed, changed estimates and status moves (the diff re-runs the stored filter, so a ticket moved out of scope shows as removed).

**Say:** "A baseline is a frozen snapshot with a diff, so you can answer 'what changed since freeze?' without reconstructing it from event logs."

## Scene 3: Flow and team metrics (2:00–3:30)

**Screen:** Project Reports (tabs).

**Do**
1. Show the 8 tabs: **Aging WIP**, **Cycle and lead time** (one combined tab), **Time in status**, **Created vs resolved**, **Throughput**, **Workload**, **Sprint commitment** and **Estimate accuracy** (inside it, "Estimate vs logged time").
2. Keep the type, assignee and date filters; change one and show the charts update in place without leaving the project page.
3. Click **Workspace reports** and show the same view open with no project selected.

**Say:** "Flow metrics come from status events — cycle time starts at the first doing-category status, lead time at creation — so reopened or imported tickets are handled honestly, with partial history flagged. Workload describes current open work, so it ignores the date range and says so."

## Scene 4: Sprint report and CSV (3:30–4:30)

**Screen:** Sprint report, then CSV export.

**Do**
1. Open the completed sprint's report and show Burndown, Scope changes, Completed / Not completed / Carried over.
2. Return to the tickets list and export as CSV; show RFC4180 escaping on a title containing a comma and quote. Note the export covers **loaded rows only** — scroll until all filtered rows are loaded, or show the "Exported the {shown} loaded tickets" warning.

**Say:** "Sprint numbers come from history rows, not guesses, and exports preserve the exact filtered set."

## Scene 5: Decision review (4:30–5:00)

**Screen:** Sprints page (Velocity and Cumulative flow live there, not in Reports).

**Do**
1. End on the **Velocity** chart across completed sprints and **Cumulative flow (30 days)**.

**Say:** "These are the numbers we use to plan the next sprint — not a snapshot of today's board."

## Expected results

- Saved view persists filters and reopens identically.
- Baseline diff reflects subsequent status/estimate changes.
- Project reports honor the project from the URL and keep type/assignee/date filters; Workspace reports clears the project.
- CSV export matches the filtered rows and escapes commas/quotes.

## Feature combinations exercised

Plain-text search · Filters panel · saved views · baselines & diffs · flow/cycle/lead time · throughput · aging · workload · estimate vs logged time · sprint report · CSV export · workspace vs project reports.

## Known errors / corrections (QA 2026-12-28)

- No app bugs found; the script's labels were wrong. The 8 report tabs are Aging WIP, Cycle and lead time, Time in status, Created vs resolved, Throughput, Workload, Sprint commitment and Estimate accuracy. Velocity and Cumulative flow live on the **Sprints** page, not in Reports. Saved views live under **Saved → Save current filter…**, baselines are created from the tickets list (**Snapshot baseline**), not the Baselines page, and CSV export covers loaded rows only with a truncation warning. The Workload view ignores the date range by design.
