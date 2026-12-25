import { describe, expect, it } from "vitest";
import { ROUTES } from "../../scripts/screenshots";
import { CHAPTERS, ROLE_LABELS } from "../../scripts/update-user-guide-tutorial.mjs";

/** Every app page and every user role must be explained in the tutorial. */
describe("user guide tutorial coverage", () => {
  it("explains every captured page route", () => {
    const pages = new Set(CHAPTERS.flatMap((chapter) => chapter.pages));
    const missing = ROUTES.filter((route) => !pages.has(route));
    expect(missing).toEqual([]);
  });

  it("covers every user role", () => {
    const roles = new Set(CHAPTERS.map((chapter) => chapter.role));
    expect([...roles].sort()).toEqual(Object.keys(ROLE_LABELS).sort());
  });

  it("has a unique screenshot per chapter and bilingual steps", () => {
    expect(new Set(CHAPTERS.map((chapter) => chapter.image)).size).toBe(CHAPTERS.length);
    for (const chapter of CHAPTERS) {
      expect(chapter.steps.en.length).toBeGreaterThan(0);
      expect(chapter.steps.ja.length).toBe(chapter.steps.en.length);
      expect(chapter.title.en.length).toBeGreaterThan(0);
      expect(chapter.title.ja.length).toBeGreaterThan(0);
      expect(ROUTES).toContain(chapter.route);
    }
  });
});
