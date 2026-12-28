# Borderless editor plan: tickets, wiki, notes

Branch: `feat/experimental`. Status: draft, awaiting approval.

## Goal

Writing feels like a Slack canvas: the title and body sit directly on the page, with no
box, border, fill or focus ring. Reading and editing look the same, so nothing shifts
when you switch.

## Current state

| Surface | Title | Body |
|---|---|---|
| Ticket | `InlineTitle` input has a border, card fill and focus ring | `EditorShell` `field` variant: border, card fill, toolbar, footer with divider |
| Wiki | Already borderless, but shows a focus ring | `PageEditor` is borderless; toolbar has a bottom border; loading state is a box |
| Notes | Labelled, bordered input | `EditorShell variant="field"` |
| Notes, read mode | Heading with a divider below | Plain |

## Rules

1. **Title:** transparent, no border or ring, wraps and grows. The caret shows focus.
   `Enter` moves to the body (wiki and notes) or saves (ticket, as today).
2. **Body:** no border, fill, inner padding or footer.
3. **Same position:** read and edit share font size, padding and left edge.
4. **Toolbar:** stays visible while editing, but without a border. It holds the link
   popover, AI draft and (wiki) Publish, so hiding it would lose features.
5. **Placeholder:** the empty body says to type `/` for blocks.
6. Keyboard focus rings stay on buttons and other controls.

## Tasks (one commit each)

### 1. Shared shell
`components/wiki/editor-shell.tsx`, `components/wiki/editor/toolbar.tsx`
- Replace the `field` variant with `canvas`, the default while editable.
- `canvas` drops the box, content padding and footer; the loading state drops its box.
- Keep the link guard: clicking a link in an editable or locked `canvas` must not navigate.
  Today this depends on `framed`.
- Remove the toolbar's `border-b`; keep it sticky with a solid background.
- Remove the `footerHint` prop and unused strings from `en.json` and `ja.json`. First check
  that save and upload hints are still shown elsewhere.

### 2. Tickets
`inline-title.tsx`, `ticket-description-section.tsx`
- Replace the title input with an auto-growing textarea matching the read style, so long
  titles don't jump to one line. Keep the label "Ticket title", Escape and blur-to-save.
- Keep the `h1` in place while editing on the full page.
- Give the description wrapper the same spacing in both modes (today read mode has
  `-mx-2 px-2 py-1`, edit mode has none). Drop the hover fill.
- Keep the Description heading and Save / Cancel.

### 3. Wiki
`page-editor-pane.tsx`, `page-editor.tsx`
- Remove the title's focus ring.
- Make the loading state borderless.

### 4. Notes
`components/notes/notes-workspace.tsx`
- Borderless title at heading size; the label becomes an `aria-label`.
- Remove the divider under the read-mode title and show the date in both modes.
- Use `canvas` for the body; `Enter` in the title focuses it.
- Keep the list, pane dividers, top action bar and conflict banner.

### 5. Tests and docs
- Update `tests/components/editor-shell-read-mode.test.tsx`: it expects a border and footer.
- Add tests for the title fields (Enter, Escape, blur) and the link guard.
- Update the `design-system` skill, `docs/ui-checklist.md` and `/showcase`.

## Checks

- `pnpm biome ci .`, `pnpm tsc --noEmit`, `pnpm vitest run`, `pnpm e2e`.
- Look at all three surfaces in light and dark, at 390px and 1280px.
- In the ticket side sheet, the sticky toolbar background must match the sheet.
- The landing page demo and showcase also use `EditorShell`; check their layout.

## Out of scope

Comment composers, the create-ticket dialog, to-do editor and template name/description
fields stay as they are. No schema, API or dependency changes.

## Open decision

A closer match to Slack canvas would hide the toolbar and rely on `/` and the selection
menu. That needs the link popover and AI draft moved out of the toolbar, and more actions
in the selection menu. Suggested as a follow-up after this plan.
