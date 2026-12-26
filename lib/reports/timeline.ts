import type { StatusCategory } from "@/lib/workspaces/statuses";

/**
 * Pure status-timeline folding for reports. Tickets only record their current
 * status, so history is reconstructed from `status_changed` events (payloads
 * carry from/to status KEYS plus from/to categories; creation emits no status
 * event, so the first segment is synthesized from the first event's `from`,
 * else the current status). Category flips rewrite `resolvedAt` silently and
 * Jira imports may lack payload categories — both fall back to the current
 * status-by-key map, then the legacy key map.
 */
export type StatusEvent = {
  at: Date;
  fromKey?: string;
  toKey?: string;
  fromCategory?: StatusCategory;
  toCategory?: StatusCategory;
};

export type Segment = {
  statusKey: string;
  category: StatusCategory;
  from: Date;
  /** Null for the still-open current segment. */
  to: Date | null;
};

const LEGACY_CATEGORY: Record<string, StatusCategory> = {
  todo: "todo",
  in_progress: "doing",
  done: "done",
};

export function categoryForKey(
  key: string | undefined,
  payloadCategory: StatusCategory | undefined,
  categoryByKey: Map<string, StatusCategory>,
): StatusCategory {
  if (payloadCategory) return payloadCategory;
  if (!key) return "todo";
  // The workspace's own status wins over the legacy key map: a custom status
  // may reuse a legacy key (e.g. `in_progress`) with a different category.
  return categoryByKey.get(key) ?? LEGACY_CATEGORY[key] ?? "todo";
}

/** Fold one ticket's status events into contiguous segments starting at creation. */
export function buildTimeline(input: {
  createdAt: Date;
  currentKey: string;
  currentCategory: StatusCategory;
  events: StatusEvent[];
  categoryByKey: Map<string, StatusCategory>;
}): Segment[] {
  const events = input.events
    // An event with no destination status is not a transition: using it would
    // close the open segment and leave the rest of the timeline without one.
    .filter((event) => event.toKey && event.at.getTime() >= input.createdAt.getTime())
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  const first = events[0];
  const initialKey = first?.fromKey ?? input.currentKey;
  const segments: Segment[] = [
    {
      statusKey: initialKey,
      category: categoryForKey(initialKey, first?.fromCategory, input.categoryByKey),
      from: input.createdAt,
      to: null,
    },
  ];
  for (const event of events) {
    const current = segments.at(-1);
    if (!current) break;
    current.to = event.at;
    segments.push({
      statusKey: event.toKey as string,
      category: categoryForKey(event.toKey, event.toCategory, input.categoryByKey),
      from: event.at,
      to: null,
    });
  }
  // The last segment's key should agree with the current status; trust the
  // row when events are missing for the latest change (e.g. import updates).
  const last = segments.at(-1);
  if (last && events.length === 0) {
    last.statusKey = input.currentKey;
    last.category = input.currentCategory;
  }
  return segments;
}

/** Category of the ticket at an instant, or null before creation. */
export function categoryAt(segments: Segment[], at: Date): StatusCategory | null {
  if (segments.length === 0 || at.getTime() < segments[0].from.getTime()) return null;
  let category = segments[0].category;
  for (const segment of segments) {
    if (segment.from.getTime() <= at.getTime()) category = segment.category;
    else break;
  }
  return category;
}

/** First time the ticket entered a category (segment start), or null. */
export function firstEntryAt(segments: Segment[], category: StatusCategory): Date | null {
  const segment = segments.find((row) => row.category === category);
  return segment?.from ?? null;
}

/**
 * Start of the trailing run of segments sharing the current segment's
 * category: "how long has it been in this state". A reopened ticket restarts
 * here even though its first-ever entry is older.
 */
export function currentRunStart(segments: Segment[]): Date | null {
  const last = segments.at(-1);
  if (!last) return null;
  let start = last.from;
  for (let index = segments.length - 2; index >= 0; index -= 1) {
    const segment = segments[index];
    if (!segment || segment.category !== last.category) break;
    start = segment.from;
  }
  return start;
}

const DAY_MS = 86_400_000;
export function daysBetween(from: Date, to: Date): number {
  return Math.round(((to.getTime() - from.getTime()) / DAY_MS) * 100) / 100;
}

/** Total days spent in one status key, clamped to [windowStart, windowEnd]. */
export function daysInStatus(segments: Segment[], statusKey: string, windowStart: Date, windowEnd: Date): number {
  let total = 0;
  for (const segment of segments) {
    if (segment.statusKey !== statusKey) continue;
    const start = Math.max(segment.from.getTime(), windowStart.getTime());
    const end = Math.min((segment.to ?? windowEnd).getTime(), windowEnd.getTime());
    if (end > start) total += (end - start) / DAY_MS;
  }
  return Math.round(total * 100) / 100;
}

/** Nearest-rank percentile helper: sorted ascending, linear interpolation. */
export function percentile(values: number[], p: number): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const rank = (p / 100) * (sorted.length - 1);
  const low = Math.floor(rank);
  const high = Math.ceil(rank);
  if (low === high) return round2(sorted[low]);
  const fraction = rank - low;
  return round2(sorted[low] + (sorted[high] - sorted[low]) * fraction);
}

export function median(values: number[]): number | null {
  return percentile(values, 50);
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** UTC Monday (YYYY-MM-DD) of the week containing `date`. */
export function weekStartOf(date: Date): string {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const shift = (day.getUTCDay() + 6) % 7; // Monday = 0
  day.setUTCDate(day.getUTCDate() - shift);
  return day.toISOString().slice(0, 10);
}

/** Monday week-start keys from the week containing `from` through the week containing `to` (exclusive end). */
export function weekStarts(from: Date, toExclusive: Date): string[] {
  const first = weekStartOf(from);
  const cursor = new Date(`${first}T00:00:00Z`);
  const weeks: string[] = [];
  while (cursor.getTime() < toExclusive.getTime()) {
    weeks.push(cursor.toISOString().slice(0, 10));
    cursor.setUTCDate(cursor.getUTCDate() + 7);
  }
  return weeks;
}
