# Plan > Calendar: horizontal issue timeline

**Status:** implemented. It was built ahead of `workspace-meetings-plan.md`, so project meetings are no longer shown on the project calendar until the workspace meetings calendar (that plan's Phase 4) lands.

**Goal.** Replace the month/week/agenda Calendar under **Plan** with a read-only, horizontally scrollable bar timeline of the project's dated issues. The Roadmap stays the editing surface; this page is the quick scan with the usual project filters.

## What exists today

- `app/w/[ws]/p/[key]/calendar/page.tsx` renders `CalendarClient` (month/week/agenda, drag-and-drop, unscheduled tray, filters, overdue).
- `lib/projects/calendar-query.ts` pages dated issues up to a 500-row cap.
- `components/projects/gantt/gantt-model.ts` already exports what a read-only timeline needs: `Zoom`, `PX_PER_DAY`, `headerSegments`, `spanDates`, `dayOffset`, `isoAtOffset`, `formatIsoDate`.
- The issue filters already include `undated`; there is no `dated` yet.

## Scope

In:

- One row per dated issue, on a horizontal axis with a sticky left column (status dot, key, title).
- Bars coloured by status category; overdue in the danger tone.
- Zoom `day | week | month | quarter` (default `month`), a Today marker and a Today button.
- Existing URL filters (assignee, type, sprint, status category) and the overdue toggle.
- Click a row or bar to open `IssueSheet`; the key links to the issue page.
- Empty state, and a notice at the 500-row cap.
- One date only → a one-day bar. Due before start → the span between them.

Out: dragging, resizing, dependencies, releases, epic grouping (Roadmap); meetings (workspace meetings); undated issues (use the Issues list); migrations.

## Design

- **Header:** same `ShellBreadcrumb` + `PageHeader`, with a hint: "Issues on a timeline by start and due date. Scroll sideways; zoom to fit."
- **Filters row (above the timeline):** assignee/type/sprint selects, status pills and the overdue pill with its count, all URL-driven, with "Clear filters" when any is set. The overdue pill sets `?overdue=1`, so the server filters.
- **Timeline toolbar:** zoom pills and a Today button.
- **Axis:** one header tier from `headerSegments`.
- **Rows:** `h-9`, sticky `w-44` label column (`w-32` on phones, key and dot only). A span includes its last day, so a one-day issue is exactly one day wide. The full title, status and dates are in `title`/`aria-label`.
- **Today:** 1px primary line. The range always includes today.
- **Empty:** `EmptyState` "No dated issues", with Clear filters when filters are active.

## Data and model

- **Filter:** add `dated?: boolean` to `IssueFilters` (`lib/issues/types.ts`) and, in `lib/issues/read-model-list.ts`, next to `undated`: `start_date is not null or due_date is not null`.
- **Query:** reuse `collectCalendarIssues(..., { ...scopeFilters, dated: true, category, overdue? }, CALENDAR_ISSUE_CAP)`. With `?overdue=1` the query adds `dueBefore: today, openOnly: true`; the badge count is a separate project-wide `countIssues`.
- **Model:** `components/projects/timeline/timeline-model.ts` exports `buildIssueTimeline(issues, todayIso): { anchorIso, rangeDays, todayOffset, rows }`. It lives beside `gantt-model.ts` because `lib/` may not import from `components/` (Biome enforces it).
  - Anchor = earliest start minus 7 days, but never later than today minus 7. End = latest end plus 14 days, minimum 90 days (the `buildGanttRows` padding).
  - Row = `{ id, key, title, category, statusName, startIso, endIso, start, end, overdue }`, sorted by start, end, key (numeric).
  - Import the helpers directly from `gantt-model.ts`. Do not move them.
- **URL helpers:** `timeline-params.ts` holds the pure `timelineHref` / `hasTimelineFilters` used by both the server page and the client filters.
- **No new API route.** The page is a server component; only zoom and the issue sheet are client state.

## Phases

Each phase leaves `pnpm biome ci .`, `pnpm tsc --noEmit`, `scripts/check-i18n.ts` and the relevant tests green.

### Phase 1: Filter and model

- Add `dated`, with a read-model test (start only, due only, both, neither) and a `countIssues` check.
- Write `components/projects/timeline/timeline-model.ts` with unit tests: anchor padding, today inclusion, one-date spans, due-before-start, sorting.

**Done when:** the model tests pass and nothing user-visible has changed.

### Phase 2: Timeline component

- `components/projects/timeline/issue-timeline.tsx` (client): zoom state, sticky labels, axis, bars, today line, a focusable scroller for keyboard panning, empty state, and the `IssueSheet`. Props: `ws`, `workspaceId`, `timeline`, `initialZoom`, `truncated`, `emptyAction`.
- `components/projects/timeline/timeline-filters.tsx` (client): the filters row.
- Component tests: bar offset and width for a known anchor, today position, zoom change, overdue tone, row click, empty state.

**Done when:** the component renders in tests with mixed spans. It is not wired to a page yet.

### Phase 3: Swap the page and clean up

- Rewrite `app/w/[ws]/p/[key]/calendar/page.tsx` to use the timeline, keeping the URL filters and the overdue count. Update the loading skeleton.
- Delete `calendar-client.tsx`, `unscheduled-tray.tsx`, `use-calendar-dnd.ts` and `week-calendar.tsx`. Keep `agenda-calendar.tsx`, `lib/projects/calendar-model.ts` and its tests: the workspace meetings calendar extracts and reuses them.
- `messages/en.json` and `ja.json`: rewrite the `calendarView` block (`hint`, `zoomLabel`, `zoom_*`, `quarterLabel`, `today`, `timelineLabel`, `issueColumn`, `barAria`, `empty`, `truncated`, `overdue`, `clearFilters`, `filter*`); keep `blocked` for the agenda calendar. Update `docs/features.md`.
- E2E: open Plan > Calendar, see a seeded bar, switch zoom, click it, assert the sheet opens.
- Screenshots at 1280px and 390px, in English and Japanese.

**Done when:** Plan > Calendar shows the timeline, no meetings appear on it, and no dead calendar code or i18n keys remain.

## Risks

- **Roadmap overlap.** A read-only Gantt next to an editable one can feel redundant. The split is deliberate (scan with list filters vs. plan with dependencies). If only one is wanted, extend the Roadmap instead.
- **Long axis.** Widely spread dates make a long axis; zoom, horizontal scroll and the Today button are the mitigation.
- **Shared code.** Delete only what is truly unused; `MonthCalendar` and `AgendaCalendar` now serve the meetings calendar.
