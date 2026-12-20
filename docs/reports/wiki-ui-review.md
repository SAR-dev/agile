# Wiki UI review: findings and improvements

**Scope.** Every wiki route: home, space overview, review queue, labels, page view, editor, history, space settings and template editor. Each was reviewed in code and in fresh screenshots at 1280px and 390px, in English and Japanese.

**Status.** Everything in [Done](#done) is implemented; everything under [Still open](#still-open) is not. Every entry was re-checked against the code on `develop` at `e5f401d`; where an implemented item has a limit worth knowing, the entry says so and the limit is listed under Still open.

## Done

### First slice (`d1a631e`)

| Finding                                                                                                      | Fix                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tree rows were buttons calling `router.push`: no prefetch, no new tab, no top progress bar, no copyable URL. | Rows are Next `<Link>`s that keep `role="treeitem"` and the ARIA tree pattern. A drag that just ended suppresses the click that would navigate.                                                                           |
| The current page was never scrolled into view in a long tree.                                                | The active row scrolls into view (`scrollIntoView({ block: "nearest" })`).                                                                                                                                                |
| The whole sidebar scrolled, burying starred items and the footer.                                            | The tree slot scrolls on its own (`min-h-0 flex-1 overflow-y-auto`).                                                                                                                                                      |
| There was no rename anywhere in the UI (`renamePageAction` existed but was unused).                          | `RenamePageDialog` in the tree row menu and in the page "…" menu.                                                                                                                                                         |
| There was no row context menu, the per-row "+" was the only tree action, and the tree had no filter.         | Row "…" menu with New child page, Rename, Copy link and Archive (confirmed); the "+" is gone. A filter box appears above trees with more than five top-level pages. It keeps matches plus their ancestors, auto-expanded. |
| "Search wiki" on the home page filtered only the spaces list and the recent pages already loaded.            | New `searchWikiAction` backed by `globalSearch` (full-text, ACL-filtered, every page in the workspace), debounced, with a loading state and space-key hints.                                                              |

### Page view (`22d95b1`)

- Related issues "+ Add" opens an issue picker and links the issue by publishing a version with the chip (no duplicate version when it is already linked).
- The print document moved to `app/print/...`, rewritten from the same `/w/.../print` URL: the route is shell-free.
- Markdown export exists (`/w/.../<page>/export`, "Download Markdown" in the page menu); PDF remains the print path.
- Only the reading route counts a view (`getPage` takes `countView`), and the pluralized total is shown to everyone.

### Space and wiki home (`ff3fdb5`)

- Every space has an **All pages** index (`/w/<ws>/wiki/<space>/pages`) and the wiki has a workspace-wide directory (`/w/<ws>/wiki/pages`): search, sort (recently updated, title A-Z, and a "Tree order" option) and pagination (20 per page) in the URL, one query per view with the page ACL applied in code. The index has limits; see [All pages index](#all-pages-index).
- Wiki home shows every fetched recent page (12) and links to the directory with **See all**.
- The review queue and the labels page use compact empty states with a link to **All pages** instead of the oversized dashed box. The review queue gained All / Review due / Stale filters; the labels page gained a text filter (submitted with a Search button, not live).

### History and Editor

- Version history is paged (50 per page, real total, prev/next links); it no longer stops silently at 200.
- The diff has a **Compare with** selector: the live page or any version on the page of the list being shown can be the other side, so two chosen versions compare directly (versions on other pages of the list are not offered).
- The full-width toggle now exists in the reading view too (page header), next to the editor's.
- The editor tool strip fades its clipped edge when it scrolls sideways, so hidden tools are signalled.

## Still open

### All pages index

Limits of the index added in `ff3fdb5` (`lib/wiki/page-index.ts`):

- **It silently stops at 1000 rows.** The query reads at most `MAX_SCAN` (1000) rows in the chosen sort order and only then filters them by page ACL, so a large space shows an incomplete list, and hidden pages interleaved with visible ones shrink what a viewer sees. Nothing in the UI says the list is capped; the code comment sends big spaces to the tree instead.
- **"Tree order" is not a tree order.** It sorts by `parent_id` (roots first) and then by rank, which groups siblings together but orders the groups by the parent's id. Children do not follow their parent, so the list does not read as an outline.
- **Search wildcards are not escaped.** The term is passed to `ILIKE` as `%q%`, so a query containing `%` or `_` matches more than it says (for example `100%` matches `100` followed by anything).

### Settings

- **The space icon is a raw text field** (`maxLength={4}`). It should be an emoji picker.
- **No label management.** The labels page is read-only, with no rename, delete or merge, so a typo'd label lives forever. Page labels are a separate table (`page_labels`) from issue labels, so the existing issue-label actions do not apply.
- **Spaces can be archived and restored, but not deleted.** The danger zone offers archive and restore only.
- **Built-in templates are inert.** They show a badge and nothing else: no preview, no actions, and no way to duplicate one to customize it. Custom templates can be edited and deleted.

### Lifecycle (deferred by the wiki redesign plan)

- **Pages can be archived and restored, but not deleted.** There is no trash or permanent delete flow. The `pages.deletedAt` column already exists and every page query filters on it, but no action ever sets it.
- **No cross-space move.**
- **No public share link or watchers list.** Watching a page is possible, but the list of watchers is not visible. (A page exports as Markdown from the page menu.)

### Bugs found outside the wiki

Two bugs in the project calendar turned up during this review. They are small, independent of the wiki work, and described in full as findings 15 and 9 of [`calendar-ui-review.md`](./calendar-ui-review.md).

- **The month grid highlights the wrong "today" in some timezones.** `MonthCalendar` computes `todayISO` as `toISODate(new Date())`, which is the UTC date, while the calendar page works out the viewer's date with `todayISO(timeZone)` and passes that to everything else. For a viewer in Tokyo, between 00:00 and 09:00 local time the month grid marks yesterday as today. The fix is to pass `today` into `MonthCalendar`.
- **Overdue issues are not marked in the grid.** `calendar/page.tsx` sets `overdue` on every entry (due date passed and not done), but no calendar component reads it; the only overdue signal is the project-wide count badge in the filter row. The fix is to render the flag on the entry and make the badge a filter.

## Verification

The results below are as recorded by each slice; they were not re-run when this review was last updated (the spec counts below do match the spec files on `develop`).

- `pnpm biome ci .`, `pnpm tsc --noEmit` and `scripts/check-i18n.ts` pass after every slice.
- Full `pnpm test` was green after each slice (latest: 240 files, 1866 tests after the Space and wiki home slice; the History and Editor slice adds `versions-paging.test.ts`).
- Wiki e2e specs pass: `wiki-space-shell` (3), `wiki-p1` (5), `wiki-page-extras` (6, including the Related issues picker and the Markdown download), `wiki-stars` (1), `wiki-editor` (all but the loopback link-embed test, which fails on the base commit too), `wiki-labels` (2), `wiki-macros` (1), `wiki-page-links` (1).
- The specs were also updated for the UI polish: the reply input behind the Reply button, the template form behind Create template, the `PageMetaRow` sections, starred rows as links, the attachments section locator and the exact `Table` insert name.

## Suggested next slice

The Settings findings plus the index fixes, all contained:

1. An emoji picker for the space icon (it is a raw text field today).
2. Label management: rename and delete a label across the pages that carry it.
3. Preview and "duplicate to customize" for built-in templates.
4. The All pages index: a real outline order for "Tree order", escaped `ILIKE` wildcards, and a visible notice when the 1000-row scan cap is reached.

The two calendar bugs listed under [Bugs found outside the wiki](#bugs-found-outside-the-wiki) can ride along in the same change; each is a few lines.
