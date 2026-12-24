import type { TicketPerson } from "./pickers/types";

/** One change in the ticket's history, already worded: `changed Priority` + `Medium → High`. */
export type ActivityEvent = {
  id: string;
  actor: TicketPerson;
  /** ISO timestamp. The row shows it relative, with the exact time in a tooltip. */
  at: string;
  /** The sentence after the actor's name. */
  action: string;
  /** The quiet tail of the sentence (the before/after values). Never a long text. */
  detail?: string;
  /** Created, deleted and restored stand alone and are never folded into a group. */
  standalone?: boolean;
};

export type ActivityChange = { id: string; action: string; detail?: string };

/** What a row shows: one person, one moment, one or more changes (oldest first). */
export type ActivityEntry = { id: string; actor: TicketPerson; at: string; changes: ActivityChange[] };

export type ActivityDay = { key: string; kind: "today" | "yesterday" | "date"; at: string; entries: ActivityEntry[] };

/** Changes by the same person this close together read as one edit. */
export const GROUP_WINDOW_MS = 5 * 60_000;

const time = (value: string) => new Date(value).getTime();

/**
 * Folds newest-first events into entries: consecutive events by the same person that fall within
 * `windowMs` of the entry's newest event become one entry. The window is measured from the newest
 * event, so a long run of edits cannot chain into one endless entry.
 */
export function groupActivity(events: readonly ActivityEvent[], windowMs = GROUP_WINDOW_MS): ActivityEntry[] {
  const entries: ActivityEntry[] = [];
  let anchor: ActivityEvent | null = null;
  for (const event of events) {
    const change: ActivityChange = { id: event.id, action: event.action, detail: event.detail };
    const last = entries.at(-1);
    const joins =
      last !== undefined &&
      anchor !== null &&
      !event.standalone &&
      !anchor.standalone &&
      anchor.actor.id === event.actor.id &&
      time(anchor.at) - time(event.at) <= windowMs;
    if (joins && last) {
      last.changes.unshift(change);
      continue;
    }
    anchor = event;
    entries.push({ id: event.id, actor: event.actor, at: event.at, changes: [change] });
  }
  return entries;
}

/** `YYYY-MM-DD` of an instant in `timeZone` (the runtime's zone when omitted). */
export function dayKey(value: string | number | Date, timeZone?: string): string {
  return new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone }).format(new Date(value));
}

function previousDay(key: string): string {
  const [year, month, day] = key.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day - 1)).toISOString().slice(0, 10);
}

/** Entries (newest first) under Today, Yesterday and then one heading per calendar day. */
export function groupByDay(entries: readonly ActivityEntry[], now = Date.now(), timeZone?: string): ActivityDay[] {
  const today = dayKey(now, timeZone);
  const yesterday = previousDay(today);
  const days: ActivityDay[] = [];
  for (const entry of entries) {
    const key = dayKey(entry.at, timeZone);
    const last = days.at(-1);
    if (last && last.key === key) {
      last.entries.push(entry);
      continue;
    }
    days.push({ key, kind: key === today ? "today" : key === yesterday ? "yesterday" : "date", at: entry.at, entries: [entry] });
  }
  return days;
}

/** Entries shown first. */
export const ACTIVITY_INITIAL = 10;
/** Entries each `Show N older` adds. */
export const ACTIVITY_STEP = 20;

/** The entries to render, and how many older ones are still folded away. */
export function pageEntries<T>(entries: readonly T[], visibleCount: number): { visible: T[]; remaining: number } {
  const visible = entries.slice(0, visibleCount);
  return { visible, remaining: entries.length - visible.length };
}
