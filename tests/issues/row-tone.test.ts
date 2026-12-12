import { describe, expect, it } from "vitest";
import { rowToneForIssue, type ToneIssue, tonesPresent } from "@/lib/issues/row-tone";

const TODAY = "2026-12-11";
const base: ToneIssue = { dueDate: null, category: "todo", assignee: { id: "u1" }, blocked: false };

describe("rowToneForIssue (D8)", () => {
  it("marks past-due open issues overdue", () => {
    expect(rowToneForIssue({ ...base, dueDate: "2026-12-10" }, TODAY)).toBe("overdue");
    expect(rowToneForIssue({ ...base, dueDate: "2026-11-01", category: "doing" }, TODAY)).toBe("overdue");
  });

  it("marks today/tomorrow due-soon, later dates plain", () => {
    expect(rowToneForIssue({ ...base, dueDate: "2026-12-11" }, TODAY)).toBe("due-soon");
    expect(rowToneForIssue({ ...base, dueDate: "2026-12-12" }, TODAY)).toBe("due-soon");
    expect(rowToneForIssue({ ...base, dueDate: "2026-12-13" }, TODAY)).toBe("none");
    expect(rowToneForIssue(base, TODAY)).toBe("none");
  });

  it("marks blocked and unassigned issues", () => {
    expect(rowToneForIssue({ ...base, blocked: true }, TODAY)).toBe("blocked");
    expect(rowToneForIssue({ ...base, assignee: null }, TODAY)).toBe("unassigned");
  });

  it("severity order: overdue > blocked > due-soon > unassigned", () => {
    expect(rowToneForIssue({ ...base, dueDate: "2026-12-10", blocked: true, assignee: null }, TODAY)).toBe("overdue");
    expect(rowToneForIssue({ ...base, dueDate: "2026-12-12", blocked: true, assignee: null }, TODAY)).toBe("blocked");
    expect(rowToneForIssue({ ...base, dueDate: "2026-12-12", assignee: null }, TODAY)).toBe("due-soon");
  });

  it("done issues are never highlighted", () => {
    expect(rowToneForIssue({ dueDate: "2026-12-01", category: "done", assignee: null, blocked: true }, TODAY)).toBe("none");
    expect(rowToneForIssue({ ...base, category: "done", dueDate: "2026-12-11" }, TODAY)).toBe("none");
  });
});

describe("tonesPresent", () => {
  it("returns the tones present in fixed legend order", () => {
    const issues: ToneIssue[] = [
      { ...base, assignee: null },
      { ...base, dueDate: "2026-12-09" },
      { ...base, blocked: true },
      base,
      { ...base, dueDate: "2026-12-12" },
    ];
    expect(tonesPresent(issues, TODAY)).toEqual(["overdue", "due-soon", "unassigned", "blocked"]);
    expect(tonesPresent([base], TODAY)).toEqual([]);
  });
});
