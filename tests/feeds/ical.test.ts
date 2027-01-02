import { describe, expect, it } from "vitest";
import { foldLine, renderICalendar } from "@/lib/feeds/ical";

const STAMP = new Date("2026-12-11T08:30:00Z");

describe("renderICalendar", () => {
  it("renders a valid all-day calendar skeleton", () => {
    const out = renderICalendar(
      [
        {
          uid: "ticket-1@agile",
          summary: "ENG-1: Fix login",
          description: "In progress",
          url: "https://example.test/w/acme/tickets/ENG-1",
          startDate: "2026-12-14",
        },
      ],
      STAMP,
    );
    expect(out).toContain("BEGIN:VCALENDAR\r\nVERSION:2.0\r\n");
    expect(out).toContain("UID:ticket-1@agile\r\n");
    expect(out).toContain("DTSTAMP:20261211T083000Z\r\n");
    expect(out).toContain("DTSTART;VALUE=DATE:20261214\r\n");
    expect(out).toContain("DTEND;VALUE=DATE:20261215\r\n");
    expect(out).toContain("SUMMARY:ENG-1: Fix login\r\n");
    expect(out).toContain("URL:https://example.test/w/acme/tickets/ENG-1\r\n");
    expect(out.endsWith("END:VCALENDAR\r\n")).toBe(true);
    expect(out).not.toMatch(/[^\r]\n/);
  });

  it("escapes commas, semicolons, backslashes and newlines in text", () => {
    const out = renderICalendar([{ uid: "u", summary: "A, B; C\\D\nnext", startDate: "2026-12-11" }], STAMP);
    expect(out).toContain("SUMMARY:A\\, B\\; C\\\\D\\nnext\r\n");
  });

  it("marks revisions so a changed event replaces the subscriber's copy", () => {
    const createdAt = new Date("2026-12-01T09:00:00Z");
    const event = { uid: "meeting-1@agile", summary: "S", startDate: "2026-12-11" };
    const first = renderICalendar([{ ...event, revision: { createdAt, updatedAt: createdAt } }], STAMP);
    const edited = renderICalendar([{ ...event, revision: { createdAt, updatedAt: new Date("2026-12-01T09:05:00Z") } }], STAMP);
    expect(first).toContain("SEQUENCE:0\r\n");
    expect(edited).toContain("SEQUENCE:300\r\n");
    expect(edited).toContain("LAST-MODIFIED:20261201T090500Z\r\n");
    expect(renderICalendar([event], STAMP)).not.toContain("SEQUENCE");
  });

  it("honours an explicit exclusive end date", () => {
    const out = renderICalendar([{ uid: "u", summary: "S", startDate: "2026-12-11", endDate: "2026-12-25" }], STAMP);
    expect(out).toContain("DTEND;VALUE=DATE:20261225\r\n");
  });
});

describe("foldLine", () => {
  it("keeps lines within 75 octets and round-trips multi-byte text", () => {
    const long = `SUMMARY:${"あ".repeat(60)}${"x".repeat(60)}`;
    const folded = foldLine(long);
    for (const line of folded.split("\r\n")) {
      expect(Buffer.byteLength(line, "utf8")).toBeLessThanOrEqual(75);
    }
    expect(folded.replace(/\r\n /g, "")).toBe(long);
    expect(folded.split("\r\n").length).toBeGreaterThan(1);
  });

  it("leaves short lines untouched", () => {
    expect(foldLine("UID:ticket-1@agile")).toBe("UID:ticket-1@agile");
  });
});
