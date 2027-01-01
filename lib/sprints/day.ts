export type SprintDates = { startDate: string | null; endDate: string | null };

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Which day of the sprint `today` is, counting both ends, clamped to the sprint.
 * Null when either date is unset or they are the wrong way round.
 */
export function sprintDay({ startDate, endDate }: SprintDates, today = new Date()): { day: number; total: number } | null {
  if (!startDate || !endDate) return null;
  const start = Date.parse(`${startDate}T00:00:00Z`);
  const total = Math.round((Date.parse(`${endDate}T00:00:00Z`) - start) / DAY_MS) + 1;
  if (!(total > 0)) return null;
  // The viewer's calendar date, compared as dates so the time of day never shifts the count.
  const now = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return { day: Math.min(total, Math.max(1, Math.round((now - start) / DAY_MS) + 1)), total };
}
