/**
 * Board moves that are held in the browser until the user submits them.
 * Pure functions: the loaded tickets are never edited, moves are laid over them.
 */
import { rankBetween } from "@/lib/rank";
import type { TransitionRequiredField } from "@/lib/workspaces/transition-required-fields";

export type BoardCard = { id: string; status: string; rank: string | null };

export type Placement = { status: string; rank: string | null };

export type PendingMove = {
  id: string;
  key: string;
  /** Saved position when the card was first moved. */
  from: Placement;
  to: Placement;
  /** Save marker seen when the card was first moved; guards against overwriting others. */
  updatedAt: string;
  /** Why the last submit failed for this card. */
  error?: string;
  /** Fields the last submit was refused for lacking. */
  missing?: TransitionRequiredField[];
};

export type PendingMoves = ReadonlyMap<string, PendingMove>;

/** Server order: unranked first, then largest rank first (byte order, as the "C" collation), then id. */
function compareCards(a: BoardCard, b: BoardCard): number {
  if (a.rank !== b.rank) {
    // Postgres puts nulls first in a descending sort.
    if (a.rank === null) return -1;
    if (b.rank === null) return 1;
    return a.rank > b.rank ? -1 : 1;
  }
  return a.id === b.id ? 0 : a.id > b.id ? -1 : 1;
}

/** The loaded cards as they should look with pending moves (and a live drag preview) applied. */
export function projectCards<T extends BoardCard>(cards: T[], moves: PendingMoves, preview?: (Placement & { id: string }) | null): T[] {
  if (moves.size === 0 && !preview) return cards;
  return cards
    .map((card) => {
      const to = preview?.id === card.id ? preview : moves.get(card.id)?.to;
      return to ? { ...card, status: to.status, rank: to.rank } : card;
    })
    .sort(compareCards);
}

/**
 * The loaded cards after one save, already in server order. Without the sort the
 * card shows in its old place until the server's list arrives.
 */
export function applySaved<T extends BoardCard>(cards: T[], id: string, saved: Partial<T>): T[] {
  return cards.map((card) => (card.id === id ? { ...card, ...saved } : card)).sort(compareCards);
}

/**
 * Where a drop lands: the target column and the card's index in it.
 * `columnIds` is the target column top to bottom, as currently shown.
 */
export function dropIndex(columnIds: string[], activeId: string, overId: string, below: boolean): number {
  const activeIndex = columnIds.indexOf(activeId);
  const overIndex = columnIds.indexOf(overId);
  // Over the column itself: stay put if already there, otherwise go to the end.
  if (overIndex < 0) return activeIndex >= 0 ? activeIndex : columnIds.length;
  // Same column: take the hovered card's place (what the sortable gap shows).
  return activeIndex >= 0 ? overIndex : overIndex + (below ? 1 : 0);
}

/**
 * The rank that puts a card at `index` of a column. Ranks already used by other
 * cards (including saved ranks of moved ones) are avoided, so undoing a move
 * never leaves two cards with the same rank.
 */
function rankForSlot(column: BoardCard[], index: number, taken: string[]): string | null {
  const above = column[index - 1]?.rank ?? null;
  const below = column[index]?.rank ?? null;
  // Alone in the column: any rank works, keep the current one.
  if (column.length === 0) return null;
  const higher = taken.filter((rank) => below === null || rank > below).sort();
  let upper = higher.find((rank) => above === null || rank < above) ?? above;
  if (below !== null && upper !== null && below >= upper) upper = higher[0] ?? null;
  return rankBetween(below, upper);
}

/** Position of a card in `status`, placed at `index`, given everything else that is pending. */
export function placementAt(cards: BoardCard[], moves: PendingMoves, id: string, status: string, index: number): Placement {
  const current = moves.get(id)?.to ?? cards.find((card) => card.id === id);
  const column = projectCards(cards, moves)
    .filter((card) => card.status === status && card.id !== id)
    .sort(compareCards);
  const taken = [...cards.filter((card) => card.id !== id), ...[...moves.values()].filter((m) => m.id !== id).map((m) => m.to)]
    .map((card) => card.rank)
    .filter((rank): rank is string => rank !== null);
  return { status, rank: rankForSlot(column, index, taken) ?? current?.rank ?? null };
}

/** Record that the card was dropped at `index` of `status`. Returning a card to its saved place removes the change. */
export function moveCard<T extends BoardCard & { updatedAt: string }>(
  cards: T[],
  moves: PendingMoves,
  id: string,
  key: string,
  status: string,
  index: number,
): PendingMoves {
  const card = cards.find((entry) => entry.id === id);
  if (!card) return moves;
  const others = new Map(moves);
  others.delete(id);
  const column = projectCards(cards, others).filter((entry) => entry.status === status && entry.id !== id);
  const savedIndex = column.filter((entry) => compareCards(entry, card) < 0).length;
  if (status === card.status && index === savedIndex) return moves.has(id) ? others : moves;

  const existing = moves.get(id);
  if (existing && existing.to.status === status) {
    const shown = projectCards(cards, moves).filter((entry) => entry.status === status);
    if (shown.findIndex((entry) => entry.id === id) === index) return moves;
  }
  const next = new Map(moves);
  next.set(id, {
    id,
    key,
    from: existing?.from ?? { status: card.status, rank: card.rank },
    updatedAt: existing?.updatedAt ?? card.updatedAt,
    to: placementAt(cards, others, id, status, index),
  });
  return next;
}
