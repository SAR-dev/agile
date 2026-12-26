import { describe, expect, it } from "vitest";
import { expandCalendarDays, filterCalendarDays, nextISODate } from "@/app/showcase/calendar-model";

const TICKETS = [
  {
    id: "ENG-1",
    label: "Span",
    projectKey: "ENG",
    number: 1,
    category: "doing" as const,
    startDate: "2026-12-03",
    endDate: "2026-12-06",
  },
  {
    id: "ENG-2",
    label: "One day",
    projectKey: "ENG",
    number: 2,
    category: "todo" as const,
    startDate: "2026-12-04",
  },
];

describe("expandCalendarDays", () => {
  it("expands a start-to-due span into per-day entries", () => {
    const days = expandCalendarDays(TICKETS, { from: "2026-12-01", to: "2026-12-31" });
    expect(days.map((d) => d.date)).toEqual(["2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
    expect(days[1]?.entries?.map((e) => e.id)).toEqual(["ENG-1", "ENG-2"]);
  });

  it("clamps spans crossing the bounds and skips reversed spans", () => {
    const base = {
      label: "Span",
      projectKey: "ENG",
      number: 1,
      category: "doing" as const,
    };
    const days = expandCalendarDays(
      [
        { ...base, id: "ENG-1", startDate: "2026-11-29", endDate: "2026-12-02" },
        { ...base, id: "ENG-9", startDate: "2026-12-10", endDate: "2026-12-05" },
      ],
      { from: "2026-12-01", to: "2026-12-31" },
    );
    expect(days.map((d) => d.date)).toEqual(["2026-12-01", "2026-12-02"]);
  });

  it("filters by category and drops emptied days", () => {
    const days = expandCalendarDays(TICKETS, { from: "2026-12-01", to: "2026-12-31" });
    expect(filterCalendarDays(days, "todo").map((d) => d.date)).toEqual(["2026-12-04"]);
    expect(filterCalendarDays(days, null)).toHaveLength(4);
  });

  it("rolls over month and year boundaries", () => {
    expect(nextISODate("2026-12-31")).toBe("2027-01-01");
    expect(nextISODate("2026-02-28")).toBe("2026-03-01");
  });
});
