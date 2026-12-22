# Mobile UI review

Viewport-only screenshots of the main app pages at **390×844** (iPhone-class width, touch
emulation, reduced motion, English UI), taken on 2026-12-22 against a locally running
production build with the demo workspace seeded.

Every image is exactly what the viewport shows (no full-page scroll capture). The image path
is listed under each page so it can be opened directly.

| # | Page | Route | Image |
| - | ---- | ----- | ----- |
| 00 | Login | `/login` | `docs/reports/mobile/00-login.png` |
| 01 | Workspace home | `/w/demo` | `docs/reports/mobile/01-home.png` |
| 02 | Board | `/w/demo/p/DEMO/board` | `docs/reports/mobile/02-board.png` |
| 03 | Backlog | `/w/demo/p/DEMO/backlog` | `docs/reports/mobile/03-backlog.png` |
| 04 | Issues list | `/w/demo/p/DEMO/issues` | `docs/reports/mobile/04-issues.png` |
| 05 | Issue detail | `/w/demo/issues/DEMO-1` | `docs/reports/mobile/05-issue.png` |
| 06 | Roadmap | `/w/demo/p/DEMO/roadmap` | `docs/reports/mobile/06-roadmap.png` |
| 07 | Sprints | `/w/demo/p/DEMO/sprints` | `docs/reports/mobile/07-sprints.png` |
| 08 | Wiki | `/w/demo/wiki` | `docs/reports/mobile/08-wiki.png` |
| 09 | Meetings | `/w/demo/meetings` | `docs/reports/mobile/09-meetings.png` |
| 10 | To-dos | `/w/demo/todos` | `docs/reports/mobile/10-todos.png` |
| 11 | Dashboard | `/w/demo/dashboard` | `docs/reports/mobile/11-dashboard.png` |
| 12 | Reports | `/w/demo/reports` | `docs/reports/mobile/12-reports.png` |

## Notes

- The rail collapses to an icon strip at this width; pages keep their sticky top bar.
- Kanban lanes (Board) scroll horizontally by design; the card cut at the right edge is the
  next lane, not an overflow bug.
- The Roadmap keeps its tree column with the timeline to its right.
- No horizontal page overflow was observed on any captured page.

## Login

Path: `docs/reports/mobile/00-login.png`

![Login](./mobile/00-login.png)

## Workspace home

Path: `docs/reports/mobile/01-home.png`

![Workspace home](./mobile/01-home.png)

## Board

Path: `docs/reports/mobile/02-board.png`

![Board](./mobile/02-board.png)

## Backlog

Path: `docs/reports/mobile/03-backlog.png`

![Backlog](./mobile/03-backlog.png)

## Issues list

Path: `docs/reports/mobile/04-issues.png`

![Issues list](./mobile/04-issues.png)

## Issue detail

Path: `docs/reports/mobile/05-issue.png`

![Issue detail](./mobile/05-issue.png)

## Roadmap

Path: `docs/reports/mobile/06-roadmap.png`

![Roadmap](./mobile/06-roadmap.png)

## Sprints

Path: `docs/reports/mobile/07-sprints.png`

![Sprints](./mobile/07-sprints.png)

## Wiki

Path: `docs/reports/mobile/08-wiki.png`

![Wiki](./mobile/08-wiki.png)

## Meetings

Path: `docs/reports/mobile/09-meetings.png`

![Meetings](./mobile/09-meetings.png)

## To-dos

Path: `docs/reports/mobile/10-todos.png`

![To-dos](./mobile/10-todos.png)

## Dashboard

Path: `docs/reports/mobile/11-dashboard.png`

![Dashboard](./mobile/11-dashboard.png)

## Reports

Path: `docs/reports/mobile/12-reports.png`

![Reports](./mobile/12-reports.png)
