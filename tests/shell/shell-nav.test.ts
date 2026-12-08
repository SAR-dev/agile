import { describe, expect, it } from "vitest";
import { projectKeyFromPath } from "@/components/shell/shell-nav";

describe("projectKeyFromPath", () => {
  it("reads the key from project routes", () => {
    expect(projectKeyFromPath("/w/demo/p/DEMO/board")).toBe("DEMO");
  });

  it("derives the key from an issue page, which has no /p/ segment", () => {
    expect(projectKeyFromPath("/w/demo/issues/DEMO-1")).toBe("DEMO");
    expect(projectKeyFromPath("/w/demo/issues/AB12-340")).toBe("AB12");
  });

  it("returns undefined where there is no project scope", () => {
    expect(projectKeyFromPath("/w/demo/projects")).toBeUndefined();
    expect(projectKeyFromPath("/w/demo/issues/not-a-key")).toBeUndefined();
    expect(projectKeyFromPath("/account/profile")).toBeUndefined();
  });
});
