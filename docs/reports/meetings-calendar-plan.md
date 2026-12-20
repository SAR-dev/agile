# Meetings calendar: plan

**Status:** proposed, not implemented.

**Goal.** Give the workspace Meetings section its own calendar that shows **meetings only** (no issues), so a team can see its meeting rhythm in month, week and agenda views without the issue calendar's filters and drag-and-drop machinery. Meetings are workspace-level (see `workspace-meetings-plan.md`), so the calendar covers every project and offers an optional project filter.

## What exists today

- `/w/<ws>/p/<key>/meetings` is a list only today: day-grouped upcoming, past with Load more, title search, kind chips, archived toggle, server-side paging (`lib/meetings/list.ts`). The workspace move turns it into `/w/<ws>/meetings`.
- `/w/<ws>/p/<key>/calendar` is the project calendar: issues plus meetings behind a "Meetings" toggle (`app/w/[ws]/p/[key]/calendar/page.tsx`). Meetings are read with `listMeetingsInRange()` (`lib/meetings/read.ts`) and rendered with the shared month/week/agenda views.
- Reusable pieces already in the repo: `MonthCalendar` (`components/ui/month-calendar.tsx`), the date helpers in `lib/projects/calendar-model.ts` (`isValidISODate`, `shiftISODate`, `entriesByDay`, `expandCalendarDays`, `calendarViewFromParam`) and `monthGrid` / `weekGrid` (`lib/schedule.ts`).
- `sectionFromPath()` will map every `/w/<ws>/meetings/*` path to the Meetings rail item once the workspace move lands, so a sub-route needs no extra shell change.

## Scope

In scope:

- A new workspace Meetings calendar route with month, week and agenda views.
- Meetings only: no issues, no issue sheet, no unscheduled tray, no drag-and-drop.
- The same filters as the Meetings list (search, kind, archived, project), kept in the URL.
- Clicking a meeting opens its detail page.
- Entry points from the list and back, preserving filters.

Out of scope for this slice:

- Recurring meetings, calendar invites or the iCalendar feed.
- Dragging a meeting to reschedule it (editing the date stays on the meeting edit page).
- Any database change: the `meetings` table already has `meeting_date`, `starts_at`, `duration_minutes`, `kind` and `archived_at`.

The project Calendar is being replaced by an issue-only timeline, so meetings leave it as part of that change (see `project-calendar-timeline-plan.md`); the meetings calendar becomes their only calendar.

## Decisions to confirm (recommended default first)

1. **Meetings in the project Calendar:** decided - the project Calendar becomes an issue-only timeline, so meetings are visible only in the meetings calendar.
2. **Placement.** Recommended: a separate route `/w/<ws>/meetings/calendar` with a List | Calendar switch, because the list and the calendar need different data and a calendar on the list page would load both. Alternative: `?view=calendar` on the existing page.
3. **Week view.** Recommended: include it, reusing the project week layout with drag disabled. Alternative: ship month + agenda first.
4. **Archived meetings.** Recommended: hidden by default, shown with the existing "Show archived" toggle (muted style).

## UX

- **View switch.** A segmented `List | Calendar` control in the `PageHeader` actions on both pages (pills with `aria-pressed`/`aria-current`, like the calendar's view toggle). Switching keeps `q`, `kind`, `archived` and `project`; the calendar adds `month`, `view` and `day`.
- **Toolbar.** Previous / next period, the period heading, Today, then the view switch (Month / Week / Agenda). A second row carries the filters: search input, kind pills, archived pill and a project select (only when the workspace has tagged meetings). A "New meeting" primary button appears when the viewer can create and has an editable agenda space, matching the list.
- **Views.**
  - Month: `MonthCalendar` with `hideToolbar`, `maxChipsPerDay={3}` and `onSelectEntry` → meeting detail. On phones the month grid becomes the agenda of the same window, exactly like the project calendar.
  - Week: the existing `WeekCalendar` with drag handlers disabled; meetings are single-day chips with their time.
  - Agenda: the existing `AgendaCalendar`, each span listed once.
- **Chip content.** Time (e.g. `10:00`, in the viewer's time zone) for timed meetings, title, and the meeting kind as a small lozenge or muted label. All-day meetings sort first and show no time.
- **Empty state.** `EmptyState` with "No meetings in this period" and a Clear filters action when filters are active, or a New meeting action otherwise.
- **Accessibility.** Toolbar buttons have labels, view/filter pills expose pressed state, entries are real buttons reachable by keyboard, and the calendar keeps `MonthCalendar`'s grid semantics.

## Routes and URL state

`/w/<ws>/meetings/calendar` (a static segment wins over the sibling `[meetingId]` dynamic route).

| Param      | Meaning                                       | Fallback            |
| ---------- | --------------------------------------------- | ------------------- |
| `month`    | `YYYY-MM` anchor                              | viewer's month      |
| `view`     | `month \| week \| agenda`                      | `month`             |
| `day`      | `YYYY-MM-DD` anchor for the week view          | today / month start |
| `q`        | title search                                  | none                |
| `kind`     | one of the meeting kinds                      | all                 |
| `project`  | project key tag filter                         | all projects        |
| `archived` | `1` shows archived meetings                   | hidden              |

Invalid values fall back exactly like the project calendar (`parseMonth`, `calendarViewFromParam`, `isValidISODate`).

## Server and data

- **Page** `app/w/[ws]/meetings/calendar/page.tsx`: same auth preamble (`getCtx`, `getBySlugScoped`, `instant = false`), viewer time zone and today, parse the URL, compute the visible grid bounds (`monthGrid` or `weekGrid`), load meetings for the workspace (optionally filtered to one project), members/spaces only if the New meeting button needs them, and render the client.
- **Query** `listMeetingsInRange(ctx, workspaceId, fromIso, toIso, opts?)` in `lib/meetings/read.ts`: workspace-scoped with optional `projectKey`, `query`, `kind` and `includeArchived`. It authorizes with the workspace-level meeting view action and scopes by `meetings.workspace_id`. Order by `meeting_date`, then all-day first, then `starts_at`, then title, so a day reads in clock order.
- **Search** reuses the escaped `ilike` pattern; move the private `likePattern` helper out of `list.ts` into `read.ts` (which `list.ts` already imports) instead of duplicating it.
- **Model** `lib/meetings/calendar-model.ts`: map `MeetingRow[]` to calendar entries (`id`, `label`, `kind: "meeting"`, `category: "doing"` to match the project calendar's meeting chips, `startDate`/`endDate` = `meetingDate`, `timeLabel` formatted in the viewer time zone), plus the month-param parsing if it is not shared.
- **Shared extraction** `lib/calendar/model.ts`: move the generic date/view helpers (`isValidISODate`, `nextISODate`, `shiftISODate`, `daysBetween`, `entriesByDay`, `CALENDAR_VIEWS`, `CalendarView`, `calendarViewFromParam`, `parseMonthParam`) out of `lib/projects/calendar-model.ts`, and re-export them from there so existing imports keep working. Issue-specific spans, drag payloads and category filters stay in `lib/projects/calendar-model.ts`.
- **No new API route**: the page is a server component; the only client calls are the existing meeting actions if "Load more" is needed (it is not, because the range is bounded).

## Components

- `components/meetings/meetings-calendar-client.tsx`: toolbar, filters, view switch and the three views; holds only display state (e.g. selected overflow popover is inside `MonthCalendar`).
- `components/meetings/meetings-view-switch.tsx`: the shared List | Calendar pills.
- `components/ui/agenda-calendar.tsx`: move `AgendaCalendar` here (it is generic), make its entry type self-contained instead of importing `CalendarDayEntry`, and update the project calendar import.
- `components/projects/calendar/week-calendar.tsx`: make `onDropEntry` / `onSchedule` optional and only mark entries draggable when a handler exists, so the meetings week view reuses the layout with no drag.

## Implementation steps

1. **Data + model (no UI).** Extend `listMeetingsInRange` with filters and ordering; move `likePattern`; add `lib/meetings/calendar-model.ts`; extract the generic calendar helpers into `lib/calendar/model.ts` with re-exports. Unit tests for range boundaries, archived, kind, search, ordering and the entry mapping.
2. **Shared view pieces.** Move `AgendaCalendar` to `components/ui`; make `WeekCalendar` drag optional. Existing project-calendar tests stay green.
3. **Meetings calendar page.** Route, `loading.tsx`, server page, client with toolbar and month/week/agenda views, meeting detail links. Component test for the views, filters and empty state.
4. **Entry point and copy.** List | Calendar switch on both pages, `en.json` + `ja.json` keys, `scripts/check-i18n.ts`, e2e spec.
5. **Docs and polish.** Update `docs/features.md` (Meetings bullet), mark this plan's status, run `pnpm biome check --write .`, `pnpm tsc --noEmit`, targeted Vitest and the meetings e2e spec.

## Testing

- **Unit (Vitest, real Postgres):** `tests/meetings/calendar-range.test.ts` for `listMeetingsInRange` (inclusive bounds, archived off/on, kind, escaped search, project filter, ordering, workspace scoping and permission) and `tests/meetings/calendar-model.test.ts` for time labels, all-day entries and month parsing.
- **Component (Testing Library):** `tests/components/meetings-calendar-client.test.tsx` for switching views, filter pills updating the URL, rendering chips and the empty state.
- **E2E (Playwright):** extend `e2e/meetings.spec.ts`: open Meetings → Calendar, see a seeded meeting, switch month/week/agenda, open a meeting and come back.
- **Checks:** `pnpm biome ci .`, `pnpm tsc --noEmit`, `scripts/check-i18n.ts`.

## i18n, mock API and docs

- **i18n:** new keys under `meetings` (`viewList`, `viewCalendar`, `calendarHint`, `calendarEmpty`, maybe `calendarTitle`), reusing `calendarView.viewMonth/viewWeek/viewAgenda/today` and the existing `meetings.kind.*`, `searchPlaceholder`, `showArchived`. Update `en.json` and `ja.json` together.
- **Mock API:** the workspace-level meetings endpoint added by `workspace-meetings-plan.md` is what the calendar demo reads; if a calendar-specific meeting shape is exposed through the mock, mirror it in `lib/mock/types.ts`, `lib/mock/api.ts` and the route doc list.
- **Docs:** this report, the Meetings bullet in `docs/features.md`, and a row in `docs/decisions.md` only if decision 1 changes the project Calendar.

## Risks

- `MonthCalendar` and `AgendaCalendar` are already used by the project calendar; the extraction must keep their props and output identical (the existing tests are the guard).
- The meetings list's upcoming/past split uses "now" for timed meetings while the calendar is purely date-based; a meeting that started earlier today is still on today's cell. That is correct for a calendar but worth stating in the hint copy.
- Archived meetings are hidden from the project calendar; the meetings calendar's archived toggle is the only place they would appear, so the chip needs a muted "Archived" affordance to avoid confusion.
