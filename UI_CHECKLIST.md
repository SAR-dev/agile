# Phase 7 UI confirmation checklist

Wiki spaces, pages and issue integration. Reviewed at **1280px** from the screenshot run (`pnpm screenshots`, 38/38 routes, 0 failures); tick when the layout, labels, states and interactions are correct. `Data` shows whether a screen reads real Postgres data.

## Wiki home and spaces

| Done | Page / surface          | Route / location       | Data | Notes                                                                                                           |
| ---- | ----------------------- | ---------------------- | ---- | --------------------------------------------------------------------------------------------------------------- |
| [x]  | Wiki home               | `/w/[ws]/wiki`         | real | Space card with icon, key, description, page count, updated date; starred, drafts and recently-updated sections |
| [x]  | Space overview          | `/w/[ws]/wiki/[space]` | real | Page tree sidebar with create-page; top-level pages and recently-updated lists                                  |
| [ ]  | Page tree drag          | Space overview sidebar | real | Drag to reorder; drop inside a page to nest; move is same-space — needs a manual pass                           |
| [ ]  | Create page + templates | Space overview dialog  | real | Title + template picker; new page seeds from the template — dialog needs a manual pass                          |

## Page view

| Done | Page / surface       | Route / location                | Data | Notes                                                                                      |
| ---- | -------------------- | ------------------------------- | ---- | ------------------------------------------------------------------------------------------ |
| [x]  | Rendered content     | `/w/[ws]/wiki/[space]/[pageId]` | real | 760px reading column; content fills in after hydration (TipTap HTML needs the browser DOM) |
| [x]  | Outline              | Page view sidebar               | real | Outline column present; seed page has no headings, hover-to-jump needs a manual pass       |
| [x]  | Related issues       | Page view section               | real | Empty state renders; seed page references no issues, chip behavior needs a manual pass     |
| [x]  | Page comments        | Page view comments section      | real | Seeded comment with resolve/delete, reply box and composer render                          |
| [ ]  | Comment on selection | Select text in rendered content | real | Floating "Comment on selection" button; dialog quotes the selection — needs a manual pass  |
| [x]  | Attachments          | Page view attachments           | real | Empty state with dashed dropzone and "Add attachment" (Phase 5 service)                    |
| [x]  | Page actions         | Page header                     | real | Edit, Comment, History buttons + overflow menu (star/archive inside the menu)              |

## Page editor

| Done | Page / surface   | Route / location                        | Data | Notes                                                                                                |
| ---- | ---------------- | --------------------------------------- | ---- | ---------------------------------------------------------------------------------------------------- |
| [x]  | Editor           | `/w/[ws]/wiki/[space]/[pageId]/edit`    | real | Toolbar, 760px column, content seeded from the page; "Saved just now · v1" draft indicator           |
| [x]  | Publish          | Editor save bar                         | real | Publish and Discard draft in the header; save state shown next to the title                          |
| [ ]  | Conflict warning | Publish while page changed elsewhere    | real | Warns when the base version is stale; resolve before saving — needs a manual pass                    |
| [x]  | Version history  | `/w/[ws]/wiki/[space]/[pageId]/history` | real | Version table with Current badge, diff panel with Inline/Side-by-side, restore and copy-link actions |

## Space settings

| Done | Page / surface | Route / location                | Data | Notes                                                                |
| ---- | -------------- | ------------------------------- | ---- | -------------------------------------------------------------------- |
| [x]  | General        | `/w/[ws]/wiki/[space]/settings` | real | Name, read-only key, emoji, default access, description, save button |
| [x]  | Access         | Space settings                  | real | Member row with per-member role select and remove; invite button     |
| [x]  | Archived pages | Space settings                  | real | Empty state "No archived pages in this space."                       |
| [x]  | Danger zone    | Space settings                  | real | "Archive this space" with description and destructive button         |

## Issue page integration

| Done | Page / surface         | Route / location         | Data | Notes                                                                                        |
| ---- | ---------------------- | ------------------------ | ---- | -------------------------------------------------------------------------------------------- |
| [x]  | "Mentioned in" section | `/w/[ws]/issues/[KEY-N]` | real | Correctly hidden when no wiki page references the issue; populated state needs a manual pass |
| [ ]  | Chip round-trip        | Issue ↔ wiki page        | real | Chip on the wiki page opens the issue; backlink opens the page — needs a manual pass         |

## Sign-off

- [x] Desktop (1280px) reviewed
- [ ] Phone (390px) reviewed for page view and editor
- [ ] Empty, loading and error states reviewed
- [x] Warm Paper tokens only (no raw hex, no `dark:` classes)

Notes:

- Screenshot run: 38/38 routes, 0 failures; all screens render with the Warm Paper palette (paper background, teal primary, muted borders).
- Page view and editor previously returned 500 during SSR (`window is not defined` from TipTap `generateHTML`); fixed so content renders after hydration — verified in the screenshot run.
- Unticked items are interactive flows a static screenshot can't exercise (drag, dialogs, conflict, selection comment, 390px). Give them a quick manual pass before closing Phase 7.
