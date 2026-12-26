import { describe, expect, it } from "vitest";
import { goChordForKey } from "@/lib/shortcuts";

describe("goChordForKey (B10a)", () => {
  it("maps every documented G chord", () => {
    expect(goChordForKey("o")).toBe("overview");
    expect(goChordForKey("b")).toBe("board");
    expect(goChordForKey("I")).toBe("tickets");
    expect(goChordForKey("w")).toBe("wiki");
    expect(goChordForKey("H")).toBe("home");
    expect(goChordForKey("d")).toBe("dashboard");
    expect(goChordForKey("E")).toBe("epics");
    expect(goChordForKey("s")).toBe("sprints");
    expect(goChordForKey("R")).toBe("roadmap");
    expect(goChordForKey("n")).toBe("notifications");
  });

  it("rejects unknown and multi-character keys", () => {
    expect(goChordForKey("x")).toBeNull();
    expect(goChordForKey("g")).toBeNull();
    expect(goChordForKey("Enter")).toBeNull();
    expect(goChordForKey("")).toBeNull();
  });
});
