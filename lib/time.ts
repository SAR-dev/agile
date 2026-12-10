/** Injectable clock for time-dependent rules and tests. */
let fixed: Date | null = null;

export function now(): Date {
  return fixed ? new Date(fixed.getTime()) : new Date();
}

export function setNow(value: Date | null): void {
  fixed = value ? new Date(value.getTime()) : null;
}

/** Whole days from today (per the injectable clock) until a `YYYY-MM-DD` date; negative when past. */
export function daysUntil(date: string | null): number | null {
  if (!date) return null;
  const end = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(end)) return null;
  return Math.ceil((end - now().getTime()) / 86_400_000);
}
