# Wiki redesign plan (simplified)

Repo: `SAR-dev/agile`, branch `develop`
Status: revision 4. Replaces the larger Confluence-parity plan (revision 3, still in git history). **Phase 0 is done** (fixes in `708f5bd`, audit, baselines and the shell decision in `docs/decisions.md`); Phase 1 is next.

**Principle:** fix the layout and navigation problems that the baseline screenshots show, then add page-to-page links. Confluence parity is no longer a goal. Anything not listed here is deferred (see "Deferred").

## 1. Problems to fix

From the baseline screenshots (`pnpm screenshots` on `develop`, desktop 1280x900 and mobile):

1. Two left rails: the shell sidebar plus an in-page "PAGES" tree.
2. The reading column is squeezed to about 530px of the intended 760px.
3. The title moves between view and edit mode, and the tree disappears on `/edit`.
4. The editor toolbar is two crowded rows; the page header wraps onto two rows.
5. Empty "Related issues" and "Attachments" boxes push Comments below the fold.
6. The space overview lists the same page twice.
7. On mobile there is no tree, so sibling pages are unreachable.
8. The edit route shows a Next.js "1 Issue" dev badge.
9. There are no page-to-page links; `page_issue_refs` is the only link table.

## 2. Scope

**In scope:** space shell with the page tree in the sidebar, page layout and header, editor layout parity, page links and backlinks.

**Out of scope:** real-time co-editing (non-goal in `docs/architecture.md`), changing the page hierarchy model (top-level pages keep `parentId = null`), trash/archive changes, cross-space move, blog posts, whiteboards, importer changes.

## 3. Phases

Each phase ships as its own branch and PR and ends with the checks in section 5.

### Phase 0. Triage (size S, done)

- The "1 Issue" badge on `/edit` was a real SSR error from `@vidstack/react`; fixed in `708f5bd` (player blocks loaded with `next/dynamic`, `ssr: false`).
- The delete, archive, trash and restore audit is recorded in `docs/decisions.md` (there is no delete or trash flow today; archive acts on one page).
- Baselines and the Phase 1 payload budget are recorded in `docs/decisions.md` (about 600 B/node today, budget 250 B/node for `listTreeNav`).
- Next.js 16.5.0 docs were read for layouts and parallel routes.
- **Decision:** the tree reaches the shell through context registration (option A below). Reasons and the rejected options are in `docs/decisions.md`.

### Phase 1. Space shell and page layout (size M, no schema change)

1. Add `app/w/[ws]/wiki/[space]/layout.tsx`. It loads the space once and the slim tree, and feeds the shell.
2. Add `listTreeNav` in `lib/wiki/pages.ts`: returns `id, parentId, title, rank, archived, restricted, hasChildren`, filtered by the same page ACL as `listTree`. `listTree` stays for pages that need rich fields.
3. Render the tree in the shell sidebar on wiki space routes (view, edit, history, settings) from `xl` up, where the sidebar is 220px wide. Below `xl` the sidebar is a 52px icon strip (phones use the `MobileNav` dropdown), so there the tree opens from a button as a drawer or panel (focus trap, Escape closes, closes on navigation). Register it through `ShellContext` (decision recorded in `docs/decisions.md`), clear it on unmount, and show a skeleton until it is registered.
4. Keep today's tree behaviour (drag to reorder and re-parent, create child, expand/collapse). Add: current page highlight, ancestors auto-expanded, expanded state remembered per space, lock icon on restricted pages.
5. Accessibility: `role="tree"` / `treeitem`, roving tabindex, Up/Down, Right/Left, Home/End, Enter. The existing parent dropdown in `page-actions-client.tsx` is the keyboard alternative to drag.
6. Remove the in-page "PAGES" aside from `page-view.tsx` and any route that carries its own copy.
7. Center the content at 760px; the right rail is the Outline. Add ancestor breadcrumbs above the title.
8. Header: Edit and Watch are primary; comment, history, print, copy link and the rest go under "...".
9. Empty Related issues and Attachments collapse to a one-line "+ Add" row and expand when non-empty.
10. Editor: same column x-position as the view, the tree stays visible, toolbar on one row, Insert template / Save as template / Discard draft in a "..." menu, Publish stays primary, "Close" becomes "Done". The `/edit` route stays.
11. Space overview: remove the duplicated page list.
12. Large spaces: load the first two levels plus the ancestors of the current page and fetch other children on expand through a workspace-scoped, ACL-filtered server action. Switch to this above a threshold (**Proposed:** 300 pages).

Acceptance: one left rail on every wiki route; mobile drawer lists pages; reading column measures 760px at a 1280px viewport; keyboard navigation works in the tree; at most one extra tree query per request; `listTreeNav` stays at or below 250 B/node (about 75 KB for a 300-page space, against about 180 KB for `listTree` today).

### Phase 2. Page links and backlinks (size M, one migration)

**2a. `pageLink` node and picker**

- New TipTap node `pageLink` with attrs `{ pageId }`. The label is resolved by id at render time, so renames and moves never break links.
- Picker on `[[`, a toolbar entry and Ctrl/Cmd+K while the editor is focused (the global command palette keeps Ctrl/Cmd+K elsewhere), searching pages the user can view in the workspace. Works on mobile.
- Rendering is access-aware. Resolve all targets of a document in one batched, workspace-scoped query filtered through `page-acl.ts`. No access: neutral "Restricted page" with no title. Deleted: "Deleted page". Archived: title with an archived marker. Never one query per node.
- Never trust the id: an id from another workspace resolves to nothing and creates no backlink.
- Touch points: `components/wiki/editor/extensions.ts`, `content-extensions.ts`, `lib/editor/validate-content.ts`, the sanitizer, `lib/wiki/render-html.ts`, `lib/wiki/content.ts`, `content-text.ts` (index nothing for a link), print view, diff viewer, and `lib/comments/rich-text.ts` (comments do not get `pageLink`; assert the validator rejects it there).
- One shared test round-trips a document containing every node type through editor, validator, sanitizer and renderer. Add a merge test where both sides edit around a `pageLink`.

**2b. Backlinks**

- New table `page_backlinks (source_page_id, target_page_id, created_at)`, primary key on the pair, index on `target_page_id`, both foreign keys `on delete cascade`. Do not reuse the existing `pageLinks = pageIssueRefs` alias in `db/schema/wiki.ts`.
- Derive links in the same transaction on every path that creates a version: publish, publish-draft (merge), restore version, duplicate page, importer. One test per path.
- Show a "Linked from" list on the page, filtered through `page-acl.ts`; archived and deleted sources are hidden.

Acceptance: renaming or moving a page keeps links valid; a viewer without access never sees a restricted title in a link or in "Linked from"; every version-creating path updates backlinks.

### Phase 3. Optional extras (each its own PR, only if wanted)

- **Labels:** `page_labels (page_id, label citext)`, unique on the pair, `page_id` cascades; Zod: trimmed, lowercase, 1-50 characters, at most 20 per page, edit permission required. A per-space label browse view, ACL-filtered. Separate from project-scoped issue `labels`.
- **Macros:** table of contents (from `lib/wiki/headings.ts`, rendered server-side so published HTML matches the editor) and child pages (ordered by rank, ACL-filtered).
- **Starred pages:** extend `stars` by adding `page` to the `star_target` enum (migration kept separate from code that inserts `page` rows). Put the toggle in `lib/wiki/stars.ts`, scope reads through `pages` to the workspace, filter deleted and archived pages and re-check access.

## 4. Deferred

Not planned in this revision; reopen as separate proposals if needed:

- Home page as tree root, `spaces.home_page_id`, and the re-parenting backfill.
- Reworked delete, trash, restore and archive behaviour (the Phase 0 audit found no delete or trash flow today, so this is new work, not a fix).
- Move dialog with tree picker, "Sort children A-Z", cross-space move, copy with children and attachments.
- Full-width toggle, Page Information view, Share dialog, draft visibility indicators.
- Include, excerpt, layouts, page properties, page tree, recently-updated and content-by-label macros.
- Search filters, blog posts, real-time co-editing.

## 5. Repository rules and verification

- Every new query is scoped by workspace and authorized with `can()` plus space and page access (golden rule 2). Validate input with Zod (rule 3). New node types go through the shared content validator (rule 5).
- Light theme and design tokens only; read the `design-system` skill before any UI change (rule 4).
- All visible strings go through `next-intl`; change `messages/en.json` and `messages/ja.json` together, then run `scripts/check-i18n.ts` (rule 10).
- Migrations are generated with `pnpm drizzle-kit generate`, reviewed by a human, never edited after applying, and applied only to the local dev DB (rules 7 and 8). Ask before adding a dependency or deleting data (rule 9); this plan adds none.
- Update `docs/architecture.md`, `docs/user-guide.md` and `docs/decisions.md` in the same change as the code.

For every phase: `pnpm biome ci .`, `pnpm tsc --noEmit`, `pnpm vitest run`.

- New services get the five-case authorization test pattern from the `permissions` skill (owner, member, viewer, outsider, cross-workspace), plus page-level restriction cases (`inherit_space_access = false`) for every feature that lists or resolves page titles: tree, breadcrumbs, backlinks, `pageLink` rendering.
- Update the existing wiki Playwright specs (`wiki-editor`, `wiki-lifecycle`, `wiki-p1`, `wiki-page-extras`, `wiki-wave5`, `issue-wiki-p1`) and run `pnpm e2e` against a seeded dev stack. Add specs for the tree on every route, the mobile drawer, and `[[` link plus backlink.
- Update `ROUTES` in `scripts/screenshots.ts` for any new route and compare with the baseline: `SCREENSHOT_ONLY=/wiki pnpm screenshots` (add `SCREENSHOT_VIEWPORT=mobile` for phones).
- Manually check keyboard navigation in the tree and the mobile drawer (focus trap, Escape, focus return).

## 6. Risks

- **Shell integration:** the tree appears after hydration on a full page load (a skeleton fills the gap). If that proves unacceptable, upgrade to a parallel-route slot (see `docs/decisions.md`); the tree component does not change.
- **Content format:** `pageLink` touches the editor, validator, sanitizer, renderer, search text, print and diff views; a mismatch makes published and edit views diverge. Mitigation: the shared round-trip test.
- **Access leaks:** the tree, breadcrumbs, backlinks and link labels must all filter by page permissions; page-level restrictions are the easy thing to miss.
- **Stale backlinks:** a version-creating path that forgets to derive them. Mitigation: one test per path.
- **Tree performance:** one slim query per request, `listTreeNav` at or below 250 B/node, lazy children above the threshold.
- **Migration review:** Phase 2 (and any Phase 3 item) adds a table or enum value and needs human sign-off before merge.

## 7. Open decisions

1. Is Phase 3 worth doing, and in which order?

## 8. Suggested order and branches

`feat/wiki-space-shell` (1) -> `feat/wiki-page-links` (2) -> optional `feat/wiki-labels`, `feat/wiki-toc-children-macros`, `feat/wiki-starred-pages` (3). Conventional commits, one per task, for example `feat(wiki): add space layout with shared page tree`.
