# Project calendar rework: plan and status

The project calendar (`/w/<ws>/p/<KEY>/calendar`) is practical for meetings but not for issues.
This doc records why and the staged fix. It lives in `docs/` so the plan travels with the code.

## Why the old calendar failed for issues

- **Issues are spans and a backlog, not point events.** The page repeated the same chip on every
  day between start and due, capped at two chips per day, so one long issue ate the cell.
- **No working signal.** Only a status-category filter existed; priority, assignee, sprint, type
  and blocked state were lost.
- **The wrong set was loaded.** `listIssues(..., { limit: 200 })` took the project's first 200
  issues and filtered by date in JS; bigger projects silently truncated.
- **Issues and meetings shared one lane.** Meetings have a time, issues do not.
- **Nothing was actionable.** Clicking left the page; there was no create/reschedule path.
- **Phones.** A month grid of chips is unusable at 390px.

## Plan

### Stage A: readable and practical (done)

- Query issues by the visible window (span overlap on start/due) instead of the first 200 rows.
- Three views in the URL (`?view=month|week|agenda`): month grid, week board, day-grouped agenda.
- Week and agenda list each span once, with date range and continuation markers, instead of one
  chip per day.
- Filters: assignee, type, sprint, status category, meetings toggle; all preserved across
  navigation. An overdue count uses a real `countIssues` query.
- Richer entries: status dot, priority, blocked marker, assignee avatar, meeting time.
- A month view falls back to the agenda under `md`, where the grid cannot be used.

### Stage B: act on the calendar (mostly done)

- Clicking an issue entry opens the issue sheet in place; meetings keep their page.
- Week view drag-and-drop: dropping an entry on a day shifts its dates (start and due together
  for spans, the single real date otherwise). Optimistic shift, reverted on failure.
- Unscheduled tray: open issues without dates; drag one onto a day to set its due date.
- Remaining: click an empty day to quick-create an issue with that due date (needs prefill
  plumbing through the global create dialog).

### Stage C: polish (not started)

- Group week rows by assignee.
- Saved calendar filters.
- Visual pass on dense weeks and the Japanese layout.

## Decisions

- **Span rendering:** week/agenda show a span once with a range; the month grid keeps per-day
  chips (continuation styled), because a month cell has no room for bars. A Gantt-style span
  overlay in the month grid was considered and left for later.
- **Filtering runs in SQL**, so paging (`Load more`) stays consistent with the visible rows.
- **Mobile month:** the agenda of the same month is shown under `md` rather than making the
  month grid scroll horizontally.
- **Drag scope:** week view only. Month cells are too small for reliable drop targets.
- **Tray:** shown in week view, where the drop targets are.

## Code map

- `app/w/[ws]/p/[key]/calendar/page.tsx`: window parsing, range query, filters, meetings, tray.
- `components/projects/calendar/calendar-client.tsx`: toolbar, filters, view dispatch.
- `components/projects/calendar/week-calendar.tsx`: week board and drop targets.
- `components/projects/calendar/agenda-calendar.tsx`: day-grouped list.
- `components/projects/calendar/unscheduled-tray.tsx`: undated issues.
- `components/projects/calendar/use-calendar-dnd.ts`: optimistic moves and scheduling.
- `lib/projects/calendar-model.ts`: span expansion, continuation flags, view parsing, date math.
- `lib/issues/read-model-list.ts`: `overlappingDates` and `undated` filters.
