# Phase 7 UI confirmation checklist

Wiki spaces, pages and issue integration. Review at **1280px** and **390px**; tick when the layout, labels, states and interactions are correct. `Data` shows whether a screen reads real Postgres data.

## Wiki home and spaces

| Done | Page / surface                | Route / location                | Data | Notes                                                            |
| ---- | ----------------------------- | ------------------------------- | ---- | ---------------------------------------------------------------- |
| [ ]  | Wiki home                     | `/w/[ws]/wiki`                   | real | Space list with icon, description, page count; create-space form |
| [ ]  | Space overview                | `/w/[ws]/wiki/[space]`           | real | Page tree with nesting; create page, add child, settings link    |
| [ ]  | Page tree drag                | Space overview sidebar          | real | Drag to reorder; drop inside a page to nest; move is same-space  |
| [ ]  | Create page + templates       | Space overview dialog           | real | Title + template picker; new page seeds from the template        |

## Page view

| Done | Page / surface            | Route / location                            | Data | Notes                                                                                          |
| ---- | ------------------------- | ------------------------------------------- | ---- | ---------------------------------------------------------------------------------------------- |
| [ ]  | Rendered content          | `/w/[ws]/wiki/[space]/[pageId]`              | real | 760px reading column; headings, tables, code, callouts, task lists, images                      |
| [ ]  | Outline                   | Page view sidebar                           | real | h2/h3 entries, hover to jump                                                                    |
| [ ]  | Related issues            | Page view section                           | real | `KEY-N` refs from the page as chips with live status; click opens the issue                    |
| [ ]  | Page comments             | Page view comments section                  | real | Post, reply, resolve, delete (author/moderator); anchored comments show the quoted text         |
| [ ]  | Comment on selection      | Select text in rendered content             | real | Floating "Comment on selection" button; dialog quotes the selection; clears on scroll           |
| [ ]  | Attachments               | Page view attachments                       | real | Upload, list, preview, delete (Phase 5 service)                                                  |
| [ ]  | Page actions              | Page header                                 | real | Edit, history, star, archive (with confirm)                                                     |

## Page editor

| Done | Page / surface        | Route / location                      | Data | Notes                                                                            |
| ---- | --------------------- | ------------------------------------- | ---- | -------------------------------------------------------------------------------- |
| [ ]  | Editor                | `/w/[ws]/wiki/[space]/[pageId]/edit`  | real | TipTap toolbar, 760px column, image upload; draft indicator while editing         |
| [ ]  | Publish               | Editor save bar                       | real | Explicit publish creates a version; draft survives reload                         |
| [ ]  | Conflict warning      | Publish while page changed elsewhere  | real | Warns when the base version is stale; resolve before saving                       |
| [ ]  | Version history       | `/w/[ws]/wiki/[space]/[pageId]/history` | real | Version list, diff against current, restore (creates a new version)              |

## Space settings

| Done | Page / surface        | Route / location                  | Data | Notes                                                                          |
| ---- | --------------------- | --------------------------------- | ---- | ------------------------------------------------------------------------------ |
| [ ]  | General               | `/w/[ws]/wiki/[space]/settings`   | real | Name, emoji, description, default access; key is read-only                     |
| [ ]  | Access                | Space settings                    | real | Per-member role select and remove; non-managers see a read-only page with alert |
| [ ]  | Archived pages        | Space settings                    | real | Restore archived pages                                                        |
| [ ]  | Danger zone           | Space settings                    | real | Archive space with confirm; space leaves the wiki tree                         |

## Issue page integration

| Done | Page / surface            | Route / location        | Data | Notes                                                        |
| ---- | ------------------------- | ----------------------- | ---- | ------------------------------------------------------------ |
| [ ]  | "Mentioned in" section    | `/w/[ws]/issues/[KEY-N]` | real | Wiki pages referencing the issue link back; hidden when empty |
| [ ]  | Chip round-trip           | Issue ↔ wiki page       | real | Chip on the wiki page opens the issue; backlink opens the page |

## Sign-off

- [ ] Desktop (1280px) reviewed
- [ ] Phone (390px) reviewed for page view and editor
- [ ] Empty, loading and error states reviewed
- [ ] Warm Paper tokens only (no raw hex, no `dark:` classes)

Notes: _(add anything that needs fixing here)_
