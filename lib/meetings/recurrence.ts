/** Date and time arithmetic of repeating meetings. Pure: no database, safe to import anywhere. */
import { zonedParts } from "@/lib/calendar/zoned";

export const RECURRENCE_FREQUENCIES = ["daily", "weekly", "monthly"] as const;
export type RecurrenceFrequency = (typeof RECURRENCE_FREQUENCIES)[number];

/** Every occurrence is a stored meeting, so a series is bounded: two years of a weekly one. */
export const MAX_OCCURRENCES = 104;

const DAY_MS = 86_400_000;
const utcDay = (date: string) => Date.parse(`${date}T00:00:00Z`);
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export function addDays(date: string, days: number): string {
  return isoDay(utcDay(date) + days * DAY_MS);
}

/**
 * The day `steps` repeats after `anchor`. Monthly repeats keep the anchor's day of month, or take the
 * last day of a shorter month; always counting from the anchor, so a short month does not drift.
 */
export function stepDate(anchor: string, frequency: RecurrenceFrequency, steps: number): string {
  if (frequency !== "monthly") return addDays(anchor, steps * (frequency === "weekly" ? 7 : 1));
  const [year = 0, month = 1, day = 1] = anchor.split("-").map(Number);
  const lastDay = new Date(Date.UTC(year, month + steps, 0)).getUTCDate();
  return isoDay(Date.UTC(year, month - 1 + steps, Math.min(day, lastDay)));
}

/** How many repeats lie between two days of the same series. */
export function stepsBetween(from: string, to: string, frequency: RecurrenceFrequency): number {
  if (frequency === "monthly") {
    const months = (date: string) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7));
    return months(to) - months(from);
  }
  return Math.round((utcDay(to) - utcDay(from)) / DAY_MS / (frequency === "weekly" ? 7 : 1));
}

/**
 * The days of a series that starts on `start`. Stops one past `MAX_OCCURRENCES`, so the caller can
 * tell a series that is too long from one that is exactly at the limit.
 */
export function occurrenceDates(start: string, rule: { frequency: RecurrenceFrequency; until?: string; count?: number }): string[] {
  const dates: string[] = [];
  const wanted = Math.min(rule.count ?? MAX_OCCURRENCES + 1, MAX_OCCURRENCES + 1);
  for (let step = 0; step < wanted; step += 1) {
    const date = stepDate(start, rule.frequency, step);
    if (rule.until && date > rule.until) break;
    dates.push(date);
  }
  return dates;
}

/** The zone's wall clock at `instant`, expressed as if it were UTC milliseconds. */
function wallClock(instant: number, timeZone: string): number {
  const parts = zonedParts(new Date(instant), timeZone);
  return utcDay(parts.date) + parts.minute * 60_000;
}

/**
 * The instant at which the clock in `timeZone` shows `minute` (since midnight) on `date`. A time
 * skipped by a daylight saving change moves forward by the size of the gap; a repeated time takes
 * the earlier instant.
 */
export function zonedInstant(date: string, minute: number, timeZone: string): Date {
  const wanted = utcDay(date) + minute * 60_000;
  const offsetAt = (instant: number) => wallClock(instant, timeZone) - instant;
  const before = wanted - offsetAt(wanted - DAY_MS);
  const after = wanted - offsetAt(wanted + DAY_MS);
  const matches = [before, after].filter((instant) => wallClock(instant, timeZone) === wanted);
  return new Date(matches.length > 0 ? Math.min(...matches) : before);
}
