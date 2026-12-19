import { describe, expect, it } from "vitest";
import { meetingTimeState } from "@/lib/meetings/time-state";

const now = new Date("2026-12-19T12:00:00");

describe("meetingTimeState", () => {
  it("splits by the meeting's local day", () => {
    const base = { startsAt: null, archivedAt: null };
    expect(meetingTimeState({ ...base, meetingDate: "2026-12-20" }, now)).toBe("upcoming");
    expect(meetingTimeState({ ...base, meetingDate: "2026-12-19" }, now)).toBe("today");
    expect(meetingTimeState({ ...base, meetingDate: "2026-12-18" }, now)).toBe("past");
  });

  it("uses the timed start when there is one", () => {
    expect(meetingTimeState({ meetingDate: "2026-12-19", startsAt: "2026-12-20T09:00:00", archivedAt: null }, now)).toBe("upcoming");
    expect(meetingTimeState({ meetingDate: "2026-12-19", startsAt: "2026-12-18T09:00:00", archivedAt: null }, now)).toBe("past");
  });

  it("lets an archived meeting win over the date", () => {
    expect(meetingTimeState({ meetingDate: "2026-12-19", startsAt: null, archivedAt: "2026-12-18T00:00:00Z" }, now)).toBe("archived");
  });

  it("decides the day in the given time zone, not the runtime's", () => {
    // 2026-12-19 20:00Z is already the 20th in Tokyo and still the 19th in Los Angeles.
    const instant = new Date("2026-12-19T20:00:00Z");
    const meeting = { meetingDate: "2026-12-20", startsAt: null, archivedAt: null };
    expect(meetingTimeState(meeting, instant, "Asia/Tokyo")).toBe("today");
    expect(meetingTimeState(meeting, instant, "America/Los_Angeles")).toBe("upcoming");
  });
});
