# Wiki UI review: findings and improvements

**Scope.** Every wiki route: home, space overview, review queue, labels, page view, editor, history, space settings and template editor. Each was reviewed in code and in fresh screenshots at 1280px and 390px, in English and Japanese.

**Status.** Everything in [Done](#done) is implemented; everything under [Still open](#still-open) is not. Findings were re-checked against the code on `develop`; where a finding is narrower than it first sounds, the entry says so.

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

- Every space has an **All pages** index (`/w/<ws>/wiki/<space>/pages`) and the wiki has a workspace-wide directory (`/w/<ws>/wiki/pages`): search, sort (updated, title, tree order) and pagination in the URL, one ACL-filtered query per view.
- Wiki home shows every fetched recent page (12) and links to the directory with **See all**.
- Review queue and labels use compact empty states with actions instead of the oversized dashed box; the review queue gained All / Review due / Stale filters, and the labels page a text filter.

### History and Editor

- Version history is paged (50 per page, real total, prev/next links); it no longer stops silently at 200.
- The diff has a **Compare with** selector: any listed version or the live page can be the other side, so two chosen versions compare directly.
- The full-width toggle now exists in the reading view too (page header), next to the editor's.
- The editor tool strip fades its clipped edge when it scrolls sideways, so hidden tools are signalled.

## Still open

### Settings

- **The space icon is a raw text field** (`maxLength={4}`). It should be an emoji picker.
- **No label management.** The labels page is read-only, with no rename, delete or merge, so a typo'd label lives forever. Page labels are a separate table (`page_labels`) from issue labels, so the existing issue-label actions do not apply.
- **Spaces can be archived and restored, but not deleted.** The danger zone offers archive and restore only.
- **Built-in templates are inert.** They show a badge and nothing else: no preview, no actions, and no way to duplicate one to customize it. Custom templates can be edited and deleted.

### Lifecycle (deferred by the wiki redesign plan)

- **Pages can be archived and restored, but not deleted.** There is no trash or permanent delete flow.
- **No cross-space move.**
- **No public share link or watchers list.** Watching a page is possible, but the list of watchers is not visible. (A page exports as Markdown from the page menu.)

## Verification

- `pnpm biome ci .`, `pnpm tsc --noEmit` and `scripts/check-i18n.ts` pass after every slice.
- Full `pnpm test` was green after each slice (latest: 240 files, 1866 tests after the Space and wiki home slice; the History and Editor slice adds `versions-paging.test.ts`).
- Wiki e2e specs pass: `wiki-space-shell` (3), `wiki-p1` (5), `wiki-page-extras` (6, including the Related issues picker and the Markdown download), `wiki-stars` (1), `wiki-editor` (all but the loopback link-embed test, which fails on the base commit too), `wiki-labels` (2), `wiki-macros` (1), `wiki-page-links` (1).
- The specs were also updated for the UI polish: the reply input behind the Reply button, the template form behind Create template, the `PageMetaRow` sections, starred rows as links, the attachments section locator and the exact `Table` insert name.

## Suggested next slice

The Settings findings, all contained:

1. An emoji picker for the space icon (it is a raw text field today).
2. Label management: rename and delete a label across the pages that carry it.
3. Preview and "duplicate to customize" for built-in templates.
