# Comments and replies UI: plan

**Status:** implemented: phases 1-3, the Later items (wiki reactions, wiki comment paging, inline anchored markers, wiki composer attachments) and the known leftovers. The only remaining cleanup is moving the comment strings into one `comments` namespace.

**Goal.** Every comment in the app (issue comments, wiki page comments, anchored wiki comments) looks and behaves the same, and looks good. Same row, same spacing, same actions, same composer. Nothing else is in scope for the first pass.

## Current state (short)

- **Issue comments** (`components/issues/comment-*`): rich editor, replies, reactions, attachments, permalinks. The row has a floating bordered toolbar and a ring highlight; the inline edit sits in a bordered box.
- **Wiki comments** (`components/wiki/page-comments.tsx`): plain textarea, plain text body, text-button actions, full recursive reply rows, no edit.
- **Anchored comments**: dialog with a textarea, plain text.

The two main surfaces share nothing: different avatar sizes (`size-7` vs default), different meta (`formatDateTime` vs date only), different actions (floating icon toolbar vs text buttons), different order (newest-first vs oldest-first).

## Problems to fix

1. Two visual languages for the same thing.
2. Replies look and act differently on each surface.
3. Wiki comments ignore data the backend already stores (rich body, edits).
4. Boxes, borders and shadows around comments make threads feel heavy.
5. The issue toolbar overlaps text on narrow screens.

## Principles

- **One kit.** A shared `components/comments/` kit owns the row. Surfaces pass data, slots and which actions they support. They never restyle the row.
- **Content first.** The comment text is the loudest thing. Everything else is small and muted.
- **No boxes.** See the visual spec below.
- **Flat replies.** One level, never nested.
- **One order.** Roots newest-first, replies oldest-first, composer on top, on every surface.
- **Keep it simple.** Reuse what exists. Do not add tables, endpoints or features in the first pass unless the shared look needs them.

## Visual spec

Follow this literally. It is the main deliverable.

### 1. No box around comments

- A comment is **not** a card. No `border`, `rounded-*` frame, `bg-card`, `shadow-*` or ring on the row.
- A comment is: avatar on the left, text on the right, on the page background.
- Separate comments with whitespace (`py-3` or `gap-4`), not rules. Drop `border-b` between rows.
- Remove the `ring-2` highlight. For a permalinked comment use a soft background tint (`bg-muted/50`) with `rounded-md` and a small negative margin (`-mx-2 px-2`) that fades out after about 2 seconds. Do not use `target:ring`.
- Reply branch: a thin left line is allowed (`border-l border-border pl-3`) and is the only line in the thread. Replies themselves are also unboxed.

### 2. Row layout

```
[avatar 28]  Name  ·  2h ago  ·  edited
             Comment text, normal weight, text-sm, leading-relaxed.
             [attachment chips]  [reaction chips]
             Reply   React   ⋯
             └─ [avatar 20]  Name · 1h ago
                Reply text
                Reply   React   ⋯
             View all 5 replies
```

- Avatar: 28px on roots, 20px on replies. Same component everywhere.
- Name: `text-sm font-medium` (not bold, not larger).
- Time and markers: `text-xs text-muted-foreground`, same line as the name, separated by a middle dot or `gap-2`. Use `<time dateTime>` with the full date in `title`. Relative time ("2h ago") up to 7 days, then a short date.
- Body: `text-sm`, `leading-relaxed`, `text-foreground`, `break-words`. Paragraph spacing `mt-1`. Same renderer for issue and wiki.
- Gap between avatar and text: `gap-3`. The text column is `min-w-0 flex-1`.

### 3. Actions

- **No floating toolbar, no bordered button group.** Actions sit **under the text** in one muted line: `Reply`, `React`, then a `⋯` menu.
- Style: ghost text buttons, `text-xs text-muted-foreground hover:text-foreground`, height 24px, no border.
- `⋯` menu holds `Copy link`, `Edit`, `Delete` (and `Resolve`/`Reopen` where it exists). Delete is last and destructive-coloured.
- Desktop: the action line is visible at low contrast and brightens on hover/focus-within, or appears on hover if you prefer less noise. Keyboard focus must always reveal it. Touch: always visible.
- Every icon-only control has an `aria-label`. Touch targets are at least 44px on mobile (padding, not larger icons).
- This also fixes the narrow-screen overlap: there is nothing positioned absolutely over the text.

### 4. Reactions and attachments

- Reaction chips: small pill, `text-xs`, `bg-muted`, no border; the active (own) reaction uses `bg-primary/10 text-primary`. The add button is a ghost icon of the same height.
- Attachment chips: same pill style as reactions (borderless, `bg-muted`). Images keep their inline preview and lightbox.

### 5. Composer

- One composer look on every surface: the editor on the page background with a single subtle bottom border or a light `bg-muted/40` field. It is the only bordered element near comments, because it is an input.
- Avatar of the current user on the left (same sizes as rows), editor right, `Send` button right-aligned below. Cancel only appears when editing or replying.
- Editing a comment happens **in place**, in the same composer look, not in a nested bordered box.
- Reply composer is the same composer in compact size, shown under the action line when Reply is clicked.

### 6. States

- **Edited / deleted:** muted `edited` text next to the time. A deleted comment shows muted italic "Comment deleted" with no actions and keeps its replies.
- **Resolved (wiki):** a small muted `Resolved` label next to the time. The thread collapses to its first line with "Show thread". No card, no coloured background.
- **Anchor quote (wiki):** a single `border-l-2 border-primary/60 pl-2 text-xs text-muted-foreground italic` line above the text. Same style on every surface.
- **Empty:** one line of muted text with a "Write a comment" prompt that focuses the composer.

### 7. Spacing and responsiveness

- Spacing scale only: `gap-3` inside a row, `py-3` between rows, `mt-1` between text and actions.
- The layout is a single column at all widths. At 390px the action line wraps and the composer button drops below the editor.
- Colours use theme tokens only (`foreground`, `muted-foreground`, `muted`, `primary`, `border`). No new colours. Dark mode must work without extra rules.

## Shared kit

New `components/comments/`:

- `comment-row.tsx` - avatar, meta, body slot, attachments/reactions slots, action line, replies slot. Variants: root, reply, deleted.
- `comment-actions.tsx` - `Reply`, `React`, `⋯` menu and the hover/focus rule.
- `comment-composer-frame.tsx` - the one composer look, with a rich or plain editor slot.
- `comment-reply-list.tsx` - the preview/expand/fewer controls.
- `comment-empty.tsx` - the empty state.

`components/issues/comment-item.tsx` and `components/wiki/page-comments.tsx` become thin compositions of the kit. Keep existing primitive names and props where tests use them.

## Phases

### Phase 1: Shared kit and visual pass (main work)

- Build the kit and apply the visual spec above.
- Issue comments render through the kit with **identical behaviour**. Only styling and markup change.
- Wiki comments render through the same row, meta, actions, empty state and composer frame. Body stays plain text for now.
- Same order, same time format, same avatar sizes everywhere.
- Add a `/showcase` page with root, reply, deleted, resolved, reactions, attachments and mobile variants.

**Done when:** existing tests pass unchanged, and issue and wiki comments are visually indistinguishable in screenshots at 1280px and 390px, with no box, ring or floating toolbar anywhere.

### Phase 2: Wiki catches up (only what exists already)

- Rich composer (the `comment` preset with mentions) and render `bodyJson` with the shared body renderer, falling back to `bodyText`.
- Edit comment (`updatePageCommentSchema` exists; add the action and use the in-place composer).
- Replies use the same flat list and controls as issues (latest 2, "View all N").
- Permalink and copy link.

**Done when:** a wiki comment can be written rich, edited and replied to, and looks the same as an issue comment.

### Phase 3: Issue replies and polish

- Replies get the same action line as roots (react, copy link, edit, delete).
- Mobile pass: 44px targets, composer usable at 390px.

### Later (not in this plan)

Each of these needs backend work or is a separate feature. Do them only after phases 1-3 ship, in their own PRs:

- Wiki reactions (`page_comment_reactions` table).
- Cursor paging for wiki comments.
- Inline markers and highlights in the reading text for anchored comments.
- Wiki attachment upload in the composer.

### Known leftovers from the phase 1-3 review

- Unused keys `wikiPage.editedSuffix` and `wikiPage.resolvedSuffix`.
- Comment strings still live in the `issues` namespace; move them to `comments` in one commit.
- Editor toolbar buttons are still about 28px on mobile (shared with the wiki editor).
- The deleted marker `(deleted)` no longer appears in the meta line; only the tombstone text shows.
- The current user's avatar next to the composer is not added.
- The anchored-comment dialog still uses a plain textarea.
- `docs/ui-checklist.md` still needs the no-box rules.

### Cleanup

- Merge duplicate strings into one `comments` namespace, updating `en.json` and `ja.json` together, in one commit at the end.
- Component tests for the kit variants; update `docs/ui-checklist.md` with the no-box rules; update this report's status.

## Decisions

1. Comments are unboxed. Only the composer has a border.
2. One action model: `Reply`, `React`, `⋯` (Copy link, Edit, Delete, plus Resolve on wiki). Same on roots and replies.
3. One order: roots newest-first, replies oldest-first, composer on top.
4. Wiki and issues share the same row, body renderer and composer look. Features that need new tables or endpoints wait.
5. Surface-specific things stay: issue Comments/Activity tabs; wiki resolve, anchor quote and selection-to-comment flow.

## Risks

- **Regression.** `comment-item.tsx` is 486 lines with many tests. Phase 1 changes markup and classes only; run the tests after each step.
- **Wrong write path.** Wiki and issue comments use different services. The kit takes callbacks and never calls either service directly.
- **Scope creep.** If a task needs a migration or new endpoint, move it to "Later".
- **i18n churn.** Rename keys once, at the end.
