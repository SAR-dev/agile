// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { namedCopy, screenshotFileName, UPLOAD_UNREACHABLE } from "@/lib/attachments/upload-client";

describe("screenshotFileName", () => {
  it("formats a dated name", () => {
    const date = new Date(2026, 0, 5, 9, 7);
    expect(screenshotFileName(date)).toBe("screenshot-2026-01-05-0907.png");
  });
});

describe("namedCopy", () => {
  it("keeps a named file unchanged", () => {
    const file = new File(["x"], "a.png", { type: "image/png" });
    expect(namedCopy(file, "b.png")).toBe(file);
  });

  it("renames a nameless file", () => {
    const file = new File(["x"], "", { type: "image/png" });
    const copy = namedCopy(file, "shot.png");
    expect(copy.name).toBe("shot.png");
    expect(copy.type).toBe("image/png");
  });
});

describe("UPLOAD_UNREACHABLE", () => {
  it("is a non-empty message", () => {
    expect(UPLOAD_UNREACHABLE.length).toBeGreaterThan(0);
  });
});
