# Calendar UI review: findings and improvements

**Scope.** The project calendar at `/w/[ws]/p/[key]/calendar`: the month, week and agenda views, the toolbar and filters, the unscheduled tray, drag-and-drop scheduling and the issue sheet it opens. The review is based on the code: the route (`app/w/[ws]/p/[key]/calendar/page.tsx`), `components/projects/calendar/*`, `components/ui/month-calendar.tsx`, `lib/projects/calendar-model.ts`, `lib/projects/calendar-query.ts`, the English and Japanese strings, the ACME demo seed and the existing tests. It has **not** yet been checked in screenshots at 1280px and 390px; the layout findings below describe structure in code and should be confirmed visually before work starts.

**Status.** Nothing in this report is implemented. Findings are numbered so the proposed slices can refer to them.

## What already works

These are worth keeping while the rest changes:

- All state lives in the URL (`month`, `view`, `day`, `category`, `meetings`, `assignee`, `type`, `sprint`), so views are linkable and survive reloads.
- Issues are queried by the visible date window and filtered in SQL, not taken from the first N rows. When the 500-issue cap is hit, a banner says so.
- Week view supports drag-and-drop rescheduling with an optimistic update and rollback on failure. Agenda view lists a multi-day issue once, with its date range.
- The month grid has full keyboard navigation (arrows, Home/End, PageUp/PageDown). Small screens fall back to the agenda instead of an unreadable grid.
- An iCal feed already exists (`lib/feeds`, token managed on the account notifications page).

## Findings

### Scheduling and interaction

1. **The default view is read-only.** The month view is the default, but clicking a day does nothing on desktop (`onSelectDay` is never passed to `MonthCalendar`) and nothing can be dragged. The page hint itself says rescheduling happens "in week view". Most visitors never reach the one view that can schedule.
2. **The tray exists only in week view.** `UnscheduledTray` renders only when `view === "week"`. Month and agenda hide the list of undated issues entirely, so a project whose issues have no dates looks empty.
3. **The tray does not scale.** It is a wrapping row of pills (up to 50, no search, no sorting) placed above the week grid. With dozens of undated issues it can grow to several rows and push the week grid down the page, so the day to drop on may sit below the fold while a pill is being dragged.
4. **Drag-and-drop is mouse-only.** It uses native HTML5 drag events (`draggable`, `onDragStart`, `onDrop`). There is no touch support and no keyboard or menu alternative, and below `md` the week grid is a single column. On a phone, or for a keyboard user, there is no way to schedule anything from the calendar.
5. **Nothing can be created from the calendar.** No component under `components/projects/calendar` offers a create action, so adding work for a date means leaving the page.
6. **A drop only sets one date.** Dropping a tray issue sets `dueDate` only. Dragging an existing span moves the whole span; there is no way to resize it (change only the start or only the due date).

### Reading the grid

7. **Multi-day issues repeat on every day.** Each day of a span gets its own chip. In the month grid (`maxChipsPerDay={3}`) a long-running issue uses a slot on every day, so short items fall behind "+N", which is a bare number inside a popover.
8. **Chips are cramped.** Seven columns inside `max-w-[1200px]` leave cells roughly 150px wide. Each start-day chip packs issue key, status dot, optional time and title at 11px, so the title truncates early. The calendar does not use wide screens beyond 1200px.
9. **Overdue is not visible on the issue.** `page.tsx` computes `overdue` for every entry, but nothing renders it. The only signal is a project-wide "N overdue" badge in the filter row, which is not clickable and ignores the visible window. Done issues look the same as open ones apart from a 6px dot.
10. **Status is color only.** The dot is `aria-hidden` and there is no legend. `statusName` is passed to the month entries but never displayed. Colour-blind and screen-reader users cannot tell a To do from an In progress issue in the grid.
11. **Meetings look like in-progress issues in the month view.** Meetings are given `category: "doing"`, so they share the in-progress dot, and the month chip has no meeting icon or style (only the week view tints them with `bg-rail/60`).
12. **The agenda shows more than the month.** Month and agenda use a fixed six-row grid, and the agenda lists every entry in that window. A "December" agenda therefore includes days from late November and early January, under a heading that says December.
13. **Week view has no time axis.** Meetings carry only a text time label, so there is no distinction between all-day and timed items.
14. **The week always starts on Monday.** `monthGrid`, `weekGrid` and the weekday header are hard-coded Monday-first, ignoring locale and any preference.
15. **"Today" is highlighted using the wrong timezone.** `MonthCalendar` computes `todayISO` from `new Date()` in UTC, while the page passes the viewer's timezone-aware `today` everywhere else. For a viewer in Tokyo, between 00:00 and 09:00 local time the month grid highlights yesterday.
16. **Smaller labelling gaps.** The week heading has no year ("Dec 14 – Dec 20"), and the previous/next buttons are labelled "previous month" and "next month" even in week view.

### Navigation and filters

17. **Every click is a full server round trip.** Each control calls `router.push`, which re-renders the page and re-runs about eight queries, including the member, type and sprint lists that never change. There is no pending state (no `useTransition`), so the page looks frozen, and each toggle adds a history entry, so Back steps through filter changes.
18. **No way to jump.** The toolbar has previous, next and Today only; reaching a month six months away is six round trips.
19. **The filter row has nine controls and no structure.** Three selects, a Meetings toggle, four status pills and the overdue badge sit in one wrapping row. They are not grouped, there is no active-filter summary and no "clear filters".
20. **Choices are forgotten.** View and filters live only in the URL, so returning through the project nav resets to the unfiltered month view.
21. **The iCal feed is not discoverable.** The calendar page does not mention or link to the feed that exists under account notifications.

### Mobile

22. **Phones lose the month overview.** Below `md` the month view is replaced by the agenda, which is the right fallback. But `MonthCalendar`'s own small-screen mode (day dots plus a selected-day list) is unreachable on this route, because its wrapper is `hidden md:block`, so a phone gets a long list with no month context.
23. **Week view on a phone is a seven-section scroll** with no drag, so it only reads.

### Data limits

24. **Which 500 issues you see is arbitrary.** `collectCalendarIssues` pages in `created` order up to 500 and sets `truncated`; the banner says to narrow the window but does not say which days are incomplete.
25. **Meeting times use a fixed `en-GB` formatter** instead of the viewer's locale.

### Demo data and tests

26. **The ACME demo looks empty by design of its data.** The seed gives dates to only a handful of issues and adds one meeting (today), so most open issues are undated and visible only in the week-view tray.
27. **Coverage stops at navigation and filters.** `e2e/calendar.spec.ts` covers month navigation, the status filter, week/agenda URL state and the meeting toggle. Nothing exercises drag-and-drop, the tray, the overdue count or timezone edges, and the unit tests cover only the date model.

## Proposed improvements

Three slices, smallest first. Each is independent of the next.

### Slice 1: correctness and legibility (small)

- Pass `today` into `MonthCalendar` instead of computing it from UTC (15).
- Render overdue on the entry (red date or icon, using the existing `overdue` flag), dim and strike through done issues, and make the badge a button that applies an "overdue" filter (9).
- Show the status name as a tooltip or label, and add a one-line legend for the dot colours (10).
- Give meetings their own icon and neutral colour in every view instead of the "doing" dot (11).
- Fix the aria labels and the week heading year (16), and use the viewer's locale for meeting times (25).
- Limit the agenda to days inside the selected month, or label the extra days as outside it (12).

### Slice 2: make the calendar a place to schedule (medium)

- Make month cells interactive: click a day to open a day panel listing its items with a "New issue" action pre-filled with that date, and add a drag target to month cells as well (1, 5).
- Replace the tray with a collapsible side panel available in every view, with search, sort and "show more" paging; keep drag from it (2, 3).
- Add a "Schedule…" menu or date picker to tray rows and chips, reusing the due-date picker, so scheduling works on touch and from the keyboard (4, 22, 23).
- Add edge handles so a span can be resized, changing only its start or only its due date (6).
- Draw spans as one continuous bar across each week row rather than a chip per day (7).

### Slice 3: navigation, filters and persistence (medium)

- Navigate with `router.replace` inside `useTransition`, show a pending indicator, and keep the static option lists out of the per-navigation payload (17).
- Add a month/date picker to the heading and keyboard shortcuts (T, arrows) for prev/next/today (18).
- Group the filter row (people and scope, status, display), show an active-filter count with "Clear" (19).
- Remember the last view and filters per project (20), and link the calendar feed from the page toolbar (21).
- Add a Sunday-first option alongside the Monday-first default (14) and widen the container for the month grid (8).
- Name the days left out when the 500-issue cap is reached, and order the capped set by date rather than creation time (24).

### Tests to add with each slice

Drag from the tray to a day and from a day to another day (27); the day panel and quick-create; the "today" highlight at `Asia/Tokyo` just after local midnight (15); overdue and done rendering (9); the 500-issue banner (24).

## Suggested next slice

Slice 1 plus the day panel from slice 2 (findings 1, 5, 9, 10, 11, 15). They are contained changes that fix a real bug and make the default month view useful without changing the data model or the drag-and-drop code.
