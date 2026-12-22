# Filters inventory

Every page and section that offers filtering, with the controls it has today.
The purpose is the planned "Filters" modal: keep the search box inline and move
everything else that filters a list into one dialog per page.

Gathered by reading the filter components, the pages' `searchParams`, and the
server filter models (December 2026). Routes are shown relative to the app root.

## How to read this

| Kind | Meaning |
| --- | --- |
| **Search** | Free-text search. Stays inline; not part of the modal. |
| **Filter** | Narrows the result set. Candidate for the modal. |
| **Toggle** | A boolean filter (mine, blocked, archived, overdue, watching…). Candidate for the modal. |
| **Range** | Date or date-range filter. Candidate for the modal. |
| **View** | Switches the report/view/tab shown. Not a filter; stays in the header. |
| **Sort / Group / Columns** | Display options, not filters. Stay in the toolbar (or a "Display" menu). |
| **Saved** | Saved filter/view management. Stays where it is (it acts on the filter set). |

"URL" means the value lives in the query string (shareable, server-executed).
"Client" means it only filters already-loaded rows in the browser.

## Summary

- **Issues list** already has a **Filters** button (`components/issues/filter-bar.tsx`)
  with an aria-label and no dialog behind it - it is the intended entry point.
- **Board** and **Backlog** have their own toolbars with per-filter dropdowns/selects,
  no shared modal.
- **Reports**, **Meetings** and the **Project calendar** keep their filters inline in a
  row of selects, pills and date inputs.
- **Wiki** indexes, the page tree, **Admin** pages and the workspace picker have
  simple text/select filters.
- Repeating filter dimensions across pages: assignee, status/category, type, label,
  sprint, release, component, project, space, date range, and the flags
  mine/open/blocked/watching/archived/overdue.

## Issues, Board, Backlog (project scope)

All three share the server filter model in `lib/issues/page-filters.ts`
(URL params): `q`, `open=1`, `blocked=1`, `assignee` (`me` or a user id),
`watching=1`, `type`, `status`, `category` (`todo|doing|done`), `sprint`,
`release`, `component`, `parent`, `label` (comma-separated ids), `priorities`
(comma-separated), `dueFrom`, `dueTo`, `dueBefore`, `due=none`,
`cf_<fieldId>` (custom field), `sort`.

### `/w/[ws]/p/[key]/issues` - issue list

| Section | Kind | Filter | Today | State |
| --- | --- | --- | --- | --- |
| Toolbar | Search | Free text and JQL-lite (`q`) | Search input | URL |
| Sheet | Toggle | Open, Mine, Watching, Blocked, High priority, Bugs | Toggles | URL |
| Sheet | Filter | Assignee, Status, Type, Sprint, Release, Component | Single select | URL |
| Sheet | Filter | Label (any of) | Multi-select | URL (`label`) |
| Sheet | Filter | Due from / to | Date inputs | URL (`dueFrom`, `dueTo`) |
| Toolbar | Filter | Category, parent, priorities, due before, no due date, custom fields | URL / saved filter only; removable chip | URL |
| Toolbar | Sort | Updated, Created, Priority, Due date | Dropdown | URL (`sort`) |
| Toolbar | Group | None, Status, Assignee, Epic, Release, Component | Dropdown | Client |
| Toolbar | Columns | Key, Summary, Status, Assignee, Points, Labels, Checklist, Updated | Dropdown | Client (`cols`) |
| Toolbar | Saved | Built-in (Mine, Blocked, Bugs, Watching) + server-saved views (share/delete) | Menus + save dialog | Server |

Source: `components/issues/filter-bar.tsx`, `app/w/[ws]/p/[key]/issues/issues-client.tsx`,
`lib/issues/filter-model.ts`, `lib/issues/page-filters.ts`.

### `/w/[ws]/p/[key]/board` - board

| Section | Kind | Filter | Today | State |
| --- | --- | --- | --- | --- |
| Toolbar | Filter | Scope: Active sprint / Backlog / All | Toggle group | URL (`scope`) |
| Toolbar | Search | Free text | Input | URL (`q`) |
| Toolbar | Filter | Assignee | Dropdown | URL (`assignee`) |
| Toolbar | Filter | Label | Dropdown | URL (`label`) |
| Toolbar | Filter | Type (story, task, bug, epic) | Dropdown | URL (`type`) |
| Toolbar | Filter | Epic | Dropdown | URL (`epic`) |
| Toolbar | Toggle | My issues | Toggle | URL (`mine=1`) |
| Toolbar | Toggle | Blocked | Toggle | URL (`blocked=1`) |
| Toolbar | Group | None / Assignee / Epic | Toggle group | URL (`group`) |
| Columns | - | No per-column filters; grouped swimlanes only | - | - |

The loaded issues are also filtered in the browser with the shared predicate
(`lib/issues/filter-model.ts`), so the board reacts without a round trip while
the URL keeps the state. Source: `app/w/[ws]/p/[key]/board/board-toolbar-client.tsx`,
`board-client.tsx`, `lib/issues/saved-view-params.ts`.

### `/w/[ws]/p/[key]/backlog` - backlog

| Section | Kind | Filter | Today | State |
| --- | --- | --- | --- | --- |
| Toolbar | Search | Free text | Input | URL (`q`) |
| Toolbar | Filter | Assignee | Select | URL (`assignee`) |
| Toolbar | Filter | Label | Select | URL (`label`) |
| Toolbar | Filter | Type | Select | URL (`type`) |
| Toolbar | Toggle | My issues | Toggle | URL (`mine`) |
| Toolbar | Toggle | Blocked | Toggle | URL (`blocked`) |
| Toolbar | Saved | Saved views (select, save current, delete) | Menu | Server |
| Sections | - | Backlog and each sprint are sections; no per-section filters | - | - |

Source: `app/w/[ws]/p/[key]/backlog/backlog-toolbar.tsx`, `backlog-types.ts`.

## Reports

### `/w/[ws]/reports`

One filter bar shared by every report view.

| Section | Kind | Filter | Today | State |
| --- | --- | --- | --- | --- |
| Filter bar | Filter | Project | Select | URL (`project`) |
| Filter bar | Filter | Issue type | Select | URL (`type`) |
| Filter bar | Range | From / To dates | Date inputs | URL (`from`, `to`) |
| Filter bar | Filter | Assignee | Select (now last) | URL (`assignee`) |
| View tabs | View | Aging WIP, Cycle & lead time, Throughput, Created vs resolved, Time in status, Workload, Sprint commitment, Estimate accuracy | Tabs | URL (`view`) |

Each view renders its own section (stats, chart, table, CSV); none adds extra
filters. There is no search box on this page. Source:
`components/reports/report-filter-bar.tsx`, `app/w/[ws]/reports/page.tsx`,
`app/w/[ws]/reports/report-sections.tsx`.

## Meetings

### `/w/[ws]/meetings` - meeting list

| Section | Kind | Filter | Today | State |
| --- | --- | --- | --- | --- |
| Toolbar | Search | Free text | Input | URL (`q`) |
| Toolbar | Filter | Kind: Standup, Planning, Retro, Review, Other | Pills | URL (`kind`) |
| Toolbar | Filter | Project | Select | URL (`project`) |
| Toolbar | Toggle | Show archived | Pill | URL (`archived=1`) |
| Sections | - | Upcoming (grouped by day) and Past; both paginated with Load more | - | - |

Source: `components/meetings/meetings-client.tsx`, `app/w/[ws]/meetings/page.tsx`.

### `/w/[ws]/meetings/calendar` - meetings calendar

| Section | Kind | Filter | Today | State |
| --- | --- | --- | --- | --- |
| Toolbar | View | List / Calendar switch | Links | URL (route) |
| Calendar toolbar | View | Month / Week | Pills | URL (`view`) |
| Calendar toolbar | View | Previous / next period, Today | Buttons | URL (`month`, `date`) |
| Filter row | Search | Free text | Input | URL (`q`) |
| Filter row | Filter | Kind: Standup, Planning, Retro, Review, Other | Select | URL (`kind`) |
| Filter row | Filter | Project | Select | URL (`project`) |
| Filter row | Toggle | Show archived | Pill | URL (`archived=1`) |
| Month view | - | Month grid (desktop) / agenda (phone), showing the month's days | - | - |
| Week view | - | Seven-day Outlook-style grid, plus a phone agenda | - | - |

Source: `components/meetings/meetings-calendar-client.tsx`,
`meetings-calendar-filters.tsx`, `app/w/[ws]/meetings/calendar/page.tsx`.

## Project calendar

### `/w/[ws]/p/[key]/calendar` - timeline of dated issues

| Section | Kind | Filter | Today | State |
| --- | --- | --- | --- | --- |
| Filter row | Filter | Status category: All / To do / In progress / Done | Pills | URL (`category`) |
| Filter row | Toggle | Overdue (count) | Pill | URL (`overdue=1`) |
| Filter row | Filter | Assignee | Select | URL (`assignee`) |
| Filter row | Filter | Type | Select | URL (`type`) |
| Filter row | Filter | Sprint | Select | URL (`sprint`) |
| Filter row | - | Clear filters link when any is set | - | - |

Source: `components/projects/timeline/timeline-filters.tsx`,
`timeline-params.ts`, `app/w/[ws]/p/[key]/calendar/page.tsx`.

## Baselines

### `/w/[ws]/p/[key]/baselines`

| Section | Kind | Filter | Today | State |
| --- | --- | --- | --- | --- |
| Header | Filter | Choose a baseline to diff against the current issues | Select | URL (`baseline`) |
| Diff view | - | The chosen baseline's added/removed/changed issues | - | - |
| Actions | - | Create snapshot, delete a baseline | Buttons | - |

Source: `app/w/[ws]/p/[key]/baselines/page.tsx`, `baselines-client.tsx`.

## Wiki

### `/w/[ws]/wiki/pages` - workspace page index

| Section | Kind | Filter | Today | State |
| --- | --- | --- | --- | --- |
| Header | Search | Free text | Input | URL (`q`) |
| Header | Sort | Updated, Title, Tree | Links | URL (`sort`) |
| Footer | Pages | Previous / next | Links | URL (`page`) |

Source: `components/wiki/page-index.tsx`, `app/w/[ws]/wiki/pages/page.tsx`.

### `/w/[ws]/wiki/[space]/pages` - space page index

Same controls as the workspace index, scoped to one space.
Source: `app/w/[ws]/wiki/[space]/pages/page.tsx`.

### `/w/[ws]/wiki/[space]/labels` - labels

| Section | Kind | Filter | Today | State |
| --- | --- | --- | --- | --- |
| Form | Search | Free text over label names | Input (`q`) | URL |
| Form | Filter | Selected label (shows the pages carrying it) | Link per label (`label`) | URL |
| Lists | - | Labels list + pages list (both already ACL-filtered) | - | - |

Source: `app/w/[ws]/wiki/[space]/labels/page.tsx`.

### Wiki sidebar - page tree

| Section | Kind | Filter | Today | State |
| --- | --- | --- | --- | --- |
| Tree header | Search | Free text over page titles | Input | Client |

Matches and their ancestors stay expanded while filtering.
Source: `components/wiki/page-tree.tsx`.

### `/w/[ws]/wiki/[space]/[pageId]/history` - page history

| Section | Kind | Filter | Today | State |
| --- | --- | --- | --- | --- |
| Version bar | Filter | Which version to show | Selector | URL (`v`) |
| Version bar | Pages | Older / newer versions | Links | URL (`page`) |

Source: `app/w/[ws]/wiki/[space]/[pageId]/history/page.tsx`.

## Workspace, admin and other pages

| Page | Section | Kind | Filter | Today | State |
| --- | --- | --- | --- | --- | --- |
| `/w` workspace picker | List | Search | Name or slug | Input | Client |
| `/admin/audit` | Toolbar | Search | Action text | Input | URL (`action`) |
| `/admin/users` | Toolbar | Search | Name or email | Input | URL (`q`), filtered server-side |
| `/w/[ws]` home | View tabs | View | Assigned, Watching, Mentions, Sprints, Recent, Starred, Activity, Saved | Links | URL (`view`) |
| `/w/[ws]/dashboard` | - | - | No filters | - | - |
| `/w/[ws]/projects` | Header | Toggle | Show archived | Toggle | Client |
| `/w/[ws]/todos` | Lists | Section | Open items + collapsed Done | - | - |
| `/w/[ws]/notifications` | - | - | No filters | - | - |
| `/w/[ws]/people/[userId]` | - | - | No filters (profile) | - | - |
| `/w/[ws]/p/[key]/triage` | Queue | - | No filters (accept/decline/merge/snooze actions only) | - | - |
| `/w/[ws]/p/[key]/epics`, `/sprints`, `/roadmap`, `/releases`, `/overview`, `/docs` | - | - | No filters | - | - |
| `/w/[ws]/issues/[KEY-N]` | Tabs | View | Comments / Activity | Tabs | - |

## Excluded: search surfaces

The plan keeps search inline and out of the modal, so these are listed only to
draw the line:

- `/w/[ws]/search` - global search: `q` plus `project`, `space`, `type`, `status`,
  `assignee` and `sort`. It is itself a search form across issues and wiki pages.
- The command palette / "Search or jump to" in the top bar.
- Issue pickers inside dialogs (link issue, merge duplicate, issue chips) - they
  search one target, they do not filter a page.

## Reusable modal groups

If one filter dialog is shared across pages, these are the groups worth building:

| Group | Fields | Pages that need it |
| --- | --- | --- |
| People | Assignee | Issues, Board, Backlog, Reports, Meetings, Project calendar, Admin users |
| Status | Status, category | Issues, Board, Backlog, Project calendar |
| Type | Issue type | Issues, Board, Backlog, Reports, Project calendar |
| Project / space | Project, wiki space | Issues (fixed by route), Reports, Meetings, Search |
| Planning | Sprint, release, component | Issues, Board, Backlog, Project calendar |
| Dates | From / to, due from / to / before, no due date, overdue | Issues, Reports, Project calendar |
| Flags | Open, mine, blocked, watching, archived, show done | Issues, Board, Backlog, Meetings, Projects |
| Labels | One or more labels | Issues, Board, Backlog |
| Custom fields | `cf_<fieldId>` values | Issues, Board, Backlog |
| Saved | Saved filters / views | Issues, Board, Backlog |

Sort, group, columns and view tabs are not filters: keep them in the toolbar
(or a separate "Display" menu), not in the modal.

## Notes for the implementation

- `components/issues/filter-bar.tsx` already renders the **Filters** button
  (`aria-label={t("filterMoreFilters")}`) with no handler - the natural anchor
  for the issues list modal.
- Board and Backlog do not use `FilterBar`; they would either adopt it (with
  the same dialog) or get the dialog through their own toolbars.
- Most filter state is already in the URL and executed server-side, so the
  modal can be a pure form that writes params - except the client-only ones
  (board post-load filtering, projects archived toggle, wiki tree filter,
  workspace picker search, admin users search).
- Counts matter: Issues, Board, Backlog, Triage and Team already show counts
  elsewhere; a modal could show per-option counts only where the server
  already returns totals (avoid new queries just for the dialog).

## Implementation update

Steps 1-6 of the plan are in: `components/ui/filter-sheet.tsx` (`FilterSheet`,
`ActiveFilterChips`, `FilterField`) now backs the filters for the Board,
Backlog, Meetings list and calendar, Project calendar, Reports and the Issues
list (the chips the toolbar already had). Step 7 - the Issues sheet's new
fields (assignee, status, category, type, sprint, label, priority, due dates,
parent, custom fields) - is still open; those remain URL-only for now.
