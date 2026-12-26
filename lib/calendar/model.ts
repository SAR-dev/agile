import { monthGrid, toISODate } from "@/lib/schedule";

/**
 * Date and grid helpers shared by every calendar (project and meetings). Calendar dates are plain
 * `YYYY-MM-DD` strings with UTC arithmetic only: they have no time zone.
 */

/** One chip on a month grid. The category mirrors the UI's `StatusCategory` union without importing it. */
export type MonthCalendarEntry = {
  id: string;
  label: string;
  projectKey?: string;
  number?: number;
  /** Status bucket, shown as a dot on the chip (full label on the start-day chip). */
  category?: "todo" | "doing" | "done";
  statusName?: string;
  /** ISO start date of a start-to-due span; the entry repeats (as a continuation bar) until `endDate`. */
  startDate?: string;
  endDate?: string;
  /** Entry flavor (ticket entries are the default). */
  kind?: "ticket" | "meeting";
  /** Timed start label shown on the chip, e.g. "10:00". */
  timeLabel?: string;
  /** Due date already passed while the ticket is still open. */
  overdue?: boolean;
  /** Dimmed chip, for history that stays visible (archived meetings). */
  muted?: boolean;
};

export type MonthCalendarDay = {
  /** ISO date (yyyy-mm-dd). */
  date: string;
  entries?: MonthCalendarEntry[];
};

/** `YYYY-MM-DD` that is a real calendar date (rejects `2026-02-31` and `2026-99-99`, which `Date` would turn into NaN or roll over). */
export function isValidISODate(value: string | null | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** Next ISO date after `iso` (UTC arithmetic only — calendar dates have no timezone). */
export function nextISODate(iso: string): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** `iso` moved by `days` (negative moves back). */
export function shiftISODate(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Whole calendar days from `from` to `to` (to - from). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

const MONTH_RE = /^(\d{4})-(\d{2})$/;

/** The first day (UTC) of the month named by `YYYY-MM`, or null when the value is not a real month. */
export function parseMonthParam(value: string | null | undefined): Date | null {
  const match = value ? MONTH_RE.exec(value) : null;
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  if (year < 1900 || year > 2999 || month < 1 || month > 12) return null;
  return new Date(Date.UTC(year, month - 1, 1));
}

/** The first day (UTC) of the month an ISO date falls in. */
export function monthOfISODate(iso: string): Date {
  const [year = 1970, month = 1] = iso.slice(0, 7).split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, 1));
}

/** `YYYY-MM` of a month. */
export function monthKey(month: Date): string {
  return month.toISOString().slice(0, 7);
}

/** `month` moved by `delta` months (negative moves back), as the first day of that month. */
export function shiftMonth(month: Date, delta: number): Date {
  return new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + delta, 1));
}

/** Inclusive bounds of the calendar month itself. */
export function monthBounds(month: Date): { from: string; to: string } {
  const first = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth(), 1));
  const last = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0));
  return { from: toISODate(first), to: toISODate(last) };
}

/** Inclusive bounds of the six-week grid `MonthCalendar` draws for `month` (it spills into the neighbouring months). */
export function monthGridBounds(month: Date): { from: string; to: string } {
  const days = monthGrid(month).flat();
  return { from: toISODate(days[0] as Date), to: toISODate(days[days.length - 1] as Date) };
}

/** The Monday (`YYYY-MM-DD`) of the week an ISO date falls in; weeks start on Monday, like `monthGrid`. */
export function weekStartISO(iso: string): string {
  const day = new Date(`${iso}T00:00:00Z`).getUTCDay();
  return shiftISODate(iso, -((day + 6) % 7));
}

/** The seven dates (Monday first) of the week an ISO date falls in. */
export function weekDates(iso: string): string[] {
  const start = weekStartISO(iso);
  return Array.from({ length: 7 }, (_, index) => shiftISODate(start, index));
}

/** Inclusive bounds (Monday..Sunday) of the week an ISO date falls in. */
export function weekBounds(iso: string): { from: string; to: string } {
  const start = weekStartISO(iso);
  return { from: start, to: shiftISODate(start, 6) };
}
