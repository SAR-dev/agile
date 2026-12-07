import { describe, expect, it } from "vitest";
import { pluralize } from "@/lib/format/plural";

describe("pluralize", () => {
  it("uses the singular for exactly one", () => {
    expect(pluralize(1, "issue")).toBe("1 issue");
    expect(pluralize(1, "unscheduled issue")).toBe("1 unscheduled issue");
  });

  it("uses the plural for zero and many", () => {
    expect(pluralize(0, "epic")).toBe("0 epics");
    expect(pluralize(2, "sprint")).toBe("2 sprints");
  });

  it("accepts an explicit plural", () => {
    expect(pluralize(3, "person", "people")).toBe("3 people");
  });
});
