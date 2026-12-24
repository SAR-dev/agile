import { describe, expect, it } from "vitest";
import { buildTicketTimeline, type TimelineTicketInput } from "@/components/projects/timeline/timeline-model";

const ticket = (overrides: Partial<TimelineTicketInput> & { id: string }): TimelineTicketInput => ({
  key: `ENG-${overrides.id}`,
  title: `Ticket ${overrides.id}`,
  category: "todo",
  statusName: "To do",
  startDate: null,
  dueDate: null,
  ...overrides,
});

const TODAY = "2026-03-10";

describe("buildTicketTimeline", () => {
  it("anchors seven days before the earliest start and pads the end by fourteen", () => {
    const built = buildTicketTimeline([ticket({ id: "1", startDate: "2026-03-01", dueDate: "2026-06-30" })], TODAY);
    expect(built.anchorIso).toBe("2026-02-22");
    // 2026-02-22 → 2026-06-30 is 128 days; plus the 14-day tail.
    expect(built.rangeDays).toBe(142);
    expect(built.rows[0]).toMatchObject({ start: 7, end: 128 });
  });

  it("keeps today on the axis when every ticket is in the future", () => {
    const built = buildTicketTimeline([ticket({ id: "1", startDate: "2026-09-01", dueDate: "2026-09-10" })], TODAY);
    expect(built.anchorIso).toBe("2026-03-03");
    expect(built.todayOffset).toBe(7);
    expect(built.rangeDays).toBeGreaterThan(built.todayOffset);
  });

  it("keeps today on the axis when every ticket is in the past", () => {
    const built = buildTicketTimeline([ticket({ id: "1", startDate: "2025-01-01", dueDate: "2025-01-10" })], TODAY);
    expect(built.anchorIso).toBe("2024-12-25");
    expect(built.todayOffset).toBe(Math.round((Date.parse(`${TODAY}T00:00:00Z`) - Date.parse("2024-12-25T00:00:00Z")) / 86_400_000));
    expect(built.rangeDays).toBeGreaterThan(built.todayOffset);
  });

  it("uses a 90-day minimum range and still works with no tickets", () => {
    expect(buildTicketTimeline([ticket({ id: "1", startDate: TODAY, dueDate: TODAY })], TODAY).rangeDays).toBe(90);
    const empty = buildTicketTimeline([], TODAY);
    expect(empty.rows).toEqual([]);
    expect(empty.anchorIso).toBe("2026-03-03");
    expect(empty.todayOffset).toBe(7);
    expect(empty.rangeDays).toBe(90);
  });

  it("draws a lone start or due date as a one-day span", () => {
    const built = buildTicketTimeline([ticket({ id: "1", startDate: "2026-03-12" }), ticket({ id: "2", dueDate: "2026-03-14" })], TODAY);
    const [first, second] = built.rows;
    expect(first).toMatchObject({ key: "ENG-1", startIso: "2026-03-12", endIso: "2026-03-12" });
    expect(first?.end).toBe(first?.start);
    expect(second).toMatchObject({ key: "ENG-2", startIso: "2026-03-14", endIso: "2026-03-14" });
  });

  it("draws a due date before the start date as the span between them", () => {
    const row = buildTicketTimeline([ticket({ id: "1", startDate: "2026-03-20", dueDate: "2026-03-15" })], TODAY).rows[0];
    expect(row).toMatchObject({ startIso: "2026-03-15", endIso: "2026-03-20" });
    expect(row?.end).toBeGreaterThan(row?.start ?? 0);
  });

  it("skips tickets without any date", () => {
    const built = buildTicketTimeline([ticket({ id: "1" }), ticket({ id: "2", dueDate: "2026-03-14" })], TODAY);
    expect(built.rows.map((row) => row.key)).toEqual(["ENG-2"]);
  });

  it("sorts by start, then end, then key (numerically)", () => {
    const built = buildTicketTimeline(
      [
        ticket({ id: "10", startDate: "2026-03-12", dueDate: "2026-03-13" }),
        ticket({ id: "9", startDate: "2026-03-12", dueDate: "2026-03-13" }),
        ticket({ id: "3", startDate: "2026-03-12", dueDate: "2026-03-20" }),
        ticket({ id: "5", startDate: "2026-03-11", dueDate: "2026-03-30" }),
      ],
      TODAY,
    );
    expect(built.rows.map((row) => row.key)).toEqual(["ENG-5", "ENG-9", "ENG-10", "ENG-3"]);
  });

  it("flags overdue only when the due date passed and the ticket is not done", () => {
    const built = buildTicketTimeline(
      [
        ticket({ id: "1", startDate: "2026-03-01", dueDate: "2026-03-05" }),
        ticket({ id: "2", startDate: "2026-03-01", dueDate: "2026-03-05", category: "done" }),
        ticket({ id: "3", startDate: "2026-03-01", dueDate: "2026-03-10" }),
        ticket({ id: "4", startDate: "2026-03-01" }),
      ],
      TODAY,
    );
    const overdue = Object.fromEntries(built.rows.map((row) => [row.key, row.overdue]));
    expect(overdue).toEqual({ "ENG-1": true, "ENG-2": false, "ENG-3": false, "ENG-4": false });
  });
});
