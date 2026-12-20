# Comment editor UI: findings and plan

**Status:** implemented for the editor chrome (prose parity, stable height, focus ring, grouped toolbar behind an Aa toggle, roving focus, link form, Escape, length counter, spinner/reserved Cancel, wiki parity and touch sizes). Not done: a tooltip component (the repo has none, so native titles stay), disabling the bubble menu on touch, focus return after submit, and the e2e spec. Visual checks at 1280/390 en+ja are pending.

**Scope.** `CommentEditor` (`components/issues/comment-editor.tsx`), its two hosts (`components/issues/comment-composer.tsx`, `components/wiki/page-comment-composer.tsx`), the shared frame (`components/comments/comment-composer-frame.tsx`), the formatting toolbar and selection bubble menu (`components/wiki/editor/*`), and the editor content styles. Reviewed in code and on the issue, wiki and showcase screenshots at 1280px and 390px, English and Japanese.

**Goal.** Make the comment editor look and behave like the comment it produces: one writing surface, one action bar, the same content styles before and after posting, the same affordances on every comment surface, and a mobile layout that leaves room for the text.

## What it is today

- TipTap with the shared `comment` preset (no headings, tables, rules, task lists), an `aria-label`, a CSS placeholder and `min-h-16` (`min-h-8` when compact).
- An always-visible formatting row under the editor: bold, italic, strike, code, bullet list, ordered list, quote, code block, link.
- A selection bubble menu that repeats bold, italic, strike, code, link (plus annotation on images).
- A bottom row per host: issue composer = @, attach, `⌘↵` hint, Cancel, Comment/Reply; wiki composer = @, Cancel, Submit. No attach or hint on wiki.
- The frame is `bg-muted/40` with a transparent border that turns `border-border` on `focus-within`.
- Images are pasted/dropped (issue only) and inserted inline; attachments are queued as chips below the editor.

## Findings

### Layout and hierarchy

1. **Two toolbars compete.** The always-visible formatting row and the bubble menu duplicate bold, italic, strike, code and link. On a 64px editor, the chrome is taller than the text.
2. **The writing surface is sandwiched.** Formatting icons sit between the text and the send row, so the primary action is far from the caret.
3. **No stable height.** `CommentEditor` returns `null` until TipTap initializes (`immediatelyRender: false`), so the composer jumps from placeholder to editor on mount.
4. **Misaligned text and tools.** The editor body is `px-1`, the toolbar is `px-1` but its buttons add their own padding; the first glyph and the first icon do not line up.
5. **No length feedback.** The server enforces 5,000 characters (`commentTooLong`), but the UI only says so after submit.
6. **Weak busy state.** Sending only disables; there is no spinner, no `aria-busy`, and no optimistic clear.
7. **Link entry shifts the layout.** The inline link form appears between the editor and the toolbar, has no Cancel button (Escape only) and no hint about accepted schemes.

### Content styling

8. **Edit does not look like the result.** The editor content is not inside `.wiki-prose` (or any equivalent), so lists, quotes and code blocks fall back to browser defaults, while the posted body is rendered by `CommentBody`. What you write is not what gets posted.
9. **Placeholder only.** The first empty paragraph has a CSS placeholder; there is no hint of the supported formatting or shortcuts.
10. **Unconstrained inline images.** Pasted images have no `max-w-full` in the editor and can blow out the composer width.

### Toolbar and controls

11. **Mixed control sizes.** `ToolButton` is 32px on touch and 28px at `md+`, while the bottom row's @ and attach buttons are `icon-sm` (28px everywhere). Touch targets differ inside one composer.
12. **`title` is the only tooltip.** Icon-only controls explain themselves with the native title; there is no tooltip component and no shortcut hint.
13. **No grouping.** Nine buttons in one undifferentiated row: inline marks, block types and link are not separated.
14. **Bubble menu overlap.** It covers the selected line, which is worse on a phone where the menu and the keyboard both take space.

### Composer parity

15. **Issue and wiki differ.** Issue = @, attach, hint, Cancel, Send; wiki = @, Cancel, Send. Same editor, different affordances.
16. **The action row jumps.** Cancel only renders when the draft is dirty or `onCancel` exists, so the row changes width and position while typing.
17. **Silent draft loss.** Cancel clears the document without confirmation.

### Accessibility and keyboard

18. **No roving focus.** The toolbar has `role="toolbar"` but Tab walks all nine buttons; arrow keys do not move between them.
19. **Escape does nothing** in the editor (only the link input handles it); there is no collapse/cancel shortcut.
20. **Placeholder is a pseudo-element**, not a visible or described label; screen readers get only the `aria-label`.

### Mobile (390px)

21. **Too tall.** The nine formatting buttons wrap to two lines, plus the 32px minimum editor and the action row: roughly half the viewport before the keyboard is open.
22. **Small targets in the bottom row.** @, attach, Cancel and Send are 28px, below the 44px touch guidance.
23. **Send can wrap away.** With a long label or the hint, the primary action competes for width with the icons.

### Copy and tests

24. **Three placeholder sources** (`leaveComment`, `writeReplyPlaceholder`, `writeCommentPlaceholder`/`anchorPlaceholder`) and editor strings still in the `issues` namespace even for wiki comments.
25. **No editor tests.** There is no component test for the toolbar, link form, mention trigger or submit shortcuts; the showcase only shows the composer inside a larger issue demo.

## Proposed design

```
┌───────────────────────────────────────────────────────────┐
│ Add a comment…                                            │  <- editable prose area
│                                                           │
├───────────────────────────────────────────────────────────┤
│ @  📎  Aa ⌄                                Cancel  [Send]  │  <- one action bar
└───────────────────────────────────────────────────────────┘
   Aa expands: B I S </> • 1. " {} 🔗
```

- **One action bar.** @, attach, a formatting toggle, then Cancel and Send on the right. The formatting row is collapsed by default and expands above the action bar (or as a popover) only while wanted. The bubble menu stays for selection shortcuts but is disabled on touch.
- **One frame rule.** Keep `CommentComposerFrame` as the only boundary, with a focus ring (`focus-within:ring-2 ring-ring/25`) in addition to the border shift, and a reserved minimum height so the composer never jumps.
- **One content style.** The editor uses the same prose rules as the posted body (`.wiki-prose` or a dedicated `.comment-prose`): list markers and indentation, quote border, code background, image max-width, paragraph spacing.
- **One set of controls on every surface.** Issue and wiki both get @, attach and the submit hint; Send is primary with a spinner and `aria-busy`; Cancel reserves its slot instead of appearing.
- **Progressive by default.** Empty editor shows one line; focus expands it; it collapses again when empty and blurred (this is the progressive-disclosure plan's "collapsed composer", applied here).

## Work items

### 1. Composer anatomy and frame

- Add `min-h` to the frame and a focus ring; keep the border shift.
- Restructure `CommentComposer` and `WikiCommentComposer` around one `CommentActionBar` component (left slot, right slot).
- Reserve the Cancel slot; show Send with a spinner and `aria-busy`.
- Add a length counter near the limit and a max-length guard.

### 2. Formatting toolbar

- Group with separators: inline (B/I/S/code) · blocks (lists/quote/code block) · link.
- Collapse it behind an `Aa` toggle by default; keep it expanded while the editor has focus and the toggle was opened.
- Roving tabindex + arrow-key navigation, `aria-pressed` only on toggles, tooltips instead of `title`.
- Make every control in the composer 32px on touch (bottom row included), 28px only at `md+`.
- Keep the bubble menu for selection, hide it on touch.

### 3. Editor content

- Apply the shared prose styles to the editor content; add a regression screenshot comparing edit vs posted.
- `max-w-full h-auto` for inline images.
- Add an `aria-describedby` hint (formatting supported, ⌘↵ to send).

### 4. Link and mention flows

- Link form: its own row with Apply and Cancel, scheme hint, and the toolbar's link button showing an open state.
- Mention: keep the typed `@` detection; make the @ button and the popover share the same open state and return focus to the editor after picking.

### 5. Keyboard and a11y

- `⌘↵` sends everywhere; `Esc` collapses an empty composer and asks before discarding a non-empty one.
- Return focus to the composer trigger after cancel/send.
- Announce upload and validation errors (`InlineError` already has `role="alert"`).

### 6. Mobile

- Below `sm`: one formatting toggle instead of nine buttons, 32px minimum controls, and the Send button always visible in the action bar.
- Check at 390px with the Japanese catalog (longer labels).

### 7. Tests and showcase

- New `/showcase` "Comment editor" section with states: empty, focused, with content, error, sending, attachment, mention.
- Component tests: toolbar toggles, link form, mention trigger, `⌘↵` / Enter-in-compact submit, max length, disabled state.
- E2E: format text and post on an issue; mention and post on a wiki page; attach a file.

## Suggested slices

1. **Content parity + frame** (findings 1-10): prose styles, focus ring, stable height, image width, length counter.
2. **Action bar + toolbar** (11-17): one bar, grouped toolbar, sizes, tooltips, roving focus.
3. **Parity + mobile** (15-23): wiki attach/hint, reserved Cancel, mobile collapse.
4. **Tests, showcase and docs** (24-25).

Each slice keeps `tsc`, Biome, i18n and the component tests green and is independently reviewable.

## Out of scope

- A new editor preset or new rich-text nodes: the server validator's comment subset stays.
- Backend changes to comments or attachments.
- The rest of the comments UI (thread rows, reactions, paging) - covered by `comments-ui-plan.md`.

## Risks

- **Shared editor code.** `CommentEditor`, `ToolButton` and the bubble menu are also used by the wiki editor and the issue description; change the comment host first and keep the full preset untouched.
- **Two hosts, one look.** Issue and wiki composers wire different actions; the action bar must take callbacks, not call either service.
- **Mobile height.** Collapsing the toolbar gains space, but a sticky action bar can cover content; test with the Japanese catalog at 390px.
- **Test debt.** There is no editor component test today; write the first ones with slice 1 so later slices have a guard.
