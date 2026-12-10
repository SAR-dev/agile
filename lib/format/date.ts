/**
 * Shared date formatting for real screens. One place for the locale, the UTC
 * timezone and the em-dash fallback so every list, table and panel reads the same.
 * Callers pass the request locale; English is the fallback for legacy call sites.
 * (`lib/mock/api` re-exports these for the demo fixtures.)
 */

const formatters = new Map<string, { short: Intl.DateTimeFormat; long: Intl.DateTimeFormat }>();

function formattersFor(locale: string) {
  let cached = formatters.get(locale);
  if (!cached) {
    cached = {
      short: new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" }),
      long: new Intl.DateTimeFormat(locale, {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZone: "UTC",
      }),
    };
    formatters.set(locale, cached);
  }
  return cached;
}

function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** `Dec 7` (`12月7日` in Japanese), or `—` when there is no date. */
export function formatDate(value: string | null | undefined, locale = "en") {
  const date = parseDate(value);
  return date ? formattersFor(locale).short.format(date) : "—";
}

/** `Dec 7, 2026, 3:04 PM`, or `—` when there is no date. */
export function formatDateTime(value: string | null | undefined, locale = "en") {
  const date = parseDate(value);
  return date ? formattersFor(locale).long.format(date) : "—";
}
