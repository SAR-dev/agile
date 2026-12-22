import { describe, expect, it } from "vitest";
import { announcementSchema } from "@/lib/admin/schemas";
import { combineDateTime, parseTime } from "@/lib/date-time-input";
import { toSingleLine } from "@/lib/single-line";

const base = { message: "Maintenance tonight", kind: "info" as const };

describe("announcement input", () => {
  it("rejects a message with a line break", () => {
    for (const lineBreak of ["\n", "\r\n", "\r", "\u2028"]) {
      expect(announcementSchema.safeParse({ ...base, message: `one${lineBreak}two` }).success).toBe(false);
    }
    expect(announcementSchema.safeParse(base).success).toBe(true);
    expect(toSingleLine("one\r\n\r\ntwo")).toBe("one two");
  });

  it("accepts only an end time in the future", () => {
    const at = (offset: number) => new Date(Date.now() + offset).toISOString();
    expect(announcementSchema.safeParse({ ...base, endsAt: at(-60_000) }).success).toBe(false);
    expect(announcementSchema.safeParse({ ...base, endsAt: "tomorrow" }).success).toBe(false);
    expect(announcementSchema.safeParse({ ...base, endsAt: at(60_000) }).success).toBe(true);
    expect(announcementSchema.safeParse({ ...base, endsAt: null }).success).toBe(true);
  });

  it("reads typed 24-hour times", () => {
    expect(parseTime("9:05")).toEqual({ hours: 9, minutes: 5 });
    expect(parseTime("２３：５９")).toEqual({ hours: 23, minutes: 59 });
    for (const bad of ["", "24:00", "12:60", "1200", "9:5", "9pm"]) expect(parseTime(bad)).toBeNull();
  });

  it("combines a day and a time in local time", () => {
    const day = new Date(2030, 0, 15);
    expect(combineDateTime(day, "22:30")).toEqual(new Date(2030, 0, 15, 22, 30));
    expect(combineDateTime(undefined, "22:30")).toBeNull();
    expect(combineDateTime(day, "")).toBeNull();
  });
});
