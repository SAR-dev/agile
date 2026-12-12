import { describe, expect, it } from "vitest";
import { headingIdsForTitles, slugifyHeading } from "@/lib/wiki/headings";

describe("slugifyHeading", () => {
  it("lowercases and dashes punctuation runs", () => {
    expect(slugifyHeading("Hello, World!")).toBe("hello-world");
    expect(slugifyHeading("  Getting   started  ")).toBe("getting-started");
    expect(slugifyHeading("C++ & C#")).toBe("c-c");
  });

  it("keeps unicode letters such as Japanese headings", () => {
    expect(slugifyHeading("使い方 ガイド")).toBe("使い方-ガイド");
    expect(slugifyHeading("設定 (Settings)")).toBe("設定-settings");
  });

  it("is empty for text with no letters or numbers", () => {
    expect(slugifyHeading("")).toBe("");
    expect(slugifyHeading("!!!")).toBe("");
  });
});

describe("headingIdsForTitles", () => {
  it("dedupes repeated headings with numeric suffixes", () => {
    expect(headingIdsForTitles(["Intro", "Intro", "intro ", "Details"])).toEqual(["intro", "intro-2", "intro-3", "details"]);
  });

  it("falls back to positional ids for empty headings", () => {
    expect(headingIdsForTitles(["", "Real heading", "!!!"])).toEqual(["heading-1", "real-heading", "heading-3"]);
  });
});
