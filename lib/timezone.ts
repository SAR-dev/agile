import { zonedParts } from "@/lib/calendar/zoned";

/** Cities the runtime's zone list may still file under an older spelling (or the reverse). */
const OTHER_NAMES: [string, string][] = [
  ["Calcutta", "Kolkata"],
  ["Saigon", "Ho_Chi_Minh"],
  ["Katmandu", "Kathmandu"],
  ["Rangoon", "Yangon"],
  ["Kiev", "Kyiv"],
];

/** A shape check first: newer engines also accept bare offsets such as "+09:00". */
export function isTimeZone(value: string): boolean {
  if (!/^(UTC|[A-Za-z_]+(\/[A-Za-z0-9_+-]+)+)$/.test(value)) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** Minutes ahead of UTC at `instant`. */
export function offsetMinutes(timeZone: string, instant: Date): number {
  const { date, minute } = zonedParts(instant, timeZone);
  const wall = Date.parse(`${date}T00:00:00Z`) + minute * 60_000;
  return Math.round((wall - Math.floor(instant.getTime() / 60_000) * 60_000) / 60_000);
}

/** `UTC+09:00`, as of `instant`. */
export function offsetLabel(timeZone: string, instant: Date = new Date()): string {
  const total = offsetMinutes(timeZone, instant);
  const size = Math.abs(total);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `UTC${total < 0 ? "-" : "+"}${pad(Math.floor(size / 60))}:${pad(size % 60)}`;
}

/**
 * Whether two zones show the same time in both January and July: true for
 * aliases, false for zones that differ only in daylight saving time.
 */
export function sameClock(a: string, b: string, year: number = new Date().getUTCFullYear()): boolean {
  return [0, 6].every((month) => {
    const instant = new Date(Date.UTC(year, month, 1, 12));
    return offsetMinutes(a, instant) === offsetMinutes(b, instant);
  });
}

/** Search by city, region or offset. Spaces and underscores are the same. */
export function matchesZone(timeZone: string, label: string, query: string): boolean {
  const plain = (text: string) => text.toLowerCase().replaceAll("_", " ").trim();
  const names = [timeZone];
  for (const [before, after] of OTHER_NAMES) {
    if (timeZone.includes(before)) names.push(timeZone.replace(before, after));
    if (timeZone.includes(after)) names.push(timeZone.replace(after, before));
  }
  return plain(`${names.join(" ")} ${label}`).includes(plain(query));
}
