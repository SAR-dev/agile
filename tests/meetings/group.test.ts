import { describe, expect, it } from "vitest";
import { groupMeetingsByDay, nextDay } from "@/lib/meetings/group";

const labels = { today: "Today", tomorrow: "Tomorrow", date: (iso: string) => `on ${iso}` };

describe("nextDay", () => {
  it("rolls over months and years", () => {
    expect(nextDay("2026-12-31")).toBe("2027-01-01");
    expect(nextDay("2026-02-28")).toBe("2026-03-01");
    expect(nextDay("2028-02-28")).toBe("2028-02-29");
  });
});

describe("groupMeetingsByDay", () => {
  it("labels Today and Tomorrow, then dates, merging same-day meetings", () => {
    const items = [
      { id: "a", meetingDate: "2026-12-19" },
      { id: "b", meetingDate: "2026-12-19" },
      { id: "c", meetingDate: "2026-12-20" },
      { id: "d", meetingDate: "2026-12-22" },
    ];
    const groups = groupMeetingsByDay(items, "2026-12-19", labels);
    expect(groups.map((g) => [g.label, g.items.map((i) => i.id)])).toEqual([
      ["Today", ["a", "b"]],
      ["Tomorrow", ["c"]],
      ["on 2026-12-22", ["d"]],
    ]);
  });

  it("keeps separate groups with equal labels apart by their date key", () => {
    const groups = groupMeetingsByDay([{ meetingDate: "2026-12-22" }, { meetingDate: "2026-12-23" }], "2026-12-19", {
      ...labels,
      date: () => "Later",
    });
    expect(groups.map((g) => g.key)).toEqual(["2026-12-22", "2026-12-23"]);
  });

  it("returns nothing for no meetings", () => {
    expect(groupMeetingsByDay([], "2026-12-19", labels)).toEqual([]);
  });
});
