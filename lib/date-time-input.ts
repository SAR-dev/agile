/** Helpers for typed date and time fields; all values are in the viewer's local time. */

const TIME = /^([01]?\d|2[0-3]):([0-5]\d)$/;

/** Reads a 24-hour `H:mm` or `HH:mm` time. Full-width digits from a Japanese IME are accepted. */
export function parseTime(text: string): { hours: number; minutes: number } | null {
  const match = TIME.exec(text.normalize("NFKC").trim());
  return match ? { hours: Number(match[1]), minutes: Number(match[2]) } : null;
}

/** The moment a calendar day and a typed time describe, or null while either is missing or invalid. */
export function combineDateTime(date: Date | undefined, time: string): Date | null {
  const parsed = parseTime(time);
  if (!date || !parsed) return null;
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), parsed.hours, parsed.minutes);
}
