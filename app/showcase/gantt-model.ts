/** Pure scheduling and date helpers for the showcase Gantt demo (no React, no DOM). */

export const DAY_MS = 86_400_000;
export const RANGE_DAYS = 90;
export const ROW_H = 36;
export const DEMO_START = Date.UTC(2026, 0, 5); // a Monday
export const TODAY_OFFSET = 24;

export type Zoom = "day" | "week" | "month" | "quarter";
export const PX_PER_DAY: Record<Zoom, number> = { day: 36, week: 16, month: 6, quarter: 2.5 };

export type Span = { start: number; end: number };

export type GanttRow = Span & {
  id: string;
  label: string;
  key: string;
  group?: string;
  progress: number;
  deps: string[];
};

export type Shift = { id: string; label: string; from: Span; to: Span };

/** Day offset (from `DEMO_START`) to a UTC date. */
export function dateAt(offset: number): Date {
  return new Date(DEMO_START + offset * DAY_MS);
}

/** Calendar quarter (1–4) of a UTC date. */
export function quarterOf(date: Date): number {
  return Math.floor(date.getUTCMonth() / 3) + 1;
}

/**
 * Day offsets are anchored to UTC midnight, so every formatter must render in UTC; formatting in the
 * viewer's zone shows the previous day for anyone west of Greenwich.
 */
export function formatOffset(locale: string, offset: number, options: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(dateAt(offset));
}

/** Format an ISO `YYYY-MM-DD` date in UTC; invalid or empty input yields an empty string. */
export function formatIsoDate(locale: string, iso: string): string {
  if (!iso) return "";
  const parsed = new Date(`${iso}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return "";
  return new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }).format(parsed);
}

/** True when both ISO dates are set and the start falls after the due date. */
export function startAfterDue(start: string, due: string): boolean {
  return start !== "" && due !== "" && start > due;
}

/** Move a span by whole days, keeping its length; the start never goes before day 0. */
export function shiftSpan(span: Span, days: number): Span {
  const start = Math.max(0, span.start + days);
  return { start, end: start + (span.end - span.start) };
}

/** Drag one edge by whole days; a span always keeps at least one day and never starts before day 0. */
export function resizeSpan(span: Span, edge: "left" | "right", days: number): Span {
  if (edge === "left") return { start: Math.min(span.end - 1, Math.max(0, span.start + days)), end: span.end };
  return { start: span.start, end: Math.max(span.start + 1, span.end + days) };
}

/**
 * Place `id` at `span` and push every successor that would now start before its predecessor ends.
 * Only rows downstream of the moved row can shift (a violation elsewhere is not this move's business),
 * and the moved row stays where the user put it: an early start shows as a violated link instead of
 * being silently undone. Returns the resulting rows and, per shifted row, its original and new span.
 */
export function computeShifts(rows: GanttRow[], id: string, span: Span): { rows: GanttRow[]; shifts: Shift[] } {
  const next = rows.map((row) => (row.id === id ? { ...row, ...span } : { ...row }));
  const byId = new Map(next.map((row) => [row.id, row]));
  const original = new Map(rows.map((row) => [row.id, { start: row.start, end: row.end }]));

  const downstream = new Set<string>();
  const queue = [id];
  for (let head = 0; head < queue.length; head += 1) {
    for (const row of next) {
      if (row.deps.includes(queue[head]) && !downstream.has(row.id) && row.id !== id) {
        downstream.add(row.id);
        queue.push(row.id);
      }
    }
  }

  const shifted = new Set<string>();
  for (let pass = 0; pass <= next.length; pass += 1) {
    let changed = false;
    for (const row of next) {
      if (!downstream.has(row.id)) continue;
      for (const depId of row.deps) {
        const pred = byId.get(depId);
        if (!pred || row.start >= pred.end) continue;
        const delta = pred.end - row.start;
        row.start += delta;
        row.end += delta;
        shifted.add(row.id);
        changed = true;
      }
    }
    if (!changed) break;
  }
  const shifts: Shift[] = next
    .filter((row) => shifted.has(row.id))
    .map((row) => ({
      id: row.id,
      label: `${row.key} ${row.label}`,
      from: original.get(row.id) as Span,
      to: { start: row.start, end: row.end },
    }));
  return { rows: next, shifts };
}

export type HeaderSegment = { offset: number; days: number; date: Date };

/**
 * Split the visible range into header cells for a zoom level: every day, every Monday, every
 * month start or every quarter start. The first cell may be partial; the last is clipped to the range.
 */
export function headerSegments(zoom: Zoom, rangeDays: number = RANGE_DAYS): HeaderSegment[] {
  const starts: number[] = [0];
  for (let offset = 1; offset < rangeDays; offset += 1) {
    const date = dateAt(offset);
    const isStart =
      zoom === "day"
        ? true
        : zoom === "week"
          ? date.getUTCDay() === 1
          : zoom === "month"
            ? date.getUTCDate() === 1
            : date.getUTCDate() === 1 && date.getUTCMonth() % 3 === 0;
    if (isStart) starts.push(offset);
  }
  return starts.map((offset, index) => ({
    offset,
    days: (starts[index + 1] ?? rangeDays) - offset,
    date: dateAt(offset),
  }));
}
