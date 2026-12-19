/**
 * Shared date formatting for real screens. One place for the locale, the
 * optional user timezone and the em-dash fallback so every list, table and
 * panel reads the same. Callers pass the request locale; English is the
 * fallback for legacy call sites. Without an explicit timeZone, dates
 * render in UTC (deterministic for SSR); pass the signed-in user's
 * timezone (userSettings.timezone) to render in their local time.
 * (`lib/mock/api` re-exports these for the demo fixtures.)
 */

const formatters = new Map<string, { short: Intl.DateTimeFormat; long: Intl.DateTimeFormat }>();

function formattersFor(locale: string, timeZone?: string) {
  const zone = timeZone ?? "UTC";
  const cacheKey = `${locale}|${zone}`;
  let cached = formatters.get(cacheKey);
  if (!cached) {
    cached = {
      short: new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: zone }),
      long: new Intl.DateTimeFormat(locale, {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
        timeZone: zone,
      }),
    };
    formatters.set(cacheKey, cached);
  }
  return cached;
}

function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/** `Dec 7` (`12月7日` in Japanese), or `—` when there is no date. */
export function formatDate(value: string | null | undefined, locale = "en", timeZone?: string) {
  const date = parseDate(value);
  return date ? formattersFor(locale, timeZone).short.format(date) : "—";
}

/** `10:00` (locale-aware 24h/12h), in `timeZone` or UTC when none is given, or `—` without a value. */
export function formatTimeOfDay(value: string | null | undefined, locale = "en", timeZone?: string) {
  const date = parseDate(value);
  return date ? new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit", timeZone: timeZone ?? "UTC" }).format(date) : "—";
}

/** `Dec 7, 2026, 3:04 PM`, or `—` when there is no date. */
export function formatDateTime(value: string | null | undefined, locale = "en", timeZone?: string) {
  const date = parseDate(value);
  return date ? formattersFor(locale, timeZone).long.format(date) : "—";
}

/**
 * Today's date as `YYYY-MM-DD` in the given timezone (runtime-local zone
 * when omitted: the browser's zone in client components, the server's on
 * the server). Pass the signed-in user's timezone on the server.
 */
export function todayISO(timeZone?: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

/** Tomorrow's date as `YYYY-MM-DD`, from the same "today" the form's default uses. */
export function tomorrowISO(): string {
  const [y = 0, m = 1, d = 1] = todayISO().split("-").map(Number);
  const next = new Date(y, m - 1, d + 1);
  return `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-${String(next.getDate()).padStart(2, "0")}`;
}
