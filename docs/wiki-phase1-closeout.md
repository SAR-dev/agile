# Wiki redesign, Phase 1: what is done and what closes it

Branch: `feat/wiki-space-shell` (from `wiki`). Plan: `docs/wiki-redesign-plan.md`, section 3, Phase 1.

**Verified in this patch:** `pnpm biome ci .`, `pnpm tsc --noEmit` and `scripts/check-i18n.ts` pass.
**Verified in the closeout:** the full `pnpm vitest run` passes (233 files, 1802 tests, including the nav-tree unit/DB tests below), and the wiki e2e specs pass except two failures that also fail on the base commit in a dev-mode stack: the link-embed test (the app cannot fetch the test's loopback OG page) and `wiki-lifecycle` G2 (timing-flaky with two contexts). `SCREENSHOT_ONLY=/wiki pnpm screenshots` captured all 8 wiki routes at 200 for desktop and mobile; the `/edit` SSR fallback was fixed (media player blocks are dynamic imports) so the dev "1 Issue" badge is gone.

## Implemented (plan item -> where)

| #   | Item                                                                                | Where                                                                                                                             |
| --- | ----------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| 1   | Space layout loads space + slim tree once                                           | `app/w/[ws]/wiki/[space]/layout.tsx`, `components/wiki/wiki-space-shell.tsx`                                                      |
| 2   | `listTreeNav`                                                                       | `lib/wiki/pages.ts`, `PageNavNode` in `lib/wiki/types.ts`                                                                         |
| 3   | Tree in shell sidebar (xl+), drawer below xl, `ShellContext` registration, skeleton | `ShellPageTreeSlot` in `components/shell/workspace-shell.tsx`, `Sidebar` `tree` slot in `app-shell.tsx`, `page-tree-skeleton.tsx` |
| 4   | Highlight, auto-expanded ancestors, remembered expansion per space, lock icon       | `components/wiki/page-tree.tsx`, `space-tree-client.tsx`                                                                          |
| 5   | ARIA tree + keyboard                                                                | `page-tree.tsx` (roving tabindex, arrows, Home/End, Enter, `+` adds a child)                                                      |
| 6   | In-page PAGES aside removed                                                         | view, overview, editor                                                                                                            |
| 7   | 760px column + Outline rail, breadcrumbs                                            | `components/wiki/page-frame.tsx`, `page-breadcrumb.tsx`                                                                           |
| 8   | Header: Edit + Watch primary, rest under "..."                                      | `page-actions-client.tsx`                                                                                                         |
| 9   | Empty Related issues / Attachments collapse to one line                             | `page-view.tsx`, `page-attachments.tsx`                                                                                           |
| 10  | Editor: same frame, one-row toolbar, "..." menu, "Done"                             | `components/wiki/editor/page-editor.tsx`, `editor/toolbar.tsx`, `edit/editor-toolbar.tsx`                                         |
| 11  | Overview: single page list                                                          | `space-overview-client.tsx`                                                                                                       |
| 12  | Large spaces (>300 pages) lazy                                                      | `listTreeNavChildren`, `listTreeNavBranch`, `treeChildrenAction`, `treeBranchAction`                                              |

Extra: the Move dialog now loads its candidate pages on open (`listMoveTargets`, `moveTargetsAction`), so the view and edit routes no longer call `listTree`. The overview route still uses `listTree` (it needs excerpts).

## To close Phase 1

### 1. Tests (required, none written yet)

- `tests/wiki/tree-nav.test.ts` (DB tests, pattern of `tests/wiki/page-acl.test.ts`):
  - `listTreeNav`: owner, member, viewer, outsider, cross-workspace (five-case pattern from the `permissions` skill).
  - Restricted page (`inherit_space_access = false`): hidden from a non-granted member, shown with `restricted: true` to a granted one.
  - `hasChildren` correctness; deleted pages excluded; archived pages returned with `archived: true`.
  - Lazy mode: seed 301 pages, expect `lazy: true` and only two levels; `listTreeNavChildren` and `listTreeNavBranch` return ACL-filtered rows and reject an id from another space or workspace.
  - `listMoveTargets`: needs `page:edit`; excludes self and archived.
- `tests/permissions/cross-tenant-actions.test.ts`: add `treeChildrenAction`, `treeBranchAction`, `moveTargetsAction` next to `listTree`.
- Unit tests (no DB) for `buildTree`, `mergeNavNodes`, `pageIdFromPath` (`space-tree-client.tsx`) and `ancestorIds`, `visibleItems` (`page-tree.tsx`).
- Payload budget: assert `JSON.stringify(listTreeNav(300 pages))` is at most 250 B/node (about 75 KB).
- Existing Playwright specs (`wiki-editor`, `wiki-lifecycle`, `wiki-p1`, `wiki-page-extras`, `wiki-wave5`, `issue-wiki-p1`) probably reference the old in-page tree, the "Close" button, or header buttons now under "..." (Comment, History, Print, Copy link). Fix them. Add specs: tree visible on view/edit/history/settings, mobile "Pages" drawer, keyboard navigation.

### 2. Run the checks

`pnpm vitest run`, then `pnpm e2e` against a seeded dev stack (`bash scripts/dev-up.sh`).

### 3. Manual and visual verification

- `SCREENSHOT_ONLY=/wiki pnpm screenshots` (and `SCREENSHOT_VIEWPORT=mobile`); compare with the baselines.
- Acceptance from the plan:
  - one left rail on every wiki route;
  - reading column measures 760px at 1280px (computed as 20 + 760 + 24 + 160 + 20 = 984 inside about 1008px, not measured; adjust `WIKI_RAIL_WIDTH` in `page-frame.tsx` if it is short);
  - mobile drawer lists pages;
  - at most one extra tree query per request;
  - no "1 Issue" badge on `/edit`.
- Keyboard: tab into the tree (one tab stop), arrows, Left/Right expand and collapse, Home/End, Enter, `+`. Drawer: focus trap, Escape, focus returns to the "Pages" button, closes on navigation.
- Lazy mode: temporarily set `TREE_NAV_LAZY_THRESHOLD` low and check that a deep current page appears, expansion loads children, and a create/move refresh keeps open branches.
- Check that the post-hydration skeleton in the sidebar is acceptable (plan risk "Shell integration"; upgrade path is a parallel-route slot, see `docs/decisions.md`).

### 4. Known limitations to review

- Lazy mode: `hasChildren` comes from SQL and ignores page ACL, so an expander can open to nothing (the tree then shows no children).
- Print route still renders inside the shell, so the sidebar tree is present there (unchanged behaviour, not addressed).
- Page-level Related issues "+ Add" opens the editor (issues are linked by chips in the content).
- `wikiSpace.topLevelPages` message key is now unused; remove from `en.json`/`ja.json`.
- "Full width" toggle in the editor was kept; remove it if exact view/edit parity matters (it is deferred in the plan).
- Mock API: `/api/v1/.../pages` still uses `listTree`, so no mock change was needed.

### 5. Docs (rule: same change as code)

- `docs/architecture.md`: space layout, `listTreeNav`, `ShellPageTreeSlot`, lazy actions.
- `docs/user-guide.md`: sidebar tree, Pages drawer, "..." header menu, "Done" button, keyboard shortcuts.
- `docs/decisions.md`: record the lazy threshold (300), the `listTreeNav` single-query design (window count), Move targets loaded on open, and the shared `WikiPageFrame` width math.

### 6. Review and merge

Review the diff against the golden rules (workspace scope, `can()`/page ACL on every new query, Zod on every action, `messages/en.json` and `ja.json` together). No migration, no dependency added. Open the PR as `feat(wiki): add space layout with shared page tree`. Phase 2 starts from `feat/wiki-page-links`.
