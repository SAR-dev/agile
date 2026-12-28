# 13 — Drag by handle, then click the card

**Duration:** ~1 minute · **Type:** Regression scenario · **Roles:** workspace member

## The story

A user drags a board card to another column using its grip handle, then clicks the card to open its details. The first click must open the ticket — never be swallowed as a leftover from the drag.

## Before you record

1. Start from the base seed (`pnpm seed`); project `DEMO`, board view.
2. Create a fresh ticket so its title is unique (e.g. `Handle click check`).

## Do

1. Hover the card to reveal the grip handle in the top-right corner.
2. Drag the card from **To do** to **Done** using the grip handle.
3. Wait a moment for the pending move to settle.
4. Click the card itself once (not the handle).
5. Show the ticket panel/sheet opens with that ticket's title and key.
6. Close the panel, reload the board, and confirm the card is still in **Done**.

**Say:** "Dragging by the handle shouldn't cost you a click. The very next click on the card opens the ticket, and the move stays saved."

## Expected results

- The drag creates one unsaved move; **Submit** or auto-save persists the status change.
- The first click on the card after the drag opens the ticket panel/sheet (`?selected=<KEY>`).
- Repeating with keyboard drags (`Space` on the handle, arrow keys, `Space` to drop, then click the card) also opens on the first click.

## Why this exists

`components/board/sortable-board-card.tsx` suppresses the synthetic click dispatched at the end of a drag so it cannot open the ticket. That click lands wherever the pointer was released — often on the drop zone rather than the card or the handle — which previously left the suppression flag set until the *next* genuine click was eaten. The fix consumes the drag-end click with a one-time capture-phase listener registered at drag start, and adds a 250 ms timestamp backstop plus a handle-click reset for keyboard drags.

Automated regression: `e2e/board-dnd.spec.ts` → "dragging by the handle does not swallow the next card click".
