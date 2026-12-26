import { describe, expect, it } from "vitest";
import { wikiTemplateIcon } from "@/lib/wiki/template-icon";

describe("wikiTemplateIcon", () => {
  it("returns meeting for meeting or retro names", () => {
    expect(wikiTemplateIcon("Meeting notes")).toBe("meeting");
    expect(wikiTemplateIcon("RETRO")).toBe("meeting");
  });

  it("returns decision for decision names", () => {
    expect(wikiTemplateIcon("Decision log")).toBe("decision");
  });

  it("returns roadmap for roadmap or plan names", () => {
    expect(wikiTemplateIcon("Roadmap")).toBe("roadmap");
    expect(wikiTemplateIcon("Sprint plan")).toBe("roadmap");
  });

  it("defaults to page", () => {
    expect(wikiTemplateIcon("Welcome")).toBe("page");
    expect(wikiTemplateIcon("")).toBe("page");
  });
});
