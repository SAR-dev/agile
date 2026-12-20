/** A wall-clock instant in a time zone: its calendar day and the minutes since midnight there. */
export type ZonedParts = { date: string; minute: number };

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(timeZone: string): Intl.DateTimeFormat {
  let formatter = formatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    formatters.set(timeZone, formatter);
  }
  return formatter;
}

/**
 * The calendar day and minute-of-day of `instant` in `timeZone` (UTC when none is given, like `formatTimeOfDay`).
 * Read from the zone's wall clock rather than by adding 24 h, so a daylight-saving day still lines up.
 */
export function zonedParts(instant: Date, timeZone = "UTC"): ZonedParts {
  const parts = formatterFor(timeZone).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "0";
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    minute: (Number(get("hour")) % 24) * 60 + Number(get("minute")),
  };
}
