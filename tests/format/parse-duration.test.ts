import { describe, expect, it } from "vitest";
import { parseDuration } from "@/lib/format/parse-duration";

describe("parseDuration", () => {
  it("parses a bare minute count", () => {
    expect(parseDuration("210")).toBe(210);
    expect(parseDuration("  45  ")).toBe(45);
  });

  it("parses hours and minutes", () => {
    expect(parseDuration("3h 30m")).toBe(210);
    expect(parseDuration("3h30m")).toBe(210);
    expect(parseDuration("3H 30M")).toBe(210);
  });

  it("parses fractional hours", () => {
    expect(parseDuration("3.5h")).toBe(210);
    expect(parseDuration("0.5h")).toBe(30);
  });

  it("parses minutes only", () => {
    expect(parseDuration("45m")).toBe(45);
    expect(parseDuration("45 m")).toBe(45);
  });

  it("returns null for invalid or empty input", () => {
    expect(parseDuration("")).toBeNull();
    expect(parseDuration("abc")).toBeNull();
    expect(parseDuration("3x")).toBeNull();
    expect(parseDuration("h m")).toBeNull();
  });
});
