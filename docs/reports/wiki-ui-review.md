# Wiki UI review: findings and improvements

**Scope.** Every wiki route: home, space overview, review queue, labels, page view, editor, history, space settings and template editor. Each was reviewed in code and in fresh screenshots at 1280px and 390px, in English and Japanese.

**Status.** The first slice is done (`d1a631e`). Everything under [Still open](#still-open) is not implemented. The open findings were re-checked against the code on `develop`; where a finding is narrower than it first sounds, the entry says so.

## Done

| Finding                                                                                                      | Fix                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tree rows were buttons calling `router.push`: no prefetch, no new tab, no top progress bar, no copyable URL. | Rows are Next `<Link>`s that keep `role="treeitem"` and the ARIA tree pattern. A drag that just ended suppresses the click that would navigate.                                                                           |
| The current page was never scrolled into view in a long tree.                                                | The active row scrolls into view (`scrollIntoView({ block: "nearest" })`).                                                                                                                                                |
| The whole sidebar scrolled, burying starred items and the footer.                                            | The tree slot scrolls on its own (`min-h-0 flex-1 overflow-y-auto`).                                                                                                                                                      |
| There was no rename anywhere in the UI (`renamePageAction` existed but was unused).                          | `RenamePageDialog` in the tree row menu and in the page "…" menu.                                                                                                                                                         |
| There was no row context menu, the per-row "+" was the only tree action, and the tree had no filter.         | Row "…" menu with New child page, Rename, Copy link and Archive (confirmed); the "+" is gone. A filter box appears above trees with more than five top-level pages. It keeps matches plus their ancestors, auto-expanded. |
| "Search wiki" on the home page filtered only the spaces list and the recent pages already loaded.            | New `searchWikiAction` backed by `globalSearch` (full-text, ACL-filtered, every page in the workspace), debounced, with a loading state and space-key hints.                                                              |

## Still open

### Page view

- **Related issues "+ Add" opens the editor.** Issues are linked by chips in the page content, so the button sends the user to the editor instead of an issue picker.
- **The print route renders inside the space shell.** The print stylesheet hides everything except `.print-article`, so the printed output is clean, but the route still loads the sidebar and layout on screen and relies on `visibility: hidden` to suppress them.
- **No export or download.** Print is the only output; there is no Markdown or PDF export.
- **The view counter is crude.** `getPage` writes to `page_daily_views` on every call, so each load of the page, history and print routes counts as a view, with no de-duplication. The total is shown as a bare number, and only to editors.

### Space and wiki home

- **The tree is the only full page index.** The space overview shows the six most recently updated pages, with no paginated or searchable list, sorting or bulk actions.
- **Wiki home shows four recent pages and has no "see all".** The server fetches 12, but only four are displayed, and there is no cross-space page directory.
- **Empty states are oversized and passive.** Review queue and labels use the shared `EmptyState` (dashed border, `py-12`, title only), with no actions. Neither screen has filters. Any change to `EmptyState` also affects every other screen that uses it.

### Settings

- **The space icon is a raw text field** (`maxLength={4}`). It should be an emoji picker.
- **No label management.** The labels page is read-only, with no rename, delete or merge, so a typo'd label lives forever. Page labels are a separate table (`page_labels`) from issue labels, so the existing issue-label actions do not apply.
- **Spaces can be archived and restored, but not deleted.** The danger zone offers archive and restore only.
- **Built-in templates are inert.** They show a badge and nothing else: no preview, no actions, and no way to duplicate one to customize it. Custom templates can be edited and deleted.

### History

- **Versions stop silently at 200.** `listVersions` uses `limit(200)`, with no notice or paging.
- **Comparison is only against the latest version.** The diff viewer compares the selected version with the current one; there is no way to compare two chosen versions.

### Editor

- **Full width exists only in the editor.** The toggle is in the editor toolbar and is not available in the reading view.
- **Narrow-width toolbar gives no overflow hint.** Below the `md` breakpoint the tools scroll sideways on their own row, but the scrollbar is hidden, so nothing signals that more tools exist.

### Lifecycle (deferred by the wiki redesign plan)

- **Pages can be archived and restored, but not deleted.** There is no trash or permanent delete flow.
- **No cross-space move.**
- **No public share link, watchers list or page export.** Watching a page is possible, but the list of watchers is not visible.

## Verification

These results are as recorded for the first slice; they were not re-run when this document was revised.

- `pnpm biome ci .`, `pnpm tsc --noEmit` and `scripts/check-i18n.ts` pass.
- Full `pnpm test`: 239 files, 1857 tests passed.
- Wiki e2e specs pass: `wiki-space-shell` (3), `wiki-p1` (5), `wiki-page-extras` (5), `wiki-stars` (1).
- The specs were also updated for the earlier UI polish: the reply input behind the Reply button, the template form behind Create template, the `PageMetaRow` sections, starred rows as links and the attachments section locator.

## Suggested next slice

Four contained changes with high practical value:

1. An issue picker for Related issues (Page view).
2. A shell-free print route (Page view).
3. Paging for version history (History).
4. Comparing two chosen versions (History).
