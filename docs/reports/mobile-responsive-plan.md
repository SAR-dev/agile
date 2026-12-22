# Mobile responsive fix plan

Based on the 390×844 screenshots in `docs/reports/mobile/` and a read of the components behind them.
The responsive fixes below are not implemented yet.

## Constraints

From the `design-system` skill: the product is responsive, not mobile-first. Desktop must look unchanged, so
scope changes with `max-sm:` / `max-md:`. No touch-only flows and no oversized tap targets.

## Summary

No page scrolls sideways. The problems are lost space: controls push content down, and the 52px rail plus
page padding leave about 298px of 390 for content.

| Priority | Screen | Problem | Effort |
| --- | --- | --- | --- |
| P1 | Roadmap | Timeline is about 100px wide, names are cut, page is taller than the screen | M |
| P1 | Issues list | Data starts past mid-screen; Status is off-screen | M |
| P1 | Reports | Issue titles cut to about 12 characters | S |
| P2 | Board, Backlog | Toolbars and headers use 3 to 5 rows | M |
| P2 | Issue detail | Header actions wrap, leaving two stray buttons | S |
| P2 | Wiki, Sprints | Table columns are clipped | S |
| P3 | Home, Meetings | Small wrapping and duplication issues | S |
| Decide | All | Rail takes 13% of the width | L |

## P1

### Roadmap (`06-roadmap.png`)
- `roadmap/page.tsx` uses `h-[calc(100dvh-44px)]`. That subtracts the top bar (44px) but not the phone section
  menu (41px). Below `md`, subtract 85px.
- `gantt-timeline-grid.tsx` caps the tree at `50vw`. Below `sm` use about `40vw`, and hide the per-row add button
  and `0/1` count so names get that room. Keep "Add epic".
- `roadmap-toolbar.tsx`: keep search inline and move Epic, Type, Status and Assignee into the existing
  `FilterSheet`, as the design system already asks.
- Hide the drag instructions below `sm`.

### Issues list (`04-issues.png`)
- `issues-client.tsx`: below `sm`, keep "Create issue" and move Export CSV and Snapshot baseline into a `⋯` menu.
  Hide "Select a row…".
- `filter-bar.tsx`: put search and Filters on one row; put Sort, Group, Columns and Saved on a second row
  as icon buttons with `aria-label`.
- `issues-table.tsx`: below `sm`, hide Type and show the type dot and status lozenge with the summary.
  Desktop column preferences stay as they are.

### Reports (`12-reports.png`)
- `aging-list.tsx`: the age column is a fixed `w-24`. Use `w-auto` below `sm`, and let the title wrap to a second
  line (replace `h-9` with `min-h-9 py-1`, and `truncate` with `line-clamp-2`).

## P2

### Board (`02-board.png`)
- Put "Start sprint" and "Create sprint" in the title row or a `⋯` menu.
- Put scope (Backlog / Active / All) in one row, and Views next to Filters.
- Move Group by into the `⋯` menu below `sm`. Target: first card above y = 300 (now about 416).
- The cut-off next column is intended horizontal scrolling. Leave it.

### Backlog (`03-backlog.png`)
- Search, Filters and Views on one row (`backlog-toolbar.tsx`).
- `sprint-section-header.tsx`: hide the goal below `sm` and keep "Start sprint" at the right of the name.
  There are also two start buttons on screen (page header and section); hide the page one below `sm`.
- `backlog-row.tsx`: the type dot sits on the first line, away from its title. Move it next to the key on the
  title line below `sm`.

### Issue detail (`05-issue.png`)
- `issue-header.tsx`: below `sm`, show Watch and `⋯`, and move Create branch, copy link and copy key into the menu.

### Wiki and Sprints (`08-wiki.png`, `07-sprints.png`)
- Below `sm`, hide the less important columns: Key (spaces), Author (recent pages), Goal (sprints).
  Keep the page count visible.
- Reduce the height of the two empty boxes (Starred, My drafts).

## P3
- Home (`01-home.png`): long epic names push the status onto a new line. Truncate the epic lozenge.
- Meetings (`09-meetings.png`): "New meeting" appears twice when the list is empty. Keep the empty-state button.
- Login and To-do: no change needed.

## Announcement banner arrows (built on `develop`)

Several live announcements now share one banner, with previous and next arrows and a `1 / 3` counter,
newest first, up to 10.

On a phone the arrows and counter take about 110px of 390, so long messages wrap onto more lines and push the
page down: a 118-character message makes the banner 84px tall at 360px. The screenshots here have no announcement
showing. To do:

- Capture the board at 360px and 390px with three live announcements, one of them long, in English and Japanese.
- If the banner gets taller than two lines, hide the counter below `sm` or lower the 500-character limit.
- The roadmap height fix above must also subtract `--banner-height` as well as the two header offsets.

## Decision needed: the rail

Below `md` there are two navigation controls: the icon rail and the section dropdown. Hiding the rail and
opening its items from a menu button in the top bar would widen content from about 298px to 350px.
It changes navigation everywhere (including e2e tests and the docs), so decide before starting.
Recommendation: do P1 and P2 first, then re-take the screenshots and judge.

## Order of work
1. Roadmap height bug and Reports list (small, isolated).
2. A shared "overflow actions" pattern, added to `/showcase`, then used on Issues, Board and Issue detail.
3. Toolbars and table columns.
4. P3, then the rail decision.

## How to verify
- Check each page at 360px and 390px in English and Japanese, and at 1280px for no desktop change.
- Re-take the screenshots into `docs/reports/mobile/`.
- Run `pnpm biome ci .`, `pnpm tsc --noEmit`, `pnpm vitest run` and `pnpm e2e`.

## Gaps in the current screenshots
- `11-dashboard.png` is identical to `01-home.png` because `/dashboard` redirects to Home. Remove it.
- Not captured: open menus and dialogs, the issue side panel, a wiki page and editor, admin pages,
  meetings with data, Japanese. Review these before calling mobile done.
