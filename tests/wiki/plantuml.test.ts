// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_PLANTUML_CHARS, plantUmlLines, renderPlantUml } from "@/components/wiki/editor/plantuml";
import { withDefaultStyle } from "@/components/wiki/editor/plantuml-style";
import { sanitizeHtml } from "@/lib/wiki/sanitize-html";

const renderToString = vi.fn();
vi.mock("@plantuml/core", () => ({ renderToString: (...args: unknown[]) => renderToString(...args) }));
// Like the real ES module under a bundler that lets it set a global: nothing usable exported.
vi.mock("@plantuml/core/viz-global.js", () => ({ instance: undefined, default: undefined }));
vi.mock("@plantuml/core/themes.js", () => ({}));

describe("PlantUML", () => {
  beforeEach(() => {
    renderToString.mockReset();
  });

  it("wraps bare diagram text in @startuml", () => {
    expect(plantUmlLines("A -> B\r\nB -> A\n")).toEqual(["@startuml", "A -> B", "B -> A", "@enduml"]);
  });

  it("leaves a source with its own @start tag alone", () => {
    expect(plantUmlLines("@startmindmap\n* a\n@endmindmap")).toEqual(["@startmindmap", "* a", "@endmindmap"]);
  });

  it("returns the SVG as a data URL", async () => {
    renderToString.mockImplementation((_lines, onSuccess) => onSuccess("<svg/>"));
    await expect(renderPlantUml("A -> B")).resolves.toBe("data:image/svg+xml;charset=utf-8,%3Csvg%2F%3E");
  });

  it("rejects when the engine fails", async () => {
    renderToString.mockImplementation((_lines, _onSuccess, onError) => onError("boom"));
    await expect(renderPlantUml("A -> B")).rejects.toThrow("boom");
  });

  it("refuses an oversized source without rendering it", async () => {
    await expect(renderPlantUml("a".repeat(MAX_PLANTUML_CHARS + 1))).rejects.toThrow("too long");
    expect(renderToString).not.toHaveBeenCalled();
  });

  describe("default style", () => {
    const tokens = ["card", "foreground", "muted-foreground", "input", "muted", "panel-note-bg", "panel-note-border"];

    beforeEach(() => {
      for (const name of tokens) document.documentElement.style.setProperty(`--${name}`, "#123456");
    });
    afterEach(() => document.documentElement.removeAttribute("style"));

    it("goes right after the @start line", () => {
      const lines = withDefaultStyle(["@startuml", "A -> B", "@enduml"]);
      expect(lines.slice(0, 2)).toEqual(["@startuml", "<style>"]);
      expect(lines.slice(-3)).toEqual(["</style>", "A -> B", "@enduml"]);
    });

    it("is left out for an author's theme and for kinds without styles", () => {
      for (const lines of [
        ["@startuml", "!theme plain", "@enduml"],
        ["@startditaa", "@endditaa"],
      ]) {
        expect(withDefaultStyle(lines)).toEqual(lines);
      }
    });

    it("redraws an error picture from the author's own lines", async () => {
      renderToString.mockImplementation((_lines, onSuccess) => onSuccess("<svg>[From textarea (line 2)]</svg>"));
      await renderPlantUml("A ->");
      expect(renderToString).toHaveBeenCalledTimes(2);
      expect(renderToString.mock.calls[1]?.[0]).toEqual(["@startuml", "A ->", "@enduml"]);
    });
  });

  it("keeps the language class through sanitizing", () => {
    expect(sanitizeHtml('<pre><code class="language-plantuml">A -> B</code></pre>')).toContain('class="language-plantuml"');
  });
});
