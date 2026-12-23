import { describe, expect, it } from "vitest";
import { checkTranslations, sha256, translations } from "../../scripts/check-doc-translations";

describe("Japanese docs", () => {
  it("are current with their English sources", () => {
    expect(checkTranslations()).toEqual([]);
  });

  it("name a real English source", () => {
    for (const entry of translations()) expect(entry.source).toMatch(/\.md$/);
  });

  it("hash content deterministically", () => {
    expect(sha256("a")).toBe(sha256("a"));
    expect(sha256("a")).not.toBe(sha256("b"));
  });
});
