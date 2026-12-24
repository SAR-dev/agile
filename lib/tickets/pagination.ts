/**
 * Server-side sort + cursor pagination for ticket lists (A2b). Cursors are
 * opaque base64url JSON carrying the sort-key values of the last row of the
 * previous page plus its id as the tiebreak, so pages are stable even when
 * rows are inserted between fetches. Pure codec only — SQL lives in the
 * read model / search service.
 */

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export type TicketSort = "updated" | "created" | "created-asc" | "due" | "priority" | "rank";

export const TICKET_SORTS: readonly TicketSort[] = ["updated", "created", "created-asc", "due", "priority", "rank"];

export const TICKET_PRIORITY_INDEX: Record<string, number> = {
  highest: 0,
  high: 1,
  medium: 2,
  low: 3,
  lowest: 4,
};

export function parseTicketSort(value: string | null | undefined, fallback: TicketSort = "updated"): TicketSort {
  return (TICKET_SORTS as readonly string[]).includes(value ?? "") ? (value as TicketSort) : fallback;
}

export type TicketCursorData = {
  s: TicketSort;
  id: string;
  /** updatedAt/createdAt ISO instant, per sort. */
  ts?: string;
  /** Due date `YYYY-MM-DD`, or null for the nulls-last tail (due sort). */
  due?: string | null;
  rank?: string | null;
  prio?: number;
};

export type CursorRow = {
  id: string;
  priority: string;
  updatedAt: Date;
  createdAt: Date;
  dueDate: string | null;
  rank: string | null;
};

export function cursorFromRow(sort: TicketSort, row: CursorRow): TicketCursorData {
  switch (sort) {
    case "created":
    case "created-asc":
      return { s: sort, id: row.id, ts: row.createdAt.toISOString() };
    case "due":
      return { s: sort, id: row.id, ts: row.updatedAt.toISOString(), due: row.dueDate };
    case "priority":
      return { s: sort, id: row.id, ts: row.updatedAt.toISOString(), prio: TICKET_PRIORITY_INDEX[row.priority] ?? 2 };
    case "rank":
      return { s: sort, id: row.id, rank: row.rank };
    case "updated":
      return { s: sort, id: row.id, ts: row.updatedAt.toISOString() };
  }
}

export function encodeTicketCursor(data: TicketCursorData): string {
  return Buffer.from(JSON.stringify(data), "utf8").toString("base64url");
}

/** Decodes and shape-checks a cursor for the expected sort; null when tampered/mismatched. */
export function decodeTicketCursor(raw: string, expectedSort: TicketSort): TicketCursorData | null {
  try {
    const parsed = JSON.parse(Buffer.from(raw, "base64url").toString("utf8")) as Record<string, unknown>;
    if (parsed.s !== expectedSort || typeof parsed.id !== "string" || !UUID_RE.test(parsed.id)) return null;
    const base: TicketCursorData = { s: expectedSort, id: parsed.id };
    if (sortNeedsTs(expectedSort)) {
      if (typeof parsed.ts !== "string" || Number.isNaN(Date.parse(parsed.ts))) return null;
      base.ts = parsed.ts;
    }
    if (expectedSort === "due") {
      if (parsed.due !== null && (typeof parsed.due !== "string" || !DATE_RE.test(parsed.due))) return null;
      base.due = parsed.due as string | null;
    }
    if (expectedSort === "rank") {
      if (parsed.rank !== null && parsed.rank !== undefined && typeof parsed.rank !== "string") return null;
      base.rank = (parsed.rank as string | null | undefined) ?? null;
    }
    if (expectedSort === "priority") {
      if (typeof parsed.prio !== "number" || !Number.isInteger(parsed.prio) || parsed.prio < 0 || parsed.prio > 4) return null;
      base.prio = parsed.prio;
    }
    return base;
  } catch {
    return null;
  }
}

function sortNeedsTs(sort: TicketSort): boolean {
  return sort === "updated" || sort === "created" || sort === "created-asc" || sort === "due" || sort === "priority";
}
