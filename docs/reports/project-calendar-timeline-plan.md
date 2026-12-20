# Plan > Calendar: horizontal issue timeline

**Status:** proposed, not implemented. Build it after `workspace-meetings-plan.md`, which owns the meetings side and extracts the shared calendar pieces.

**Goal.** Replace the month/week/agenda Calendar under **Plan** with a read-only, horizontally scrollable bar timeline of this project's issues. It is a project timeline, not a month calendar: rows of issues against a dated axis, zoomable, with the usual project filters.

## What exists today

- `app/w/[ws]/p/[key]/calendar/page.tsx` renders `CalendarClient` with issues and meetings, month/week/agenda views, drag-and-drop in week view, an unscheduled tray, category/assignee/type/sprint filters and an overdue filter.
- `lib/projects/calendar-query.ts` pages dated issues up to a 500-row cap; `lib/projects/calendar-model.ts` holds the span/view helpers; `components/projects/calendar/` holds the client, week view, agenda and tray.
- `components/projects/gantt/` is the Roadmap's interactive Gantt (drag/resize, dependencies, releases, epic groups). Its pure helpers (`PX_PER_DAY`, `headerSegments`, `spanDates`, `dayOffset`, `isoAtOffset`, `formatIsoDate`, `quarterOf`) are exactly what a read-only timeline needs.
- The Roadmap stays the editing surface. This page is for seeing the project's dated work at a glance.

## Scope

In scope:

- One row per dated issue (start, due or both), on a horizontal scrollable axis.
- Sticky left column with issue key, title and a status cue; bar colours by status category, overdue in the danger tone.
- Zoom levels reused from the Gantt (`day`, `week`, `month`, `quarter`), default `month`.
- Today marker plus a Today button that scrolls it into view.
- The existing URL filters (assignee, type, sprint, status category) and the overdue badge.
- Clicking a row or bar opens the existing `IssueSheet`; the issue key in the left column is a link to the issue page.
- Truncation notice at the 500-row cap, empty state, keyboard scrolling.
- Issues with only a start date or only a due date render as one-day bars; a due date before the start is drawn as the span between them.

Out of scope:

- Dragging or resizing bars, dependency arrows, releases and epic grouping - that is the Roadmap.
- Meetings: they move to `workspace-meetings-plan.md`.
- Undated issues: they are not on a timeline; show a muted count with a link to the Issues list.
- Any database migration.

## UX

- **Header.** Same `ShellBreadcrumb` + `PageHeader` as today (`nav("calendar")`, project key). A hint line explains the page: "Issues on a timeline by start and due date. Scroll sideways; zoom to fit."
- **Toolbar row 1:** zoom pills (Day / Week / Month / Quarter), Today, and the overdue toggle with its count.
- **Toolbar row 2:** assignee, type and sprint selects plus the status-category pills, all URL-driven exactly as today. A "Clear filters" action appears when anything is set.
- **Axis header:** month labels on the top tier and week starts on a second tier at `week`/`day` zoom; at `month`/`quarter` a single tier is enough. Weekend columns get a faint `bg-muted/40` tint so the axis reads as a calendar.
- **Rows:** `h-9`, hairline separators, left column `w-44` sticky with `border-r` (matching the Gantt), status dot + key in mono + truncated title. The bar starts at `min(start, due)` and ends at `max(start, due)`, with a one-day minimum width. A bar narrower than its label still exposes the full title via `title`/`aria-label`.
- **Today:** a 1px primary line with a small "Today" tag, only when today is inside the range (the range always includes today, so it always is).
- **Overdue:** bars whose due date passed while not done use the danger tone; the overdue toggle filters to those rows.
- **Phone (390px):** the left column shrinks to `w-32` showing the key and a status dot; the axis keeps scrolling sideways. The zoom pills wrap. The table is never squeezed into the viewport.
- **Empty:** `EmptyState` with "No dated issues" and a Clear filters action when filters are active.

## Data and model

- **Filter:** add `dated?: boolean` to `IssueFilters` (`lib/issues/types.ts`) and a condition in `lib/issues/read-model-list.ts`: `start_date is not null or due_date is not null`. This reuses the existing workspace/project scoping and ACL instead of loading rows and filtering in JS.
- **Page query:** reuse `collectCalendarIssues(ctx, workspaceId, projectKey, { ...scopeFilters, dated: true, category, overdue? }, CALENDAR_ISSUE_CAP)` for the rows and `countIssues(...)` for the undated count. The overdue toggle maps to `dueBefore: today, openOnly: true` like today's page.
- **Model:** `lib/projects/timeline-model.ts`
  - `buildIssueTimeline(issues, { todayIso, zoom }): { anchorIso, rangeDays, todayOffset, rows }`.
  - Anchor = earliest span start minus 7 days, but never later than today minus 7; range end = latest span end plus 14 days, minimum 90 days (same padding rules as `buildGanttRows`). Including today keeps the marker meaningful when the project is in the past or future.
  - Row = `{ id, key, title, category, statusName, startIso, endIso, start, end, hasStartDate, hasDueDate, overdue, assignee, priority, blocked }`.
  - Sort by start, then end, then key so rows read top-to-bottom in the order they appear on the axis.
  - Reuse `spanDates`, `headerSegments`, `PX_PER_DAY`, `dayOffset`, `isoAtOffset`, `formatIsoDate`, `quarterOf` from `gantt-model.ts`. Move the generic ones into `lib/timeline.ts` and re-export them from `gantt-model.ts` so the Roadmap imports do not churn (same pattern as the calendar helper extraction in the meetings plan).
- **No new API route:** the page is a server component; the only client interaction is the zoom state and the issue sheet.

## Components

- `components/projects/timeline/issue-timeline.tsx` (client): zoom state, sticky label column, axis, bars, today marker, row/bar selection. It takes already-built rows plus `today`, `initialZoom`, and `onOpenIssue`.
- `components/projects/timeline/timeline-toolbar.tsx` if the toolbar grows past the page's comfort; the filter selects can stay server-rendered links in the page (like today's `CalendarClient`).
- Keep `IssueSheet` exactly as today; remove `MonthCalendar`/`WeekCalendar`/`AgendaCalendar`/`UnscheduledTray`/`useCalendarDnd` usage from the project calendar. `AgendaCalendar` and `WeekCalendar` survive for the meetings calendar; `CalendarClient`, `UnscheduledTray` and `useCalendarDnd` can be deleted once nothing imports them.

## Files

| Area      | Add                                                      | Change                                                                                                     | Remove                                                        |
| --------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- |
| Data      | -                                                        | `lib/issues/types.ts`, `lib/issues/read-model-list.ts` (`dated`)                                            | -                                                             |
| Model     | `lib/projects/timeline-model.ts`, `tests/projects/timeline-model.test.ts` | `components/projects/gantt/gantt-model.ts` (re-exports)                                    | -                                                             |
| UI        | `components/projects/timeline/issue-timeline.tsx`, `tests/components/issue-timeline.test.tsx` | `app/w/[ws]/p/[key]/calendar/page.tsx`                           | `components/projects/calendar/calendar-client.tsx`, `unscheduled-tray.tsx`, `use-calendar-dnd.ts`, and the obsolete calendar-model tests |
| Copy      | -                                                        | `messages/en.json`, `messages/ja.json` (`calendarView`), `docs/features.md`                                | `calendarView.toggleMeetings`, tray/drag keys if unused        |
| E2E       | -                                                        | `e2e/` calendar spec (zoom, scroll, open issue; no meetings)                                                | the meetings-in-calendar assertions                            |

## Implementation steps

1. **Filter + model.** Add `dated`, write `timeline-model.ts` with unit tests (anchor padding, today inclusion, one-date spans, due-before-start, sorting, header segments per zoom) and a read-model test for `dated`.
2. **Timeline component.** Sticky labels, axis, bars, today line, zoom, keyboard scrolling, empty state; component tests with Testing Library (bars render, zoom switches, row click calls the sheet).
3. **Page rewrite.** Swap the calendar page to the timeline, keep the URL filters and overdue count, add the undated count link, drop the meetings toggle and tray, update the loading skeleton if one exists.
4. **Cleanup + copy.** Delete the now-unused calendar client pieces, remove dead `calendarView` keys in both languages, run `scripts/check-i18n.ts`, update the e2e spec and `docs/features.md`.
5. **Verify.** `pnpm biome check --write .`, `pnpm tsc --noEmit`, targeted Vitest, the calendar/meetings e2e specs, and screenshots at 1280px and 390px in English and Japanese.

## Testing

- **Unit:** `timeline-model` as above; `read-model` for `dated` (only one date, both, neither); `countIssues` with the same filter.
- **Component:** render with mixed spans; assert bar offsets/widths for a known anchor, today marker position, zoom change, overdue tone, row click, empty state.
- **E2E:** open Plan > Calendar, see a seeded issue bar, switch zoom, click it, assert the issue sheet opened; assert meetings are no longer on the page.
- **Checks:** `pnpm biome ci .`, `pnpm tsc --noEmit`, `scripts/check-i18n.ts`.

## i18n, mock API and docs

- **i18n:** rewrite the `calendarView` block around the timeline: `hint`, `zoomDay/Week/Month/Quarter`, `zoomLabel`, `today`, `empty`, `truncated`, `undatedCount`, `filter*`, `overdue`, `clearFilters`. Remove `toggleMeetings`, `trayMore`, `unscheduled`, `dragHint`, `moveFailed`, `viewMonth/Week/Agenda` when nothing uses them. Update `en.json` and `ja.json` together.
- **Mock API:** no change. The page reads existing issue data through `listIssuesPage`; no `/api/mock` resource or shape changes. If the timeline ever exposes a new API shape, mirror it in `lib/mock/types.ts`, `lib/mock/api.ts`, the route doc list and `README.md`.
- **Docs:** this report, the Calendar bullet in `docs/features.md`, and `docs/reports/workspace-meetings-plan.md` (already cross-linked).

## Risks

- **Roadmap overlap.** A read-only Gantt-like page next to an editable Gantt can feel redundant. The split is deliberate: Calendar is the quick scan with all the list filters; Roadmap is the planning surface with dependencies and editing. If the user wants only one, extend the Roadmap instead of building this.
- **Range size.** A project with wildly spread dates produces a very long axis; the zoom levels and horizontal scroll are the mitigation, and the Today button prevents getting lost.
- **Shared calendar code.** `MonthCalendar`, `WeekCalendar` and `AgendaCalendar` are still used by the meetings calendar; delete only what is truly unused, and let the meetings plan's extraction land first.
- **Existing tests.** `tests/projects/calendar-model.test.ts` and the calendar parts of `tests/components/p2-showcase.test.tsx` assert the month view; they need rewriting rather than patching.
