# Agile (`develop`): UI problems, root causes and fix plan

**Status:** steps 1-10 implemented. Step 10 still needs an eyeball check at 1280px and 390px in English and Japanese (no browser was available).

Branch investigated: `develop` @ `2bcce94e`.
Scope: issue details, wiki page details, the create-issue modal, and the comment editor.

> **How this was investigated.** I read the code. I did **not** run the app: it needs Postgres, RustFS and Mailpit (`scripts/dev-up.sh`), and the sandbox has no browser. Causes 1, 2 and 4 are plain from the code. Cause 3 (modal not scrolling) is the most likely explanation from the code and a known browser quirk, and it should be confirmed in DevTools in step 0 of the plan before the fix is merged.

Project rules that shape the fixes (from `CLAUDE.md` / `AGENTS.md`):

- Every visible string goes through `next-intl`, and `messages/en.json` and `messages/ja.json` change together.
- Light theme only; use design tokens, no raw hex, no `dark:`.
- No new dependency without asking. (None are needed below: `radix-ui` is already installed and ships `Collapsible`.)
- A change is done only when `pnpm biome ci .`, `pnpm tsc --noEmit` and the relevant tests pass.
- If code and docs disagree, update the docs in the same change.

---

## 1. "+ Add" button takes a full row

**Where**

- Issue: `components/issues/issue-view.tsx`, the `<div><AddMenu … /></div>` between the description and the sections.
- Wiki: `components/wiki/page-view.tsx`, `<div className="-mt-3"><AddMenu … /></div>` below the details list.
- Component: `components/disclosure/add-menu.tsx`.

**Root cause**

`AddMenu` is one small ghost button (`h-7`), but it is mounted inside its own wrapper `<div>`. In both pages the parent is a `flex flex-col` with `gap-5` (issue) or `gap-6` (wiki), so that wrapper becomes a full-width flex item. One 28px button therefore costs a whole row plus a gap above and below. It also floats away from the sections it controls. The wiki page even needs a `-mt-3` hack to pull it back toward the list above it. A ghost button has no background, so it reads as a stray "+ Add" line.

**Solution**

Remove the standalone Add row. Item 4 replaces it with collapsible sections that carry their own forms, so there is no Add button left to fix. This avoids spending effort on a control that is going away.

If item 4 is postponed, the cheap interim fix is:

1. Put the `AddMenu` into the section header row it belongs to (the Description heading row in the issue, the details header in the wiki), so it shares a row with other content.
2. Delete the wrapper `<div>` and the `-mt-3` hack.

---

## 2. Issue description: white box and labelled "Edit" button

**Where**

- `components/issues/issue-description-section.tsx` (header with the `Edit` button).
- `components/wiki/editor-shell.tsx` (the box).
- `app/globals.css`, `.wiki-prose .ProseMirror { min-height: 10rem }`.

**Root causes (three separate things)**

1. **The read view is rendered by the editor chrome.** `EditorShell` always renders `rounded-lg border border-border bg-card`, which is white `#ffffff` on the `#fbfaf7` page background. It does this even when `editable={false}`.
2. **A footer hint that only makes sense while editing.** The bar "Select text for quick formatting · paste or drop images to attach them" (`editor.footerHint`) is rendered unconditionally, so it also shows in read mode.
3. **A 10rem empty area.** `.ProseMirror { min-height: 10rem }` sits inside `.wiki-prose`, and TipTap still renders a `.ProseMirror` element in read-only mode. A short or empty description therefore shows a 160px white box.
4. **A permanent labelled button.** `<Button variant="secondary" size="sm">Edit</Button>` is always visible in the heading row.

This also diverges from the project's own plan. `docs/reports/progressive-disclosure-plan.md` and the design-system skill say read mode should be "rendered content only", with `Edit` on hover/focus and, when empty, one muted line "Add a description". The implementation never reached that.

**Solution**

*Read mode*

- Give `EditorShell` a read presentation. When `editable` is false, render the root without `border`, `bg-card` or padding, and do not render the footer hint.
- Scope the min-height to editing only. Change the CSS to `.ProseMirror[contenteditable="true"] { min-height: 10rem; }`.
- Heading row: `Description` on the left, and on the right an **icon-only** ghost pencil button with `aria-label={t("edit")}`. Show it on `group-hover` / `focus-visible`, and always show it under `pointer-coarse:` (touch has no hover). No text label.
- Click on the description text enters edit mode. Links and images keep their behaviour: image clicks already open the lightbox via `onDescriptionImageClick`, and link clicks must not start editing.
- Empty description: render one muted `Add a description` text button that starts editing (string `descriptionEmptyPlaceholder` already exists; add `addDescription` if the wording differs).

*Edit mode (unchanged in behaviour)*

- Keep the bordered editor with the toolbar and footer hint, plus the existing Cancel / Save buttons.

Sketch for `EditorShell`:

```tsx
<div
  data-slot="editor-shell"
  data-editable={editable || undefined}
  className={cn("flex flex-col", editable && "rounded-lg border border-border bg-card", className)}
>
  {editable ? <EditorToolbar … /> : null}
  <EditorContent … className={cn("wiki-prose", editable && "px-4 py-3")} />
  {editable ? <div className="border-t border-border px-3 py-2 text-xs text-muted-foreground">{te("footerHint")}</div> : null}
  …
</div>
```

Risk to check: `EditorShell` is also used by the wiki editor and the create-issue dialog. Both are `editable`, so they are unaffected. Search for any `editable={false}` callers and screenshot them.

---

## 3. Create-issue modal: form overflows and is not scrollable

**Where:** `components/issues/create-issue-dialog.tsx` (lines ~355-512) on top of `components/ui/dialog.tsx`.

**Current structure**

```
DialogContent  flex flex-col max-h-[92vh] overflow-hidden p-0      <- clips everything
 └ fieldset    flex flex-1 flex-col min-h-0 border-0 p-0           <- layout container
    ├ DialogHeader
    ├ div.flex-1.overflow-y-auto                                    <- the intended scroller
    └ DialogFooter
```

**Likely root causes**

- **A. `<fieldset>` is the flex container in the scroll chain (primary suspect).** Browsers have long treated `fieldset` specially for sizing: it does not reliably shrink below its content height as a flex item or flex container, even with `min-h-0`. If it grows to full content height, the inner `overflow-y-auto` div never receives a bounded height and so never scrolls. The parent is `overflow-hidden`, so the surplus is silently clipped. That is exactly the reported symptom: the form is cut off *and* cannot be scrolled. The fieldset is only there to disable all controls while `busy`, which does not need it to be a layout box.
- **B. `max-h-[92vh]` replaces the base `max-h-[calc(100dvh-2rem)]`.** `cn()` uses `tailwind-merge`, so the override wins. `vh` on mobile browsers is the tallest viewport (with the URL bar collapsed). On a phone, a bottom-anchored sheet (`max-sm:bottom-0`) is taller than the visible area and the footer and Create button sit under the browser chrome.
- **C. Tall content.** The form is long: template select, project/type, summary, a TipTap editor (toolbar + 10rem min-height + footer hint), roughly ten pickers in a 2-column grid, start date, staged files. Cause A or B turns that into an unreachable form.

**Solution**

1. Take the `fieldset` out of the layout chain. Make the dialog a three-row layout that is independent of the fieldset, and wrap only the scrolling body in the fieldset (as a plain block):

```tsx
<DialogContent
  className={cn(
    "flex max-h-[calc(100dvh-2rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-xl",
    "max-sm:inset-x-0 max-sm:bottom-0 max-sm:top-auto max-sm:max-h-[92dvh] max-sm:translate-x-0 max-sm:translate-y-0 max-sm:rounded-b-none max-sm:rounded-t-xl",
    className,
  )}
>
  <DialogHeader className="shrink-0 px-5 pt-5 pb-3">…</DialogHeader>

  <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-4">
    <fieldset disabled={busy} className="m-0 min-w-0 border-0 p-0">
      …all fields, staged files, formError…
    </fieldset>
  </div>

  <DialogFooter className="shrink-0 border-t border-border px-5 py-3">
    <Button variant="secondary" disabled={busy} onClick={() => changeOpen(false)}>…</Button>
    <Button disabled={!title.trim() || busy} onClick={() => void create()}>…</Button>
  </DialogFooter>
</DialogContent>
```

   The fieldset is now a plain block inside the scroller, so it can be as tall as it likes and the scroller handles overflow.
2. Use `dvh` everywhere (`max-h-[calc(100dvh-2rem)]`, `max-sm:max-h-[92dvh]`) so mobile browser chrome is accounted for.
3. Add `overscroll-contain` on the scroller so scroll chaining does not move the page behind the modal.
4. Optional polish: shrink the editor inside this dialog (`className="[&_.ProseMirror]:min-h-24"`), so there is less to scroll.
5. Add `useId`-based ids to the inline worklog form later (see item 4). Not needed for this fix.

**Regression test**

Add `e2e/create-issue-dialog.spec.ts`. At viewports 1280x600 and 390x640, open the dialog and assert:

- the Create button is inside the viewport;
- the body's `scrollHeight > clientHeight`;
- after `scrollTop = scrollHeight`, the last field is visible.

**Step 0, confirm before coding:** open the dialog at a short viewport (about 1280x600), select `fieldset[disabled]` in DevTools and compare its height to the dialog's `max-height`. If the fieldset is taller than the dialog, cause A is confirmed. If it is not, look at B and at the parents that pass `className` into `CreateIssueDialog` (`board-overlays-client.tsx`, `issues-client.tsx`, `backlog-section.tsx`, `epics-client.tsx`).

---

## 4. Replace "+ Add" with collapsible, folded-by-default forms

**Requirement:** instead of an Add menu, show the input forms themselves in both the issue and the wiki page. Each is collapsible, starts folded, and starts open when it already has values.

### Today

| Page | Add menu items | Current add UI |
|---|---|---|
| Issue | Checklist item | inline input (already, but hidden until revealed) |
| Issue | Child issue | `CreateIssueDialog` (modal) |
| Issue | Link issue | `LinkIssueDialog` (modal) |
| Issue | Attachment | hidden file input; dropzone shown only when files exist |
| Issue | Log time | dialog in `worklogs-section.tsx` |
| Wiki | Label | inline input (`PageLabels`, hidden until revealed) |
| Wiki | Related issue | `IssuePicker` (modal) |
| Wiki | Attachment | hidden file input |

Empty sections currently render `null` and the Add menu brings them back. Several sections also have their own small "+ Add child / + Add related issue / + Add attachment" ghost buttons in their headers, which add to the same visual noise as item 1.

### Target design

One new primitive, `components/disclosure/collapsible-section.tsx`, built on Radix Collapsible (already available via `radix-ui`):

```tsx
<CollapsibleSection
  icon={Paperclip}
  title={t("attachments")}
  count={attachments.length}      // shown next to the title
  summary={…}                      // optional one-line preview while folded
  hasValues={attachments.length > 0 || uploads.items.length > 0}
>
  {/* the existing list, then the add form */}
</CollapsibleSection>
```

Behaviour:

- **Initial state:** `open = hasValues`. Folded when empty.
- **When values appear later** (the first item is added, or files are dropped on the page), the section opens. It does not auto-close afterwards. The person can fold it by hand. Never persisted: this keeps the existing rule in `use-revealed.ts` and the design system ("per-visit reveal state, never persisted").
- **Header** is a real `<button aria-expanded aria-controls>` with chevron, icon, title, count and optional summary. The whole header row is the tap target (`pointer-coarse:h-11`). Keyboard: Enter/Space. No hover-only controls.
- **Body stays mounted while folded** (`forceMount` plus `hidden`), so a half-typed label, link search or worklog is not lost when the section is folded. This matches the plan's rule "unsaved edits are not lost when a section collapses".
- **A group wrapper** renders the sections as one `divide-y border-y border-border` list. This is the look the wiki details block already has, so five issue rows and three wiki rows read as one compact list instead of scattered blocks.
- **Permissions:** a row with no values and no right to add (for example `!canEditChecklist`, or the page is archived or the viewer cannot edit) is hidden entirely. Rows with values but no edit right show read-only with no form.

### Per section

**Issue (`issue-view.tsx`)**

| Section | Body when open |
|---|---|
| Checklist | existing `Checklist` (its add input is already inline; pass `focusAdd` when the person opens the section) |
| Child issues | list + progress, then an inline quick-create row reusing the board's `components/board/inline-create-row.tsx` (title field, parent preset). A "More options" link opens `CreateIssueDialog` with `defaultParentId`. |
| Linked issues | list grouped by relation, then an inline form: relation `Select` + issue search + "Link" button. Extract the dialog body of `LinkIssueDialog` into `LinkIssueForm`; the dialog keeps working by wrapping the same form. |
| Attachments | `AttachmentDropzone` + `UploadList` + files. Opens automatically while `uploads.items` is not empty. |
| Time tracking | total/entries, then an inline form: minutes, date, comment, "Log time". Extract the dialog body of `worklogs-section.tsx` into `WorklogForm`. Use `useId` for field ids (the dialog uses fixed ids such as `worklog-minutes`). |

Dev links, "mentioned in" and the issue meeting line are read-only; they stay as they are and still hide when empty.

**Wiki (`page-view.tsx`)**

| Section | Body when open |
|---|---|
| Labels | chips + the existing inline add input (already built in `PageLabels`) |
| Related issues | chips list + an inline "search issues to link" field. Reuse the search behind `IssuePicker` (`components/wiki/editor/issue-picker.tsx`) as an inline results list. |
| Attachments | list + a "Choose file" button / dropzone; the hidden input stays in `page-view.tsx` |
| Backlinks | read-only, no form; hidden when empty |

The wiki rows already use `PageMetaRow`. Either wrap it (`CollapsibleSection` renders a `PageMetaRow`-style header) or migrate the three editable rows to the new component. Keep the 36 (`w-36`) title column so the rows stay aligned.

### Code to remove or change

- Remove `AddMenu` usage and the wrapper divs from `issue-view.tsx` and `page-view.tsx`.
- Remove `useRevealed` and every `revealed` prop (`IssueChecklistSection`, `PageLabels`). Delete `components/disclosure/add-menu.tsx` and `use-revealed.ts` if nothing else uses them (`app/showcase/disclosure-demos.tsx` does; update the demo to show `CollapsibleSection`).
- Remove the per-section header "+ Add …" buttons in `child-issues.tsx`, `linked-issues.tsx`, `page-related-issues.tsx`, `page-attachments.tsx`. Forms are now in the body.
- `issue-view.tsx` no longer needs the `childOpen` / `linkOpen` / `logOpen` state for the Add menu. Keep `childOpen` only for the "More options" handoff.
- i18n: add the new strings (for example `issues.sections.*`, `addChild`, `linkIssue`, "More options", expand/collapse labels) to `messages/en.json` and `messages/ja.json` together. Remove the `addMenu.*` keys that become unused.
- Docs, in the same change: `.claude/skills/design-system/SKILL.md` (the "Progressive disclosure" bullet that names `AddMenu` / `useRevealed`), `docs/ui-checklist.md`, `docs/features.md`, `docs/user-guide.md`, and a status note in `docs/reports/progressive-disclosure-plan.md` (it currently specifies "one Add menu"; this change supersedes it).
- Tests: update any unit or e2e test that clicks "Add" then picks a menu item. Search `e2e/` and `tests/` for `addMenu` and `add-menu-trigger`.

---

## 5. Comment editor: make it good enough (no need to copy Jira)

**Where**

- Issue: `components/issues/comment-composer.tsx`, `comment-editor.tsx` (editor and `CommentToolbar`), `comment-thread.tsx`.
- Wiki: `components/wiki/page-comment-composer.tsx`.
- Shared frame: `components/comments/comment-composer-frame.tsx`.

**Read this first: the screenshots may be stale.** They are from the deployed build (`agile-dawn.vercel.app`). On `develop`, the last commits (`0dbb4f39` "compact the composer and unify its controls", `bc7c8be0`, both 2026-12-20) already changed this area:

- the editor is one line tall by default (`min-h-9`), not the tall empty box in the screenshots;
- there is no avatar column inside the composer frame;
- the disabled Comment button now uses muted tokens.

So step 8a below is to re-check the composer on a build of `develop` at 390px before changing anything. Only the items that still hold in `develop` are listed as problems.

**Step 8a result (checked against the code on `develop`; no browser was available).** Already fixed on `develop`: the one-line editor, the missing avatar column, muted disabled button, and the formatting row is already a single `flex-nowrap overflow-x-auto` strip, so only its position (below the text) and a fade edge were left. Problems 1 to 5 below all still held. **Step 8b** fixes them: `CommentComposerActions` and `useFocusWithin` in `components/comments/`, the formatting row and link form above the text, `useComposerShortcut` for `M` (it marks its scope with `data-composer-shortcut`, which reveals the composer's resting "M to comment" hint), and the new strings. Still to confirm by eye at 390px in English and Japanese before closing the item.

**What still looks weak on `develop` (from the code)**

1. **Controls are always visible.** The action row (`@`, attach, `T`, Cancel, Comment) is shown even when the box is untouched, so a quiet one-line field still carries a row of buttons. A comment box nobody is using should look like one line.
2. **Up to three stacked layers when formatting is on.** Editor, then the formatting row (`CommentToolbar`, 11 icons), then the action row. The plan moves the formatting row above the editor. On a 390px phone the formatting row is likely to wrap onto two lines.
3. **Cancel is hidden until there is content** (`canCancel`), so an expanded empty composer has no visible way out except tapping elsewhere.
4. **No quick way in.** Nothing focuses the composer from the keyboard.
5. **Two copies of the same behaviour.** The issue and wiki composers each build their own action row. Any fix has to be done twice unless it goes into the shared frame.

**Solution (small, no new dependency)**

1. **Quiet by default, full on focus.** Keep the editor mounted (so drafts and TipTap state are never lost) and only show the action row while the composer has focus, has content, has files, or has an error. Use `focus-within` plus a "has content" flag. Do **not** switch to `CollapsedComposer`, which unmounts the editor. It is meant for plain inputs and would drop editor state.
2. **Formatting row above the text, one row, no wrapping.** Like Jira, the formatting row opens **above** the text field, inside the frame. Today `CommentEditor` renders `CommentToolbar` after `EditorContent`; render it before it. It stays behind the `T` toggle in the action row. The row becomes a single `flex-nowrap overflow-x-auto` strip with `shrink-0` buttons and a fading edge, so on phones it scrolls sideways instead of using two lines. Resulting stack when open:

   ```
   [ B I S </> • 1. ❝ {} 🔗  ← scrolls sideways ]
   [ text field                                  ]
   [ @ 📎 T                     Cancel  Comment  ]
   ```

   Notes: the text field moves down by one row when the toggle is switched on, so keep focus in the editor (the existing `wasToolbarOpen` effect already does this) and keep the toggled state for the visit only. The link form (`linkOpen`) also opens in the toolbar area, so move it above the text with the toolbar.
3. **Always a visible exit when expanded.** Show Cancel whenever the action row is shown. Escape also cancels (already true for compact composers; extend to the main one when the field is empty).
4. **Keyboard shortcut `m`** focuses the main comment composer and scrolls it into view. Ignore the key while the focus is in an input, textarea or contenteditable, and when a modifier key is held. Put the listener in `IssueDiscussionTabs` (and the wiki comments section), not inside the composer. Show the hint in the placeholder or the submit hint only on `sm` and up.
5. **Mobile sizes.** Keep the 40px (`max-md:size-10`) targets. Check that the Comment button is always reachable without scrolling the formatting row.
6. **Move the shared bits into `components/comments/`.** Add `CommentComposerActions` (tools on the left, Cancel + submit on the right, char counter) and use it from both composers. This removes the duplicate layout and gives a single place for the focus-within logic.

Sketch of the visibility rule:

```tsx
const showActions = focused || hasContent || files.length > 0 || Boolean(error);
// CommentComposerFrame already styles focus-within; track `focused` with onFocus/onBlur on the frame
{showActions ? <CommentComposerActions … /> : null}
```

**Later, only if wanted** (not part of "good enough"; first check whether the thread already has them): an "edited" marker, newest/oldest sort, and copy-link on a comment.

**Files**

`comment-composer.tsx`, `comment-editor.tsx`, `page-comment-composer.tsx`, `comment-composer-frame.tsx`, new `components/comments/comment-composer-actions.tsx`, `issue-discussion-tabs.tsx`, `components/wiki/page-comments.tsx`, `messages/en.json` and `messages/ja.json` (placeholder text, `m` hint), `docs/ui-checklist.md`.

## 6. One issue-search UI for the link dialog, the wiki picker and the issue list

**Where**

- Issue: `components/issues/link-issue-dialog.tsx`.
- Wiki: `components/wiki/editor/issue-picker.tsx`.
- Issue list: `components/issues/filter-bar.tsx` (toolbar search) and `app/w/[ws]/p/[key]/issues/issues-client.tsx` / `issues-table.tsx`.

**Today**

Both modals already do a debounced server search and render a result row with `TypeDot`, `IssueKey`, the title and `StatusLozenge`. They differ in details: the dialog adds a relation select and a selected row plus a footer, the picker picks on click and has its own loading/error/retry markup, and each keeps its own copy of the debounce, request-cancellation and empty states. The issue list has a third search box in its toolbar with its own markup.

**Problem**

Three copies of the same search behaviour drift apart: different debounce handling, different loading/error/empty text, different row markup, and no shared keyboard model. The result is that the same issue looks slightly different in each place.

**Solution (recommended)**

1. Extract `components/issues/issue-search/`:
   - `issue-search-input.tsx` - search icon, input, debounce, cancel in-flight requests, `aria-busy`.
   - `issue-search-results.tsx` - the result row (`TypeDot`, `IssueKey`, truncating title, `StatusLozenge`), plus loading, empty, error and retry states.
   - `use-issue-search.ts` - query state, debounce, request guard, retry nonce.
2. `LinkIssueDialog` becomes the search input + results + relation select + footer around the shared pieces; selection stays its own state.
3. `IssuePicker` becomes the shared input + immediate-pick results.
4. The issue list keeps its `Table` layout (columns, sorting, bulk selection are page features) but uses the same search input and the same cell renderers, so a row reads identically in the toolbar and in the two modals.
5. Keyboard model shared by both modals: `↑`/`↓` move the active result, `Enter` picks it, `Esc` closes; the active row is `aria-selected` and scrolled into view.

**Open question:** "same UI for the issue list table" can mean (a) the modals should show results in the issue table's column layout, or (b) the issue list should reuse the modals' search-and-result component. This plan assumes (b); (a) would turn the pickers into mini tables and is a bigger change.

---

## 7. Wiki page header: one row for metadata and actions

**Where**

- `components/wiki/page-view.tsx` (the `PageHeader` call: `meta` and `actions`).
- `components/wiki/page-actions-client.tsx` (Edit, Watch, Star, `...` menu).
- `components/issues/watch-button.tsx` (the Watch control it renders).
- `components/shell/page-header.tsx` (the shared title/meta/actions layout).
- `messages/en.json`, `messages/ja.json` for the split metadata strings.

**Today**

The meta line is one interpolated sentence - `Edited by Demo Owner · Dec 20 · v1 · 1 view` (or the draft variant) - followed by a separate actions cluster: full-width icon, `Edit`, `Watch page 0`, `Star`, `...`. The full-width button is rendered in `page-view.tsx` while the rest come from `PageActionsClient`, so the cluster has no single owner or size rule. Text is `text-sm` meta and buttons mix `h-8`, `size-8` and the Watch control's own size.

**Decisions (answered)**

1. Desktop is one row; at 390px the header wraps to two rows (title + actions, then the meta line).
2. The row shows everything compact: editor, relative last-edited time, view count, version badge and the draft note when one exists.
3. Semantic tints: author in foreground, date and views muted, version as a subtle badge, draft in the highlight tint, actions neutral with `Edit` as the only primary. The verification badge keeps its own line below (show by exception).

**Solution**

- Replace the single `meta` sentence with `WikiPageMeta`, a row of separate items, each with a stable size (`text-xs leading-5`) and its own token:
  - editor: `Edited by <name>` with the name in `text-foreground font-medium`;
  - last edited: `<time dateTime title={absolute}>2h ago</time>` in `text-muted-foreground`;
  - views: `Eye` icon + count in `text-muted-foreground`;
  - version: a small `v3` badge (`bg-primary-subtle text-primary-strong`);
  - draft: a `Draft` chip (`bg-highlight text-foreground`) only when a draft exists;
  - no-content: the existing `noContentPublished` message.
  - Separate with a muted `·` or `gap-2` and keep them wrapping inside their own line.
- Move the full-width toggle out of `page-view.tsx` into `PageActionsClient` (or a new `WikiPageHeaderActions`), so one component owns every action and one size rule applies: `Button size="sm"` for `Edit`, `size="icon-sm"` for the icon buttons (Watch, Star, full-width, `...`), all `max-md:h-8`/`max-md:size-8` on touch. `WatchButton` gets the same height instead of its own.
- `PageHeader` gets a layout that keeps title, meta and actions on one row from `md` up (`flex-wrap` with `md:flex-nowrap`), and at 390px produces two rows: title + actions, then meta (`order` classes). No horizontal scrolling.
- Keep `Edit` as the only primary; `...` keeps the secondary actions (copy link, permissions, move, archive, star, watch where they already live - do not duplicate).
- i18n: add `wikiPage.editedBy`, `lastEdited`, `viewsShort`, `versionShort`, `draft`, and keep the absolute date for the tooltip; remove `meta`/`metaWithDraft` once unused.

**Acceptance**

- At 1280px the title, every meta item and every action share one row, with matching heights.
- At 390px there are exactly two rows and nothing overflows horizontally.
- Author, date, views, version and draft are visually distinct by more than colour alone where it matters (badge shapes, the `Draft` word).
- English and Japanese both fit; the `ja` meta line does not force a third row at 390px.

**Checks**

`pnpm biome ci .`, `pnpm tsc --noEmit`, the wiki component/e2e specs, and screenshots at 1280/390 in English and Japanese.

---

## Plan

Small, independently shippable changes, ordered by risk and value.

| # | Change | Files | Size | Depends on |
|---|---|---|---|---|
| 0 | Reproduce item 3 in a browser (short viewport, desktop and phone width) and confirm cause A or B | none | 15 min | none |
| 1 | **Create-issue modal scroll fix** (item 3) | `create-issue-dialog.tsx`, new `e2e/create-issue-dialog.spec.ts` | S | step 0 |
| 2 | **Description read mode** (item 2): borderless read view, icon-only edit, no footer hint in read mode, min-height only while editing, "Add a description" empty state | `editor-shell.tsx`, `issue-description-section.tsx`, `app/globals.css`, `messages/*` | S | none |
| 3 | **`CollapsibleSection` + group** primitive, with a showcase demo and a unit test for "open when it has values, stays mounted when folded" | `components/disclosure/collapsible-section.tsx`, `app/showcase/disclosure-demos.tsx`, `tests/` | S | none |
| 4 | **Extract inline forms**: `LinkIssueForm`, `WorklogForm`, inline related-issue search; dialogs become thin wrappers around them | `link-issue-dialog.tsx`, `worklogs-section.tsx`, `components/wiki/editor/issue-picker.tsx`, new form files | M | none |
| 5 | **Issue page**: swap Add menu for the section group (checklist, child, linked, attachments, time) | `issue-view.tsx`, `issue-checklist-section.tsx`, `child-issues.tsx`, `linked-issues.tsx`, `issue-attachments-section.tsx`, `worklogs-section.tsx` | M | 3, 4 |
| 6 | **Wiki page**: swap Add menu for the section group (labels, related issues, attachments); this also resolves item 1 | `page-view.tsx`, `page-labels.tsx`, `page-related-issues.tsx`, `page-attachments.tsx`, `page-meta-row.tsx` | M | 3, 4 |
| 7 | Cleanup: delete `AddMenu`, `useRevealed`, unused strings; update the docs listed above; update e2e | see "Code to remove" | S | 5, 6 |
| 8a | Re-check the comment composer on a current `develop` build at 390px (the screenshots look older than the latest composer commits) | none | 15 min | none |
| 8b | **Comment editor** (item 5): quiet-until-focus action row, single scrollable formatting row, visible Cancel, `m` shortcut, shared `CommentComposerActions` for issue and wiki | files listed in item 5 | S-M | 8a |
| 9 | **Shared issue-search UI** (item 6): extract the input, result row and hook; use them in the link dialog, the wiki picker and the issue list toolbar | new `components/issues/issue-search/*`, `link-issue-dialog.tsx`, `issue-picker.tsx`, `filter-bar.tsx`, `issues-table.tsx` | M | none |
| 10 | **Wiki header one-row layout** (item 7): split metadata into coloured items, move all actions into one cluster with one size rule, one row on desktop / two on mobile | `page-view.tsx`, `page-actions-client.tsx`, `watch-button.tsx`, `page-header.tsx`, `messages/*` | S-M | none |

Steps 1 and 2 are independent and can ship first as quick wins. Step 3 onward is the larger redesign.

**Checks per step:** `pnpm biome ci .`, `pnpm tsc --noEmit`, `pnpm vitest run`, and the affected `pnpm e2e` specs. For UI steps also take screenshots at 1280px and 390px in English and Japanese (the project's own checklist in `docs/reports/progressive-disclosure-plan.md`). Run `graphify update .` after structural changes, as `CLAUDE.md` asks.

### Acceptance criteria

1. **Add button:** neither page has a standalone "+ Add" row.
2. **Description:** reading an issue shows plain text with no border, white box, footer hint or reserved height. The pencil appears on hover, focus, or always on touch. An empty description shows one muted line. Editing looks exactly as it does today.
3. **Modal:** at 1280x600 and 390x640 the header and footer stay visible and the form body scrolls to the last field.
4. **Collapsible forms:**
   - an empty section is folded;
   - a section with values is open;
   - folding keeps typed text;
   - the page-level file drop opens Attachments;
   - everything works by tap and keyboard;
   - sections the viewer cannot edit and that are empty are not shown.

5. **Comment editor:** on 390px an untouched composer is one line with no button row. Focusing it, typing, or attaching a file shows the action row with a visible Cancel. The formatting row opens above the text and never wraps (it scrolls sideways). Pressing `m` outside a text field focuses the composer. Typed drafts survive blur and re-focus. Issue and wiki composers behave the same.

### Risks

- **Hiding too much** (called out in the progressive-disclosure plan): a folded row must still show its count or key state, for example "Time tracking 3h 20m" or "Linked issues 2 · 1 blocking". Keep show-by-exception items visible.
- **Five folded rows on the issue page** could feel heavier than one Add button. Mitigate by grouping them in one divided list and keeping header rows to about 40px. Evaluate with screenshots before step 7.
- **Dialog to inline refactors** (link, worklog) are the largest behaviour risk. Keep the dialogs as wrappers around the same form components so existing flows (Cmd+Enter, error toasts, focus) are tested once.

### Open questions for you

1. **Child issue:** inline quick-create plus "More options" (recommended), or keep the full dialog from the section's body?
2. **Fold state:** per visit only (matches the existing design rule), or remembered per person?
3. **Issue search (item 6):** should the modals adopt the issue table's column layout (a), or should the table reuse the modals' shared search-and-result component (b, assumed above)?
