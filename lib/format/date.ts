/**
 * Shared date formatting for real screens. One place for the locale, the UTC
 * timezone and the em-dash fallback so every list, table and panel reads the same.
 * (`lib/mock/api` re-exports these for the demo fixtures.)
 */

const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
const longDate = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "UTC",
});

function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** `Dec 7`, or `—` when there is no date. */
export function formatDate(value: string | null | undefined) {
  const date = parseDate(value);
  return date ? shortDate.format(date) : "—";
}

/** `Dec 7, 2026, 3:04 PM`, or `—` when there is no date. */
export function formatDateTime(value: string | null | undefined) {
  const date = parseDate(value);
  return date ? longDate.format(date) : "—";
}
