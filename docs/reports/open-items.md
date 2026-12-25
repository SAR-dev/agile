# Outstanding UI and verification items

> **Development-phase data policy:** **No database backfill is required.** The product is still in the development phase: schema and terminology changes are applied destructively with fresh migrations and seed, and no data migration from old names, dual-write period or backwards-compatibility aliases are provided. Any older development database should be dropped and re-migrated rather than upgraded in place.


Consolidated from the completed review documents that were archived on 2026-12-24:

- `diagram-components-test-checklist.md` — verification run on commit `5fd85a65`; ticked items passed, items below were unticked or open failures.
- `wiki-ui-review.md` — all items under **Done** were implemented; only the deferred Lifecycle work below remains.

Fully implemented and removed on the same date:
- `automation-plan.md` (phases 1–6 implemented; chaining deliberately out of scope).
- `tickets-filter-step-7-plan.md` (phases 1–3 implemented, including JQL, `priority:`, filter model, chips, sheet fields and URL preservation).

Everything below is **not implemented or not verified**. Items marked "unit tests" have code-level coverage but no manual cross-check.

## Diagram components — remaining checks

### General

- Empty state with no data for every diagram (only the team day timeline was checked; it passes).
- Long names do not overlap or break the layout.
- Numbers and dates match the underlying tickets (chart and session math covered by unit tests; no manual cross-check).
- A user without access to a project sees none of its data (covered by permission tests; not run by hand here).

### Roadmap (Gantt)

- Dragging a bar or its edge shows a confirm dialog listing shifted successors.
- Confirming saves and survives a reload; cancelling changes nothing.
- Dragging from a bar handle to another bar creates a dependency.
- Escape cancels a dependency being drawn.
- A successor may start on the day its predecessor ends.
- A violated dependency is drawn dashed and raises a warning.
- Clicking or dragging an empty track dates an undated ticket.
- On touch, swiping pans the grid without rescheduling.
- Filtering expands the tree, and clearing it restores the saved view.
- Editing the same ticket in two tabs does not silently overwrite.
- With more than 2,000 tickets, epics are still included (needs a 2,000-ticket fixture).

### Ticket timeline

- A due date before the start date shows the span between them.
- Tickets with no dates are left out (by construction in `buildTicketTimeline` and unit tests; not checked by hand).
- Filters work, and a notice appears when results are cut off (filter suites cover it; hand check was inconclusive).

### Meetings calendar

- A crowded day shows "+N more" listing every hidden entry (needs more meetings in one day than the cell shows).

### Burndown and velocity

- Committed points minus completed work matches each day's value (unit tests).
- A running sprint has no actual values after today.
- A sprint with no points counts tickets instead.
- Changing an estimate mid-sprint does not rewrite the added estimate (unit tests).
- Overview and sprint detail pages agree.
- Velocity: each finished sprint shows completed points and ticket count; unfinished sprints excluded; long names shortened on the axis; capacity hint agrees with the average of the last 3 sprints (velocity was not on the sprint detail page at the time of the review — re-check current state before doing this work).

### Cumulative flow and report charts

- To do, in progress and done add up to the ticket count on each day (unit tests).
- Moving or reopening an ticket changes the right band from that day.
- A custom status counts under its own category (unit tests).
- Created vs resolved: weekly bars and open-total line match the ticket list (unit tests).
- Throughput: an ticket reopened and finished again counts once, at its first Done (unit tests).
- Cycle time: points match lead and cycle days, with correct median and 85th percentile lines (unit tests).
- Time in status: median days match the history, and unused statuses are hidden (unit tests).
- Project, type, assignee and date filters update all charts (partially: the URL-driven view changes, but a chart-by-chart comparison was not done).
- CSV export matches what is on screen column by column (columns were checked; field-by-field comparison was not).

### Workflow matrix and storage bar

- A disallowed transition is refused on the board and in the ticket view (workflow suites cover the refusal; not re-run by hand).
- Usage above the quota caps the storage bar at 100% (by construction; not checked with real over-quota data).

### draw.io, Excalidraw, Mermaid and PlantUML

- draw.io: cancel discards changes; a failed save keeps the editor open and shows an error (both blocked by unstable draw.io canvas timing in dev mode during the automated run).
- draw.io: with no URL configured, the real editor's unconfigured dialog was not checked by hand (showcase demo covers unconfigured and invalid states in e2e).
- Excalidraw: create, save and re-edit a sketch with contents intact; closing with no changes creates no new version; fonts load with no blocked requests.
- PlantUML: source over 20,000 characters is refused (unit tests; not checked by hand).
- **Fixed:** Mermaid and PlantUML diagrams in the print view now render before `window.print()` (the print view attaches `contentRef` and awaits `diagramsReady` with a bounded timeout); attachment-backed draw.io diagrams print as images.

### Cross-cutting UI checks

All checks below were run at 375, 768, 1280 and 1920 px in headless Chromium, light theme at the time of the review.

- 200% browser zoom (approximated at 640 px; no real zoom session).
- Text, lines and bars have enough contrast.
- Nothing is clipped, overlapping or misaligned; axis labels, headers and gridlines line up with the data.
- Wide diagrams scroll inside their own area with sticky headers staying in place.
- Legends match the colors and series shown; colors and spacing are consistent between similar diagrams.
- Loading placeholders match the final size with no layout jump; empty and error states say what to do next; one data point and very large data sets both look reasonable.
- Tooltips and popovers stay on screen and show right values; hover, focus, selected and disabled states are visible.
- Every action works by keyboard or has another keyboard route; screen readers announce a useful summary or label; meaning does not depend on color alone; touch targets are easy to tap.

## Wiki lifecycle (deferred by the wiki redesign plan)

- **Trash and permanent delete:** pages can be archived and restored, but not deleted. `pages.deleted_at` exists and every page query filters on it, but no action ever sets it.
- **Cross-space move:** not supported.
- **Public share link and watchers list:** watching a page is possible, but the list of watchers is not visible. (A page exports as Markdown from the page menu.)
