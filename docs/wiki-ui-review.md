# Wiki UI review: findings and improvements

Scope: every wiki route - home, space overview, review queue, labels, page view, editor, history, space settings, template editor - reviewed in code and in fresh screenshots at 1280px and 390px, in English and Japanese.

Status: the first slice is done (`d1a631e`); everything under "Still open" is not implemented.

## Done

| Finding                                                                                                     | Fix                                                                                                                                                                                                            |
| ----------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Tree rows were buttons calling `router.push`: no prefetch, no new tab, no top progress bar, no copyable URL | Rows are Next `<Link>`s that keep `role="treeitem"` and the ARIA tree pattern; a drag that just ended suppresses the click that would navigate                                                                 |
| The current page was never scrolled into view in a long tree                                                | The active row scrolls into view (`scrollIntoView({ block: "nearest" })`)                                                                                                                                      |
| The whole sidebar scrolled, burying starred items and the footer                                            | The tree slot scrolls on its own (`min-h-0 flex-1 overflow-y-auto`)                                                                                                                                            |
| No rename anywhere in the UI (`renamePageAction` existed but was unused)                                    | `RenamePageDialog` in the tree row menu and the page "…" menu                                                                                                                                                  |
| No row context menu, the per-row "+" was the only tree action, and the tree had no filter                   | Row "…" menu with New child page, Rename, Copy link and Archive (confirmed); the "+" is gone. A filter box appears above trees with more than five pages and keeps matches plus their ancestors, auto-expanded |
| "Search wiki" on the home page filtered only the spaces list and the 12 most recent pages                   | New `searchWikiAction` backed by `globalSearch` (full-text, ACL-filtered, every page in the workspace), debounced, with a loading state and space-key hints                                                    |

## Still open

### Page view

- Related issues "+ Add" opens the editor instead of an issue picker.
- The print view renders inside the shell, so printing includes the sidebar.
- No export or download (Markdown, PDF); print is the only output.
- The view counter increments on every render and is shown as a bare number.

### Space and wiki home

- The tree is the only full page index: the overview shows just recently updated pages, with no paginated or searchable list, sorting or bulk actions.
- Wiki home "recently updated" caps at 12 with no "see all", and there is no cross-space page directory.
- Review queue and labels empty states are oversized dashed boxes with no filters or actions.

### Settings

- The space icon is a raw emoji text field; it should be a picker.
- No label management (rename, delete, merge), so a typo'd label lives forever.
- No space delete or unarchive on the settings page; built-in templates show no actions or preview and cannot be duplicated to customize.

### History

- Versions silently stop at 200 (`limit(200)`) with no notice or paging.
- No way to compare two chosen versions; version messages are not shown in the list.

### Editor

- The full-width toggle exists only in the editor, not in the reading view.
- The one-row toolbar overflows horizontally with no affordance at narrow widths.

### Lifecycle (deferred by the redesign plan)

- No delete, trash or restore flow (archive only), and no cross-space move.
- No public share link, watchers list or page export.

## Verification

- `pnpm biome ci .`, `pnpm tsc --noEmit` and `scripts/check-i18n.ts` pass.
- Full `pnpm test`: 239 files, 1857 tests passed.
- Wiki e2e specs pass: `wiki-space-shell` (3), `wiki-p1` (5), `wiki-page-extras` (5), `wiki-stars` (1).
- The specs were also updated for the earlier UI polish: the reply input behind the Reply button, the template form behind Create template, the `PageMetaRow` sections, starred rows as links and the attachments section locator.

## Suggested next slice

Page view items 7, 8 and history items 16, 17 from the review: an issue picker for Related issues, a shell-free print route, history paging and compare-two-versions. All are contained changes with high practical value.
