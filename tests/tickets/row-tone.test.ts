import { describe, expect, it } from "vitest";
import { rowToneForTicket, type ToneTicket, tonesPresent } from "@/lib/tickets/row-tone";

const TODAY = "2026-12-11";
const base: ToneTicket = { dueDate: null, category: "todo", assignee: { id: "u1" }, blocked: false };

describe("rowToneForTicket (D8)", () => {
  it("marks past-due open tickets overdue", () => {
    expect(rowToneForTicket({ ...base, dueDate: "2026-12-10" }, TODAY)).toBe("overdue");
    expect(rowToneForTicket({ ...base, dueDate: "2026-11-01", category: "doing" }, TODAY)).toBe("overdue");
  });

  it("marks today/tomorrow due-soon, later dates plain", () => {
    expect(rowToneForTicket({ ...base, dueDate: "2026-12-11" }, TODAY)).toBe("due-soon");
    expect(rowToneForTicket({ ...base, dueDate: "2026-12-12" }, TODAY)).toBe("due-soon");
    expect(rowToneForTicket({ ...base, dueDate: "2026-12-13" }, TODAY)).toBe("none");
    expect(rowToneForTicket(base, TODAY)).toBe("none");
  });

  it("marks blocked and unassigned tickets", () => {
    expect(rowToneForTicket({ ...base, blocked: true }, TODAY)).toBe("blocked");
    expect(rowToneForTicket({ ...base, assignee: null }, TODAY)).toBe("unassigned");
  });

  it("severity order: overdue > blocked > due-soon > unassigned", () => {
    expect(rowToneForTicket({ ...base, dueDate: "2026-12-10", blocked: true, assignee: null }, TODAY)).toBe("overdue");
    expect(rowToneForTicket({ ...base, dueDate: "2026-12-12", blocked: true, assignee: null }, TODAY)).toBe("blocked");
    expect(rowToneForTicket({ ...base, dueDate: "2026-12-12", assignee: null }, TODAY)).toBe("due-soon");
  });

  it("done tickets are never highlighted", () => {
    expect(rowToneForTicket({ dueDate: "2026-12-01", category: "done", assignee: null, blocked: true }, TODAY)).toBe("none");
    expect(rowToneForTicket({ ...base, category: "done", dueDate: "2026-12-11" }, TODAY)).toBe("none");
  });
});

describe("tonesPresent", () => {
  it("returns the tones present in fixed legend order", () => {
    const tickets: ToneTicket[] = [
      { ...base, assignee: null },
      { ...base, dueDate: "2026-12-09" },
      { ...base, blocked: true },
      base,
      { ...base, dueDate: "2026-12-12" },
    ];
    expect(tonesPresent(tickets, TODAY)).toEqual(["overdue", "due-soon", "unassigned", "blocked"]);
    expect(tonesPresent([base], TODAY)).toEqual([]);
  });
});
