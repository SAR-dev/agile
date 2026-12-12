/**
 * Pure helpers behind the Wave 0 UI kit (see docs/management-features.md).
 * Kept free of React and DOM so the rules can be unit-tested directly;
 * the components in components/** are presentational wrappers over these.
 */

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

export interface CapacityState {
  percent: number;
  over: boolean;
  hasVelocity: boolean;
}

/** Committed points vs. the recent velocity average; over capacity when committed exceeds it. */
export function capacityState(committed: number, velocity: number): CapacityState {
  const hasVelocity = velocity > 0;
  return {
    percent: hasVelocity ? Math.min(100, Math.round((Math.max(0, committed) / velocity) * 100)) : 0,
    over: hasVelocity && committed > velocity,
    hasVelocity,
  };
}

export interface DiffableIssue {
  id: string;
  title?: string;
  status?: string;
}

export interface IssueSetDiff {
  added: DiffableIssue[];
  removed: DiffableIssue[];
  changed: DiffableIssue[];
}

/** Added / removed / changed between two snapshots, keyed by id. Changed means title or status differs. */
export function diffIssueSets(before: readonly DiffableIssue[], after: readonly DiffableIssue[]): IssueSetDiff {
  const beforeById = new Map(before.map((issue) => [issue.id, issue]));
  const afterById = new Map(after.map((issue) => [issue.id, issue]));
  const added: DiffableIssue[] = [];
  const removed: DiffableIssue[] = [];
  const changed: DiffableIssue[] = [];
  for (const issue of after) {
    const previous = beforeById.get(issue.id);
    if (!previous) added.push(issue);
    else if (previous.title !== issue.title || previous.status !== issue.status) changed.push(issue);
  }
  for (const issue of before) {
    if (!afterById.has(issue.id)) removed.push(issue);
  }
  return { added, removed, changed };
}

export interface FieldMapping {
  id: string;
  target?: string;
}

/** Ids of source fields with no (or a blank) target mapping. */
export function unmappedMappings(mappings: readonly FieldMapping[]): string[] {
  return mappings.filter((mapping) => !mapping.target?.trim()).map((mapping) => mapping.id);
}

export interface QueryToken {
  raw: string;
  key: string | null;
  value: string;
}

/** Split a search query into `key:value` tokens and bare words (quoted values keep their quotes off). */
export function parseQueryTokens(query: string): QueryToken[] {
  const tokens: QueryToken[] = [];
  const pattern = /([A-Za-z][\w-]*):("(?:[^"]*)"|\S+)|("(?:[^"]*)"|\S+)/g;
  for (const match of query.matchAll(pattern)) {
    if (match[1]) {
      tokens.push({ raw: match[0], key: match[1].toLowerCase(), value: match[2].replace(/^"|"$/g, "") });
    } else {
      tokens.push({ raw: match[0], key: null, value: (match[3] ?? "").replace(/^"|"$/g, "") });
    }
  }
  return tokens;
}

/** A 6×7 grid of dates covering the month containing `anchor` (weeks start on Monday). */
export function monthGrid(anchor: Date): Date[][] {
  const first = new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth(), 1));
  const mondayOffset = (first.getUTCDay() + 6) % 7;
  const start = addDays(first, -mondayOffset);
  return Array.from({ length: 6 }, (_, week) => Array.from({ length: 7 }, (_, weekday) => addDays(start, week * 7 + weekday)));
}

export function toISODate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Checklist rollup used by cards and lists. */
export function checklistProgress(items: readonly { done: boolean }[]): { done: number; total: number; percent: number } {
  const done = items.filter((item) => item.done).length;
  const total = items.length;
  return { done, total, percent: total > 0 ? Math.round((done / total) * 100) : 0 };
}
