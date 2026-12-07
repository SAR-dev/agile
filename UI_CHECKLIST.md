# Phase 9 UI confirmation checklist

Board, list views, search and command palette. Reviewed at **1280px**; tick when the layout, labels, states and interactions are correct. `Data` shows whether a screen reads real Postgres data.

## Board

| Done | Page / surface         | Route / location          | Data | Notes                                                                                                  |
| ---- | ---------------------- | ------------------------- | ---- | ------------------------------------------------------------------------------------------------------ |
| [ ]  | Active sprint header   | `/w/[ws]/p/[key]/board`   | real | Real sprint name, dates, days left, goal, points; "No active sprint" state when none; Complete sprint  |
| [ ]  | Kanban columns         | Board page                | real | To do / In progress / Done columns with counts, drag between columns with optimistic update            |
| [ ]  | Issue cards            | Board columns             | real | ~64px cards: type dot, key, title, labels, blocked badge, priority, points, assignee avatar            |
| [ ]  | Quick filters          | Board toolbar             | real | Assignee, label, type, epic and text filters narrow the board                                          |
| [ ]  | Inline create          | Column `+ Create`         | real | Row expands in place and adds the issue to the column's status                                         |
| [ ]  | Selected issue panel   | `?selected=ENG-42`        | real | Slide-over with detail, status/assignee editing, close with Esc                                        |

## List view

| Done | Page / surface        | Route / location           | Data | Notes                                                                                                |
| ---- | --------------------- | -------------------------- | ---- | ---------------------------------------------------------------------------------------------------- |
| [ ]  | Issue table           | `/w/[ws]/p/[key]/issues`   | real | Sortable columns, row click opens the panel, key/status/priority/assignee/points/labels/updated      |
| [ ]  | Sort and group by     | Filter bar                 | real | Sort by priority; group by status, assignee or epic renders section headers                          |
| [ ]  | Column visibility     | Filter bar → Columns       | real | Toggle columns; table col-span follows                                                               |
| [ ]  | Built-in saved filters| Filter bar → Saved         | real | My open issues / Blocked / Bugs apply their chip sets                                                |
| [ ]  | Save current filter   | Filter bar → Saved → Save… | real | Dialog names the active chips + search; persists per project in this browser and restores on click   |
| [ ]  | Filter chips          | Filter bar                 | real | Open, Only my issues, Blocked, High priority, Bugs toggle                                             |

## Search and command palette

| Done | Page / surface      | Route / location     | Data | Notes                                                                                                     |
| ---- | ------------------- | -------------------- | ---- | --------------------------------------------------------------------------------------------------------- |
| [ ]  | Search page         | `/w/[ws]/search`     | real | FTS across issues + pages, tabs (All/Issues/Pages), filters by project/space/type/status/assignee          |
| [ ]  | Exact key redirect  | `/w/[ws]/search?q=ENG-42` | real | Typing a full issue key jumps straight to the issue                                                       |
| [ ]  | Issue results       | Search results       | real | Key, title, snippet, status lozenge, assignee, project                                                    |
| [ ]  | Page results        | Search results       | real | Title, path, snippet, space, editor, date; spaces you cannot view are excluded                            |
| [ ]  | Empty state         | Search results       | real | "No results" wording when nothing matches                                                                 |
| [ ]  | Command palette     | `⌘K` or `/` or top-bar search | real | FTS groups (Issues, Pages, Projects) plus jump actions (New issue, Go to board/backlog/issues/wiki/…)  |
| [ ]  | Create from palette | Palette → New issue (`C`) | real | Global create dialog pre-set to the current project, workspace people as assignees                      |

## Shortcuts and shell

| Done | Page / surface       | Route / location         | Data | Notes                                                                                                  |
| ---- | -------------------- | ------------------------ | ---- | ------------------------------------------------------------------------------------------------------ |
| [ ]  | Global shortcuts     | Any `/w/[ws]` page       | real | `⌘K`/`/` palette, `C` create, `G B` board, `G I` issues, `G W` wiki, `E` edit, `Esc` close             |
| [ ]  | Shortcuts dialog     | `?` anywhere             | real | Lists exactly the shortcuts that exist (no phantom `A`/`S`/`Y`)                                        |
| [ ]  | Top-bar search       | Top bar                  | real | Search button and `+ Create` open the palette/dialog                                                   |
| [ ]  | STARRED sidebar      | Sidebar                  | real | Starred projects and spaces appear with links; empty section hidden when nothing is starred            |
| [ ]  | Notifications bell   | Top bar                  | real | Unread count, recent items, mark read, link to inbox (extracted to its own component)                  |

## Notes

- Board drag, quick-filter interactions, palette keyboard navigation and the save-filter dialog need a manual pass — they are behavior, not layout.
- The AI toggle on the search page still reads `ai_settings.enabled` (false by default) and lights up in Phase 10.
