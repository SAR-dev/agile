import { describe, expect, it } from "vitest";
import { occurrenceDates, stepDate, stepsBetween, zonedInstant } from "@/lib/meetings/recurrence";

describe("stepping through a series", () => {
  it("keeps the day of month, taking the last day of a shorter month", () => {
    expect(occurrenceDates("2027-01-31", { frequency: "monthly", count: 4 })).toEqual([
      "2027-01-31",
      "2027-02-28",
      "2027-03-31",
      "2027-04-30",
    ]);
    expect(stepDate("2027-11-30", "monthly", 3)).toBe("2028-02-29");
    expect(stepsBetween("2027-01-31", "2027-04-30", "monthly")).toBe(3);
  });

  it("includes the end date, and stops one past the limit", () => {
    expect(occurrenceDates("2027-03-01", { frequency: "weekly", until: "2027-03-15" })).toEqual(["2027-03-01", "2027-03-08", "2027-03-15"]);
    expect(occurrenceDates("2027-03-01", { frequency: "daily", until: "2027-02-28" })).toEqual([]);
    expect(occurrenceDates("2027-01-01", { frequency: "daily", until: "2029-01-01" })).toHaveLength(105);
  });
});

describe("wall-clock times across daylight saving", () => {
  const iso = (date: string, minute: number) => zonedInstant(date, minute, "America/New_York").toISOString();

  it("keeps the local time on both sides of a change", () => {
    expect(iso("2027-03-13", 9 * 60)).toBe("2027-03-13T14:00:00.000Z");
    expect(iso("2027-03-14", 9 * 60)).toBe("2027-03-14T13:00:00.000Z");
  });

  it("moves a skipped time forward and takes the earlier of a repeated one", () => {
    // 02:30 does not exist on 14 March 2027; 01:30 happens twice on 7 November.
    expect(iso("2027-03-14", 150)).toBe("2027-03-14T07:30:00.000Z");
    expect(iso("2027-11-07", 90)).toBe("2027-11-07T05:30:00.000Z");
  });
});
