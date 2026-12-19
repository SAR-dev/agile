/** Schedule recurrence and calendar helpers for automation rules and date inputs. Pure (no React/DOM) so rules can be unit-tested directly. */

export type ScheduleCadence = "daily" | "weekly" | "monthly";

export interface ScheduleValue {
  cadence: ScheduleCadence;
  /** JS weekdays, 0 = Sunday … 6 = Saturday (weekly cadence). */
  weekdays: number[];
  /** 1–31 (monthly cadence); clamped to the month length when run. */
  monthDay: number;
  /** ISO date (yyyy-mm-dd) the schedule starts from. */
  startDate: string;
}

function parseISODate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return Number.isNaN(date.getTime()) ? null : date;
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

/** The next `count` run dates at or after `from` (inclusive when it matches). */
export function computeNextRuns(schedule: ScheduleValue, from: Date, count = 3): Date[] {
  const start = parseISODate(schedule.startDate);
  if (!start) return [];
  const cursor = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()));
  let day = cursor < start ? start : cursor;
  const runs: Date[] = [];
  // Bound the scan so a degenerate schedule (weekly with no weekdays) cannot loop forever.
  for (let scanned = 0; scanned < 366 * 3 && runs.length < count; scanned++) {
    const matches =
      schedule.cadence === "daily"
        ? true
        : schedule.cadence === "weekly"
          ? schedule.weekdays.includes(day.getUTCDay())
          : day.getUTCDate() === Math.min(schedule.monthDay, daysInMonth(day.getUTCFullYear(), day.getUTCMonth()));
    if (matches) runs.push(new Date(day));
    day = addDays(day, 1);
  }
  return runs;
}

export function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
}

/** A 6×7 grid of dates covering the month containing `anchor` (weeks start on Monday). */
export function monthGrid(anchor: Date): Date[][] {
  const first = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), 1));
  const mondayOffset = (first.getUTCDay() + 6) % 7;
  const start = addDays(first, -mondayOffset);
  return Array.from({ length: 6 }, (_, week) => Array.from({ length: 7 }, (_, weekday) => addDays(start, week * 7 + weekday)));
}

/** The Monday-based week containing `anchor`, as seven dates. */
export function weekGrid(anchor: Date): Date[] {
  const day = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), anchor.getUTCDate()));
  const mondayOffset = (day.getUTCDay() + 6) % 7;
  const start = addDays(day, -mondayOffset);
  return Array.from({ length: 7 }, (_, index) => addDays(start, index));
}

export function toISODate(date: Date): string {
  return date.toISOString().slice(0, 10);
}
