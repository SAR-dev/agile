import { zonedParts } from "@/lib/calendar/zoned";

/**
 * Calendar-day math for Day plan. A plan item's `day` is a local calendar date
 * (YYYY-MM-DD); sessions are instants. Everything that turns one into the other
 * lives here so the day boundary and the timezone rule are applied one way.
 */

/** `date` (YYYY-MM-DD) shifted by whole days, keeping it a calendar date. */
export function addDays(date: string, days: number): string {
  const base = new Date(`${date}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

/**
 * The UTC instant of local midnight at the start of `date` in `timeZone`.
 * Two correction passes: the first guess can land on the other side of a
 * daylight-saving change, the second settles it.
 */
export function zonedDayStart(date: string, timeZone = "UTC"): Date {
  const target = Date.parse(`${date}T00:00:00Z`);
  let instant = target;
  for (let pass = 0; pass < 2; pass++) {
    const parts = zonedParts(new Date(instant), timeZone);
    const wall = Date.parse(`${parts.date}T00:00:00Z`) + parts.minute * 60_000;
    instant += target - wall;
  }
  return new Date(instant);
}

/** Local midnight at the start of the next day (not `+24 h`: DST days are 23 or 25 hours). */
export function zonedDayEnd(date: string, timeZone = "UTC"): Date {
  return zonedDayStart(addDays(date, 1), timeZone);
}

/** Seconds of `[start, end)` that fall inside local `date`. */
export function secondsWithinDay(start: Date, end: Date, date: string, timeZone = "UTC"): number {
  const from = Math.max(start.getTime(), zonedDayStart(date, timeZone).getTime());
  const to = Math.min(end.getTime(), zonedDayEnd(date, timeZone).getTime());
  return Math.max(0, Math.round((to - from) / 1000));
}

/** Splits an interval across local days: `{ "2026-12-23": 7200, … }` in seconds. */
export function splitByDay(start: Date, end: Date, timeZone = "UTC"): Map<string, number> {
  const out = new Map<string, number>();
  let cursor = start;
  while (cursor < end) {
    const { date } = zonedParts(cursor, timeZone);
    const boundary = zonedDayEnd(date, timeZone);
    const stop = boundary < end ? boundary : end;
    if (stop <= cursor) break; // A malformed zone range; never loop forever.
    const seconds = Math.round((stop.getTime() - cursor.getTime()) / 1000);
    out.set(date, (out.get(date) ?? 0) + seconds);
    cursor = stop;
  }
  return out;
}

/** Seconds covered by the union of the intervals (overlapping work counted once). */
export function coveredSeconds(intervals: { start: Date; end: Date }[]): number {
  const sorted = intervals
    .map(({ start, end }) => [start.getTime(), end.getTime()] as const)
    .filter(([start, end]) => end > start)
    .sort((a, b) => a[0] - b[0]);
  let total = 0;
  let openStart = -1;
  let openEnd = -1;
  for (const [start, end] of sorted) {
    if (start > openEnd) {
      if (openEnd > openStart) total += openEnd - openStart;
      openStart = start;
      openEnd = end;
    } else {
      openEnd = Math.max(openEnd, end);
    }
  }
  if (openEnd > openStart) total += openEnd - openStart;
  return Math.round(total / 1000);
}

/** Every local day touched by `[from, to)` - the days a range report has to read. */
export function daysBetween(from: Date, to: Date, timeZone = "UTC"): string[] {
  const days: string[] = [];
  const last = zonedParts(to, timeZone).date;
  let cursor = zonedParts(from, timeZone).date;
  while (cursor <= last) {
    days.push(cursor);
    cursor = addDays(cursor, 1);
  }
  return days;
}

/** A `datetime-local` value (`YYYY-MM-DDTHH:mm`) for an instant, read on `timeZone`'s wall clock. */
export function toZonedInput(instant: Date, timeZone = "UTC"): string {
  const { date, minute } = zonedParts(instant, timeZone);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date}T${pad(Math.floor(minute / 60))}:${pad(minute % 60)}`;
}

/** The instant a `datetime-local` value names on `timeZone`'s wall clock (the inverse of `toZonedInput`). */
export function fromZonedInput(value: string, timeZone = "UTC"): Date {
  const target = Date.parse(`${value}Z`);
  if (Number.isNaN(target)) return new Date(Number.NaN);
  let instant = target;
  for (let pass = 0; pass < 2; pass++) {
    const wall = Date.parse(`${toZonedInput(new Date(instant), timeZone)}Z`);
    instant += target - wall;
  }
  return new Date(instant);
}
