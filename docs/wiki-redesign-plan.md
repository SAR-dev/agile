# Wiki redesign plan: a Confluence-style wiki

Repo: `SAR-dev/agile`, branch `develop` (baseline commit `86f439e`)
Status: revision 3. Guiding principle: **match Confluence wherever we can; every deviation is listed in section 11.** No code has been changed yet.

> Baseline note: `develop` has since moved to `90c44a1`. Commits after `86f439e` only add the calendar rework plus small edits to `components/shell/user-menu.tsx` and `workspace-shell.tsx`. Re-read the shell files before Phase 1a.

> Sources for "what Confluence does": Atlassian's own documentation (Move and Reorder Pages, Delete or Restore a Page, Manage pages). Items marked **(verify)** are from memory and must be checked against current Confluence behaviour before they are built.

**Decisions taken**

- Confluence parity is the guiding principle (new in revision 3).
- **Home is the real root of the page tree**: new pages are created under Home, and existing top-level pages are moved under it by the backfill (new in revision 3; replaces "Home pinned, other pages are siblings").
- Editing keeps the `/edit` route, with the layout matched to the read view (no in-place toggle).
- Every space has a Home page, created automatically (required, enforced in the service layer).
- Starred pages extend the existing `stars` table.
- No real-time co-editing; co-editing stays draft + three-way merge. This is the largest remaining difference from Confluence Cloud and is kept as decided (see section 11).

**What changed in revision 3**

1. Home is the tree root. Delete, archive, trash, restore, move, copy and reorder now follow Confluence's documented behaviour.
2. The page header gets Confluence's structure: breadcrumbs of ancestors, a byline, page information, a full-width toggle.
3. The card-style space overview goes away. The Home page _is_ the overview, with macros (recently updated, child pages), as in Confluence.
4. More macros are promoted into scope (include, excerpt, content by label, recently updated, layouts, page properties).
5. Move across spaces follows Confluence's permission rules instead of "drop the grants".
6. A move dialog with a tree picker replaces the plain parent dropdown; "Sort children A-Z" with undo; Archived pages and Trash in the sidebar.
7. A parity matrix (section 11) lists what is matched, adapted and not planned.
8. Existing code found during review: `duplicatePage` already exists (single page, keeps restrictions), task lists, people mentions and emoji already exist. The plan extends these instead of rebuilding.

## 1. Goal and scope

Make the wiki work like Confluence: one persistent space sidebar with the page tree rooted at Home, in-context editing, page-to-page linking with backlinks, labels, a rich macro set, page information, trash and archive, and space-scoped discovery.

**In scope**

- Navigation and layout (space shell, page tree in the sidebar, reading column, breadcrumbs, byline, width toggle).
- Home as tree root, with Confluence's delete, archive, trash and restore rules.
- Editor layout parity with the read view.
- Page links, backlinks ("incoming links"), labels, macros, page copy and move, page information.
- Space-scoped discovery (search, labels, recent, starred, archived, trash).
- Co-editing in the current, non-real-time sense: per-user drafts and the three-way merge on publish (`lib/wiki/merge.ts`). We make it visible; we do not replace it.

**Out of scope**

- Real-time co-editing (no Yjs, Hocuspocus, websocket service or live cursors). `docs/architecture.md` lists it as a non-goal.
- Blog posts, whiteboards, databases, Confluence apps/marketplace, live Atlassian integrations (the one-off importer stays).
- Moving pages across _workspaces_.

## 2. Current state

The backend is already close to Confluence: spaces with `none | view | edit | admin` access, a nested page tree with fractional `rank`, immutable `page_versions`, per-user `page_drafts` with block-level diff3 merge, `page_permissions`, watchers, verification and review dates, inline comments with anchors, templates, attachments, reactions, view counts, issue references, full-text search, a Confluence importer, **single-page duplicate (`duplicatePage`)**, **task lists, people mentions and emoji** in the editor, and a workspace wiki home (recent, drafts, starred spaces).

The gaps are in layout, navigation and linking.

| Area             | Today                                                                                                                                                                                                                   | Where                                                                                          |
| ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| Wiki sidebar     | Only "All spaces" and the space key. No page tree. The shell builds the sidebar **client-side** from the pathname (`spaceKeyFromPath` then `sidebarFor`).                                                               | `components/shell/nav-items.ts`, `workspace-shell.tsx`                                         |
| Page tree        | A 192px column inside the page, hidden below `lg`. Each route re-fetches it with `listTree`, which also loads excerpt, editor, owner and verification per page. Supports drag to reorder/re-parent and `aria-expanded`. | `components/wiki/page-view.tsx`, `space-tree-client.tsx`, `page-tree.tsx`, `lib/wiki/pages.ts` |
| Hierarchy        | Pages with `parentId = null` are top-level; the code assumes this in `listTree`, `createPage`, `movePage`, `duplicatePage`, the importer, `buildPagePaths` and the overview.                                            | `lib/wiki/pages.ts`, `paths.ts`, `lib/import/import-confluence.ts`                             |
| Delete / archive | `archivePage` archives only the page itself. Soft delete uses `deletedAt`; how delete, trash and restore work today must be audited (Phase 0).                                                                          | `lib/wiki/pages.ts`                                                                            |
| Move             | A plain parent dropdown with "No parent (top level)".                                                                                                                                                                   | `components/wiki/page-actions-client.tsx`                                                      |
| Page header      | No ancestor breadcrumbs (only the shell top bar). Fixed 760px column, no width toggle.                                                                                                                                  | `page-view.tsx`, `reading-column.tsx`                                                          |
| Editing          | Separate `/edit` route with a different layout.                                                                                                                                                                         | `app/w/[ws]/wiki/[space]/[pageId]/edit/`                                                       |
| Page links       | None. Only issue chips and link embeds. `page_issue_refs` is the only link table.                                                                                                                                       | `db/schema/wiki.ts`                                                                            |
| Labels           | None on pages. (Issue `labels` exist, project-scoped and coloured; unrelated.)                                                                                                                                          | `db/schema/projects.ts`                                                                        |
| Space home       | None. `spaces` has no `home_page_id`. The overview is a list of cards.                                                                                                                                                  | `space-overview-client.tsx`                                                                    |
| Macros           | panel, collapsible, table, diagram, sketch, issue chip, link embed, video, audio, task list. No TOC, children, include, excerpt or layouts.                                                                             | `components/wiki/editor/insert-commands.ts`                                                    |

Naming trap: `db/schema/wiki.ts` exports `pageLinks = pageIssueRefs` as an alias. A new page-to-page table must not reuse that name (see 3b).

## 3. What the baseline screenshots show

Captured with `pnpm screenshots` on `develop` (desktop 1280x900 and mobile).

1. Two left rails: the shell sidebar plus an in-page "PAGES" tree.
2. The reading column is squeezed to about 530px of the intended 760px by the fixed tree and Outline columns. The Outline is empty on a short page.
3. The title moves from x≈504 in view mode to x≈412 in edit mode, and the tree disappears.
4. The editor toolbar is two crowded rows. Publish sits at the far right edge after Insert template, Save as template, Discard draft and Close.
5. The page header has Edit, Watch, Comment, copy, print, History and "…" wrapping onto two rows.
6. Empty "Related issues" and "Attachments" dashed boxes (about 120px each) push Comments below the fold.
7. The space overview shows the same page twice ("Top-level pages" and "Recently updated").
8. At mobile width the page view has no tree, so sibling pages are unreachable.
9. The edit route shows a Next.js "1 Issue" dev badge (see Phase 0).

## 4. Target experience (Confluence-style)

- **Space sidebar:** space icon and name, Create button, then Overview (= Home), the page tree rooted at Home, then Archived pages, Trash, Review queue and Space settings. It persists across view, edit, history and settings.
- **Page tree:** Home is the root, expanded by default. Each node has hover actions (add child, "…" menu with move, copy, sort children A-Z, delete) and a lock icon on restricted pages. The current page is highlighted and its ancestors are open.
- **Page view:** breadcrumbs of ancestors above the title; a byline under it (creator, last updated by, reading time); a 760px centered column with a per-page full-width option. The right rail holds the Outline.
- **Page header:** Edit and Share (copy link, optionally notify people) and Watch as primary actions; comment, history, print, page information, labels, restrictions and the rest under "…".
- **Page information:** one view with hierarchy, incoming links (including include/excerpt references), labels, restrictions, watchers, views, version count and contributors, like Confluence's Page Information.
- **Space home:** the Home page is the space overview. New spaces get a default Home with a "Recently updated" macro and a "Child pages" macro.
- **Editor:** same column position as the view, a single toolbar row, Publish as the primary action, secondary actions in a menu.

## 5. Phases

Phases ship as separate branches and PRs, in order. Each ends with the verification steps in section 7.

### Phase 0. Triage and audit (size S, no feature code)

- Find the cause of the "1 Issue" badge on `/edit`. If it is an existing bug, fix it as its own commit before Phase 1a.
- **Audit the current delete, archive, trash and restore flows** (`deletedAt`, `archivedAt`, who can restore, what happens to children, what search and the tree show). Record the result in `docs/decisions.md`; Phase 1c depends on it.
- Record baseline numbers: tree payload size and query count for the largest seeded space on the view route.
- Read `node_modules/next/dist/docs` for the routing feature used in 5.1 (this is Next.js 16 and `AGENTS.md` says it differs from older versions).

### Phase 1a. Space shell and page layout (size M, no schema change)

**5.1 How the tree reaches the shell (decide in a short spike, record in `docs/decisions.md`)**

The shell is rendered once by `app/w/[ws]/layout.tsx` and builds its sidebar on the client from the pathname. A nested `wiki/[space]/layout.tsx` cannot pass props up to it. Options:

- **A. Context registration** (same pattern as `ShellBreadcrumb`): the wiki layout renders a small client component that registers the serialized slim tree in `ShellContext`; the shell renders it. Tree appears after hydration, so show a skeleton in the slot.
- **B. Portal into a shell slot:** server-rendered tree portaled into a slot element the shell exposes.
- **C. Parallel route slot** in `app/w/[ws]/layout.tsx`. Every non-wiki route needs a `default`.

**Proposed:** A (smallest change, matches `ShellBreadcrumb`).

**Steps**

1. Add `app/w/[ws]/wiki/[space]/layout.tsx`. It loads the space once and the slim tree, and feeds the shell through the chosen option.
2. **Slim tree query:** `listTreeNav` in `lib/wiki/pages.ts` returns `id, parentId, title, rank, archived, restricted, hasChildren`, filtered by the same page ACL as `listTree`. `listTree` stays for pages that need rich fields.
3. Render the tree in the shell sidebar for `wiki-space` routes. On phones it opens as a drawer (focus trap, Escape closes, closes on navigation).
4. **Keep today's tree behaviour:** drag to reorder and re-parent, create child, expand/collapse. Add: current page highlight, ancestors auto-expanded, expanded nodes remembered per space (UI preference), hover "+" to add a child, a "…" node menu (move, copy, sort children A-Z with undo, delete), lock icon on restricted pages.
5. **Accessibility:** `role="tree"` / `treeitem`, roving tabindex, Up/Down, Right/Left expand/collapse, Home/End, Enter. Drag has a keyboard alternative (the "Move" dialog from 1c).
6. Remove the in-page "PAGES" aside from `page-view.tsx` and any route that carries its own copy.
7. Center the content at 760px. The right rail becomes the Outline.
8. Header: Edit, Share and Watch primary; the rest under "…".
9. Empty Related issues and Attachments collapse to a one-line "+ Add" row; they expand when non-empty.
10. **Large spaces:** load the first two levels plus the ancestors of the current page; load other children on expand through a server action (workspace-scoped, ACL-filtered). Switch to lazy loading above a threshold (**Proposed:** 300 pages).

Acceptance: one left rail on every wiki route; the tree is present on view, edit, history and settings; a mobile drawer lists pages; the reading column measures 760px at a 1280px viewport; keyboard navigation works in the tree; the layout adds at most one tree query per request, and the payload for the largest seeded space does not grow versus the Phase 0 baseline.

### 5.2 Routing (decide before 1b)

**Proposed:**

- `/wiki/[space]` is the canonical space root and **renders the Home page** (no redirect), so existing links, e2e specs and screenshot routes keep working.
- `/wiki/[space]/[homeId]` redirects to `/wiki/[space]`.
- The card overview is kept at `/wiki/[space]/overview` only until the Home page has its default macros (3d); then it is removed, as Confluence has no separate card overview.
- A space with `home_page_id = null` (legacy or failed backfill) renders the overview at the root.

### Phase 1b. Home page as tree root (size L, schema migration + backfill script)

1. **Migration (DDL only):** `spaces.home_page_id uuid null references pages(id) on delete set null`. Nullable in the database because a space and its home page reference each other. In Drizzle the reference needs `AnyPgColumn` typing to avoid a circular-import error. Generated with `pnpm drizzle-kit generate`, reviewed by a human.
2. **Creation paths:** every path that creates a space goes through one service function (`lib/wiki/spaces.ts`) that creates the space and a "Home" page (empty first version, or the default Home template once 3d lands) and sets `home_page_id` in one transaction. Paths to cover: the UI action (`app/actions/wiki-spaces.ts`), the importer, `db/seed.ts`, `db/seed-demo.ts`, test factories. A test fails if a path leaves it null (except an explicit "legacy" factory option).
3. **Home is the default parent** (as in Confluence, where new pages are created under the space home):
   - `createPage` with `parentId = null` creates the page under Home.
   - The move dialog's "No parent (top level)" becomes "Home".
   - `duplicatePage` keeps the source's parent.
   - Importer: pages with no parent in the source go under Home (Confluence exports normally already have them under the home page).
   - Pages at the space root next to Home remain _possible_ (Confluence restores trashed pages to the space root; legacy data), and the tree lists them after Home. They are never created by default.
4. **Allowed operations on the Home page:**

   | Operation                       | Home page                                                                                                                                              |
   | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
   | Delete / archive                | Blocked (translated service error)                                                                                                                     |
   | Move under another page         | Blocked: Home is the root                                                                                                                              |
   | Move to another space           | Blocked                                                                                                                                                |
   | Reorder                         | n/a (always first)                                                                                                                                     |
   | Copy                            | Allowed; the copy is a normal page                                                                                                                     |
   | Page restrictions               | Allowed, with a warning that it hides Home from people who can see the space                                                                           |
   | Change space home (space admin) | Re-roots in one transaction under the space advisory lock: the chosen page becomes the root, the old Home and any other root pages become its children |
   | Space archive / delete          | Unaffected (`on delete set null` and space cascades)                                                                                                   |

5. **Backfill is a script, not a SQL migration:** `scripts/backfill-space-home.ts`, idempotent (only spaces with `home_page_id is null`), with `--dry-run` that prints, per space, the chosen or created Home and how many top-level pages would be re-parented. It goes through the service layer (a page needs version rows, rank and `currentVersionId`).
   - Home choice: prefer a top-level, non-archived page titled Home, Welcome or Overview (case-insensitive); otherwise the oldest top-level non-archived page; if none, create an empty "Home".
   - **Re-parenting:** all other top-level pages (archived ones included) move under Home, keeping their relative `rank`. This is the data change that makes Home the real root; it changes `parentId` for every top-level page in every space, so it needs explicit sign-off (repo rule 9) and a rollback script that restores `parentId = null` for the pages it moved (the script records them).
   - Test against a copy of realistic data: spaces with no pages, only archived pages, nested pages, a page titled "Home" that is not top-level, very wide top levels.
   - Reads tolerate null `home_page_id` (fall back to the overview) so a skipped or partial backfill never breaks a space.
6. **Everything that assumed "top level = parentId null" must be revisited**, then covered by tests: `listTree` ordering (`NULLS FIRST`), `createPage`/`movePage`/`duplicatePage` sibling-rank queries, `buildPagePaths` (breadcrumb and search paths will start with "Home"; hide that first segment in search results), the review queue, `space-overview-client.tsx`, the importer's `isNull(P.parentId)` lookup, template and AI "new page" entry points.
7. **Seeds and tests:** `tests/demo/seed-profiles.test.ts` pins the `base` profile row counts. In `base`, designate the existing "Welcome" page as Home and re-parent the other top-level pages under it instead of adding pages; the `demo` profile may add a Home page per space. E2E fixtures that insert pages with SQL need a helper that sets the Home parent.
8. User-visible effect for existing spaces: one page becomes the undeletable root. Note it in `docs/user-guide.md`.

Acceptance: a space opens on its Home; the tree shows Home as root with all pages beneath it; new pages land under Home; the rules in the table are enforced and tested (owner, member, viewer, outsider, cross-workspace); the dry run matches the real run; the rollback script restores the old shape.

### Phase 1c. Hierarchy operations the Confluence way (size M, no schema change unless the audit says otherwise)

Behaviours below are from Atlassian's docs unless marked **(verify)**.

- **Delete = move to the space trash.** Children move up to the nearest parent (including children the deleter cannot see, which are not deleted). Warn about incoming links before deleting (uses 3b once available).
- **"Also delete child pages"** option for users with delete permission; restricted children that the user cannot delete are kept and move up. **Proposed:** include it (Confluence Data Center has it; Cloud does not, **verify**).
- **Trash:** only space admins restore or purge; restored pages land at the **space root** (sibling of Home), from where they are dragged back; retention/purge setting is optional.
- **Archive:** removes the page from the tree and from search, links to it keep working, and it appears in an "Archived pages" list in the sidebar. Archive acts on the page and, as an option, its descendants **(verify)**; today `archivePage` archives only the one page.
- **Move dialog with tree picker** (replaces the parent dropdown): shows current and new location breadcrumbs, search by title, and a position among the new siblings. Moving a page moves its children, attachments and comments with it, and links stay valid because they are id-based.
- **Reorder:** drag in the tree (exists) plus "Sort children A-Z" with undo while the order is unchanged.
- **Sidebar entries:** Archived pages and Trash list views (space admin for Trash).

Acceptance: each rule above has service tests and an e2e flow; deleting a page never deletes children unless asked; a page restored from the trash appears at the root.

### Phase 2. Editor parity, page header and visible co-editing (size M, one small migration)

**2a. Layout parity (keep the `/edit` route)**

- Same column x-position as the view; the shared layout keeps the tree visible.
- Toolbar on one row (formatting and inserts), with Insert template, Save as template and Discard draft in a "…" menu. Publish stays the primary button. "Close" becomes "Done".

**2b. Page header like Confluence**

- Breadcrumbs of ancestors above the title (collapse the middle when deeper than four levels).
- Byline: creator, last updated by and when, reading time.
- **Full-width toggle** stored per page (`pages.full_width boolean not null default false`; migration reviewed by a human). Confluence stores width per page.
- **Page information** view (hierarchy, incoming links, labels, restrictions, watchers, views, versions, contributors).
- **Share:** copy link plus an optional people picker that notifies the chosen users through the existing notifications module (**Proposed**: ship copy link first, notify later).

**2c. Co-editing visibility**

- Today `listDrafts` is per page, needs `page:edit`, and returns author names. A tree-wide indicator needs a **new aggregate query**: drafts by _other_ users per page in the current tree, in one query, returned only for pages the viewer can edit.
- Viewers without edit access see no draft information at all.
- Show "N people have unpublished drafts" on the page header (editors) and a small dot in the tree. Keep the conflict banner and `panel` conflict blocks.
- Optional later: "X is editing" presence over the existing SSE/LISTEN-NOTIFY channel. A hint only.

**2d. Decision (confirmed):** keep the `/edit` route; in-place editing is not planned.

### Phase 3. Linking, macros and structure (size L, split into six PRs)

#### 3a. `pageLink` node and link picker (no schema)

- New TipTap node `pageLink` with attrs `{ pageId }`; the label is resolved by id at render time, so renames never break links (Confluence also keeps links valid across renames and moves).
- Picker: Ctrl/Cmd+K and a `[[` trigger, searching pages the user can view in the workspace. Confluence autocompletes links from a bracket trigger; the exact key differs by editor version **(verify)**, so `[[` is a proposed deviation. Works on mobile.
- **Rendering must be access-aware.** Resolve all `pageLink` targets of a document in one batched, workspace-scoped query filtered through `page-acl.ts`. A viewer without access sees a neutral "Restricted page" with no title; deleted pages show "Deleted page"; archived pages show the title with an archived marker. Never one query per node.
- **Never trust the id:** an id from another workspace resolves to nothing and creates no backlink.
- Touch points: `components/wiki/editor/extensions.ts`, `content-extensions.ts`, `lib/editor/validate-content.ts`, the sanitizer, `lib/wiki/render-html.ts`, `lib/wiki/content.ts`, `content-text.ts` (**Proposed:** index nothing for a link), print view, diff viewer, any export path, and `lib/comments/rich-text.ts` (**Proposed:** comments do not get `pageLink`; assert the validator rejects it there).
- One shared test round-trips a document containing every node type through editor, validator, sanitizer and renderer; add a merge test where both sides edit around a `pageLink`.

#### 3b. Incoming links / backlinks (migration)

- New table `page_backlinks (source_page_id, target_page_id, kind, created_at)` with `kind` in `link | include` (the second is used by 3e); primary key on source, target and kind; index on `target_page_id`; both foreign keys `on delete cascade`. Do not reuse the `pageLinks` alias.
- **Derive in the same transaction on every path that creates a version:** publish, publish-draft (merge), restore version, copy page, importer. One test per path.
- "Linked from" list in Page information, filtered through `page-acl.ts`. Archived and deleted sources are hidden. The delete dialog (1c) uses it to warn about incoming links.

#### 3c. Labels (migration)

- New table `page_labels (page_id, label citext)`; unique on the pair, index on `label`, `page_id` cascades. `citext` is already in the schema (`db/schema/citext.ts`).
- Separate from the project-scoped issue `labels`.
- Zod: trimmed, lowercase-normalised, 1 to 50 characters, at most 20 per page. Edit permission is required.
- Labels are shown and edited on the page (header area) and in Page information; a per-space label browse view is ACL-filtered.

#### 3d. Core macros (slash menu)

Check what the existing `panel` node supports (Confluence has Info, Note, Warning, Tip, Success); add missing kinds.

- **Table of contents:** from headings (`lib/wiki/headings.ts`); published HTML must be produced server-side so it matches the editor.
- **Child pages:** children of the page, ordered by rank, ACL-filtered, with optional depth. On Home it lists the first level under Home.
- **Page tree:** collapsible subtree of a chosen root (**Proposed** for 3d).
- **Recently updated:** pages changed in the space (optionally filtered by label), ACL-filtered.
- **Content by label:** list of pages with chosen labels, ACL-filtered (needs 3c).
- **Status lozenge** and **date lozenge**; **anchor** and **divider**.
- Set the default Home template to use Child pages and Recently updated, then remove the card overview (5.2).

#### 3e. Reuse macros: include and excerpt (no schema if 3b has `kind`)

- **Excerpt** marks a block of a page; **Excerpt include** and **Include page** render another page (or its excerpt) inline.
- Render with the _viewer's_ access, so an include never reveals content the viewer cannot open; guard against cycles and cap depth (**Proposed:** 3 levels).
- Records `kind = include` in `page_backlinks`, so "incoming links" and the delete warning also count includes (as Confluence's Page Information does).
- Editing an included block must point the user to the source page; no inline editing of includes.

#### 3f. Layouts and page properties (stretch)

- **Columns / sections** (two, three, sidebar variants) as a custom node, no new dependency.
- **Page properties** and **Page properties report** (a table built from properties of pages that share a label); depends on 3c.
- Deferred and listed in section 11: issue-list macro from a saved filter, task report, user profile macro.

#### 3g. Copy and move (extend what exists)

- **Copy page:** extend the existing `duplicatePage` (single page, same parent, keeps restrictions, issue refs; no children, drafts, comments or reactions).
  - Copy dialog like Confluence: title, location (tree picker), checkboxes for child pages, attachments and labels.
  - Restrictions are always copied (so a copy can never widen access; the existing behaviour and its comment already require edit access on the source).
  - Attachments: `attachments.storage_key` is unique, so copying needs new rows and new blobs. **Proposed:** copy blobs; for "with children" run as a background job above a cap (**Proposed:** 100 pages) with progress; skip pages the user cannot view and say so.
  - Title uses a translated "Copy of {title}".
- **Move across spaces** (same workspace only), following Atlassian's rules:
  - The page moves with its children, attachments and comments; links keep working (id-based).
  - Permission model in Confluence: add on the page and view on the parent; for another space also delete on the source space and add on the target; restrictions are kept only if the mover can restrict in the target, otherwise they must be removed first. **Map to our `can()` actions** and test each case; **Proposed:** keep restrictions when the mover is a space admin of the target, otherwise show a confirmation that the restrictions will be removed.
  - The Home page cannot move. Space watchers do not transfer; page watchers and stars (keyed by page id) do.
  - Old URLs `/wiki/OLD/[pageId]` resolve by page id and redirect to the new space.
  - Reparenting inside a space keeps the existing cycle check and advisory lock.

### Phase 4. Discovery (size M, one enum migration)

- **Search page like Confluence:** space filter, label filter, contributor and last-modified filters, content-type filter; extend `lib/search/service.ts` and keep the ILIKE fallback for Japanese.
- Browse by label (from 3c); recently updated per space (the macro from 3d plus a list view); archived pages and trash lists (from 1c).
- Starred pages (decision: extend `stars`).
  - Migration: add `page` to the `star_target` enum (currently `project | space`). Keep the enum migration separate from any code that inserts `page` rows.
  - Put the page branch of the toggle in a wiki module (for example `lib/wiki/stars.ts`) instead of growing `lib/projects/service.ts`. It checks page view access, including `page_permissions` when `inherit_space_access` is false.
  - `stars` has no `workspace_id`; **scope every read through `pages` to `spaces.workspace_id`**, filter `deletedAt` and `archivedAt`, and re-check access so a revoked user never sees a starred title (`lib/wiki/read-model.ts`).
  - Known property: `stars.target_id` has no foreign key, so a hard-deleted page can leave a stale row; the read joins hide it.
  - UI: star toggle in the page header and a "Starred" group in the sidebar and wiki home.

## 6. Repository rules this plan follows

- Invitation-only auth and workspace scoping: every new query is scoped by workspace and authorized with `can()` plus space and page access (golden rule 2).
- Validate all input with Zod at the boundary (rule 3). New node types go through the shared content validator (rule 5).
- Light theme and design tokens only; read the `design-system` skill before any UI change (rule 4).
- All visible strings go through `next-intl`; `messages/en.json` and `messages/ja.json` change together, then `scripts/check-i18n.ts` (rule 10).
- Migrations are generated with `pnpm drizzle-kit generate`, reviewed by a human, never edited after applying, and applied only to the local dev DB (rules 7 and 8). The Home backfill is a reviewed script, run explicitly, with a rollback.
- Ask before adding a dependency, deleting data or changing schema design (rule 9). This plan adds no dependency. **The Home re-parenting changes existing data and needs explicit approval before Phase 1b is built.** "Also delete child pages" and trash purge delete data and need the same.
- Update `docs/architecture.md`, `docs/user-guide.md` and `docs/decisions.md` in the same change as the code.

## 7. Verification for every phase

- `pnpm biome ci .`, `pnpm tsc --noEmit`, `pnpm vitest run`.
- New services get the five-case authorization test pattern from the `permissions` skill (owner, member, viewer, outsider, cross-workspace). Add page-level restriction cases (`inherit_space_access = false`) for every feature that lists or resolves page titles: tree, breadcrumbs, backlinks, `pageLink` rendering, child-pages and recently-updated macros, include, label browse, search, starred, trash.
- Update the existing wiki Playwright specs (`wiki-editor`, `wiki-lifecycle`, `wiki-p1`, `wiki-page-extras`, `wiki-wave5`, `issue-wiki-p1`) and run `pnpm e2e` against a seeded dev stack. Add specs for: tree on every route, mobile drawer, Home routing and default parent, delete with children, trash restore, move dialog, `[[` link and backlink, include, copy and move.
- Update `ROUTES` in `scripts/screenshots.ts` for any new route, then compare with the baseline: `SCREENSHOT_ONLY=/wiki pnpm screenshots` (add `SCREENSHOT_VIEWPORT=mobile` for phones).
- Manual check of keyboard navigation in the tree and the mobile drawer (focus trap, Escape, focus return).

## 8. Risks and budgets

- **Re-parenting migration (new):** every top-level page in every space gets a new parent. Risks: stale assumptions about `parentId = null` (list in 1b.6), pinned tree shapes in tests and e2e, importer idempotency, search paths gaining a "Home" prefix. Mitigation: dry run, rollback script, one PR that only does the move and its test fixes.
- **Shell integration:** the sidebar is built in the parent layout from the pathname. The wrong mechanism in 5.1 means rework in every later phase. Mitigation: the spike and a decision record.
- **Migration review:** Phases 1b, 2, 3b, 3c and 4 add columns, tables or an enum value; each needs human sign-off before merge.
- **Required Home page:** the circular reference means the database cannot enforce "always set"; the service layer must, and every space-creating path must use it.
- **Seed row counts:** adding pages to the `base` seed breaks pinned tests and screenshots; reuse existing pages there.
- **Content format:** `pageLink`, include, excerpt, layout and properties nodes touch the editor, validator, sanitizer, renderer, search text, print and diff views. A mismatch makes published and edit views diverge, which `docs/decisions.md` explicitly guards against. Mitigation: the shared round-trip test in 3a, extended for each new node.
- **Access leaks:** backlinks, `pageLink` labels, includes, the tree, breadcrumbs, macros, label browse, search, starred and trash must all filter by page permissions; page-level restrictions are the easy thing to miss. Copy must not widen access. Delete must not remove children the user cannot see.
- **Include cost:** an include renders another page per view; cap depth and batch lookups.
- **Stale backlinks:** a version-creating path that forgets to derive them. One test per path (3b).
- **Importer:** Confluence imports should map page links, includes and excerpts to the new nodes in a follow-up, or they stay plain content.
- **Tree performance (budget):** one slim query per request; payload no larger than the Phase 0 baseline for the largest seeded space; lazy children above the threshold.
- **Copy of large subtrees:** blobs plus rows in one request can time out; hence the cap and background job.

## 9. Decisions and open items

Confirmed:

1. Editing keeps `/edit` with matching layout.
2. Home page is required and auto-created for every space; **Home is the tree root and the default parent** (revision 3).
3. Starred pages extend the `stars` table.
4. No real-time co-editing.
5. Confluence parity is the guiding principle.

Open (each has a proposed default in the text; none blocks Phase 0):

1. **Approval for the Home re-parenting data change** (repo rule 9) before Phase 1b.
2. **Shell mechanism** (5.1): A, B or C after the spike. **Proposed:** A.
3. **Routing** (5.2): Home at the space root, overview removed after 3d. **Proposed** as written.
4. **"Also delete child pages"** and trash purge/retention: include (**Proposed**) or leave out.
5. **Move across spaces:** keep restrictions when the mover is a target-space admin, otherwise remove with confirmation (**Proposed**).
6. **Copy attachments:** copy blobs (**Proposed**).
7. **Blog posts:** a core Confluence content type, currently out of scope. Add as its own phase after Phase 4?
8. **Macros in 3f** (layouts, page properties) are stretch; confirm priority.

## 10. Suggested order and branches

`fix/wiki-edit-route-issue` (Phase 0, if needed) → `feat/wiki-space-shell` (1a) → `feat/wiki-space-home` (1b, including the re-parenting) → `feat/wiki-page-hierarchy-ops` (1c) → `feat/wiki-editor-parity` (2) → `feat/wiki-page-links` (3a, 3b) → `feat/wiki-labels-macros` (3c, 3d) → `feat/wiki-include-layouts` (3e, 3f) → `feat/wiki-copy-move` (3g) → `feat/wiki-discovery` (4). Conventional commits, one per task, for example `feat(wiki): add space layout with shared page tree`.

## 11. Confluence parity matrix

"Matched" means the plan reproduces the documented behaviour. "Adapted" means the same idea with a deliberate difference. "Not planned" lists the reason.

| Confluence feature                                             | Status                             | Notes                                                                                                      |
| -------------------------------------------------------------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| Space sidebar with page tree rooted at the home page           | Matched                            | 1a, 1b                                                                                                     |
| New pages created under the space home                         | Matched                            | 1b.3                                                                                                       |
| Space home = overview page with macros                         | Matched                            | 3d, 5.2                                                                                                    |
| Change space home                                              | Adapted                            | We re-root the tree in one transaction; Confluence leaves re-parenting manual                              |
| Delete sends page to trash; children move up                   | Matched                            | 1c (per Atlassian docs)                                                                                    |
| Delete page hierarchy (also delete children)                   | Matched, optional                  | Cloud lacks it **(verify)**; open item 4                                                                   |
| Trash restore by space admin, to space root                    | Matched                            | 1c                                                                                                         |
| Archive removes from tree and search, links keep working       | Matched                            | 1c; subtree option **(verify)**                                                                            |
| Move page with children, attachments, comments; links adjust   | Matched                            | 1c, 3g (id-based links)                                                                                    |
| Move across spaces with restriction rules                      | Matched, mapped to our permissions | 3g                                                                                                         |
| Reorder by drag; sort children A-Z with undo                   | Matched                            | 1a, 1c                                                                                                     |
| Breadcrumbs, byline, page information                          | Matched                            | 2b                                                                                                         |
| Fixed vs full-width per page                                   | Matched                            | 2b                                                                                                         |
| Page restrictions (lock icon)                                  | Matched                            | exists; lock icon in tree and header                                                                       |
| Page history, compare, restore version                         | Exists                             | `version-list`, `diff-viewer`                                                                              |
| Inline and footer comments, reactions                          | Exists                             |                                                                                                            |
| Labels, content by label                                       | Matched                            | 3c, 3d                                                                                                     |
| Page links that survive rename and move                        | Matched                            | 3a                                                                                                         |
| Incoming links in page information                             | Matched                            | 3b                                                                                                         |
| Table of contents, child pages, page tree, recently updated    | Matched                            | 3d                                                                                                         |
| Include page, excerpt, excerpt include                         | Matched                            | 3e                                                                                                         |
| Page layouts (columns), page properties and report             | Matched, stretch                   | 3f                                                                                                         |
| Info / note / warning / tip panels, expand, code, status, date | Matched                            | 3d; check existing `panel` kinds                                                                           |
| Tasks, mentions, emoji                                         | Exists                             | task reports deferred                                                                                      |
| Jira issues macro with a filter                                | Adapted                            | issue chips exist; list-from-filter macro deferred                                                         |
| Space and global search with filters                           | Matched                            | 4                                                                                                          |
| Starred, recent, drafts on the global home                     | Exists, extended                   | 4                                                                                                          |
| Templates                                                      | Exists                             |                                                                                                            |
| Share dialog                                                   | Adapted                            | copy link first, notify later (2b)                                                                         |
| Space categories, space directory filters                      | Not planned                        | small spaces list is enough for now                                                                        |
| Page and space export (PDF, Word, XML)                         | Not planned                        | print view exists; add only on request                                                                     |
| Blog posts                                                     | Not planned                        | open item 7                                                                                                |
| Whiteboards, databases, smart links                            | Not planned                        | outside the wiki scope                                                                                     |
| Real-time co-editing with live cursors                         | Not planned                        | decided; the largest remaining gap. Reopening needs a new dependency and an architecture decision (rule 9) |
| Marketplace apps, CQL                                          | Not planned                        | no plugin model                                                                                            |
