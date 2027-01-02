/**
 * Minimal RFC 5545 rendering for the personal calendar feed (D7): all-day and
 * timed (UTC) events, CRLF line endings, 75-octet folding that never splits a
 * multi-byte character. Pure and synchronous so it can be unit-tested.
 */

export type CalendarEvent = {
  uid: string;
  summary: string;
  description?: string;
  url?: string;
  /** `YYYY-MM-DD` (inclusive start). */
  startDate: string;
  /** `YYYY-MM-DD` exclusive end; defaults to the day after `startDate`. */
  endDate?: string;
  /** Timed start/end as ISO instants; when set they win over the all-day dates. */
  startsAt?: string | null;
  endsAt?: string | null;
  /** When the source row was first written and last changed; lets a subscriber tell revisions apart. */
  revision?: { createdAt: Date; updatedAt: Date };
};

export function addDaysISO(iso: string, days: number): string {
  const date = new Date(Date.parse(`${iso}T00:00:00Z`));
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function formatDateValue(iso: string): string {
  return iso.replace(/-/g, "");
}

function formatStamp(date: Date): string {
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`;
}

function escapeText(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Fold one content line to at most 75 octets per physical line (RFC 5545 §3.1). */
export function foldLine(line: string): string {
  const physical: string[] = [];
  let current = "";
  let bytes = 0;
  for (const char of line) {
    const charBytes = Buffer.byteLength(char, "utf8");
    if (bytes + charBytes > 75 && current) {
      physical.push(current);
      current = ` ${char}`;
      bytes = 1 + charBytes;
    } else {
      current += char;
      bytes += charBytes;
    }
  }
  physical.push(current);
  return physical.join("\r\n");
}

export function renderICalendar(events: readonly CalendarEvent[], stamp = new Date()): string {
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Agile//Personal Calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:Agile",
  ];
  for (const event of events) {
    lines.push("BEGIN:VEVENT");
    lines.push(`UID:${event.uid}`);
    lines.push(`DTSTAMP:${formatStamp(stamp)}`);
    if (event.revision) {
      const { createdAt, updatedAt } = event.revision;
      // Seconds since creation: grows with every change, needs no counter column, and stays a small integer.
      lines.push(`SEQUENCE:${Math.max(0, Math.floor((updatedAt.getTime() - createdAt.getTime()) / 1000))}`);
      lines.push(`LAST-MODIFIED:${formatStamp(updatedAt)}`);
    }
    if (event.startsAt) {
      lines.push(`DTSTART:${formatStamp(new Date(event.startsAt))}`);
      lines.push(`DTEND:${formatStamp(new Date(event.endsAt ?? new Date(new Date(event.startsAt).getTime() + 60 * 60_000)))}`);
    } else {
      lines.push(`DTSTART;VALUE=DATE:${formatDateValue(event.startDate)}`);
      lines.push(`DTEND;VALUE=DATE:${formatDateValue(event.endDate ?? addDaysISO(event.startDate, 1))}`);
    }
    lines.push(`SUMMARY:${escapeText(event.summary)}`);
    if (event.description) lines.push(`DESCRIPTION:${escapeText(event.description)}`);
    if (event.url) lines.push(`URL:${event.url}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return `${lines.map(foldLine).join("\r\n")}\r\n`;
}
