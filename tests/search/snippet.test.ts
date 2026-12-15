import { describe, expect, it } from "vitest";
import { highlightTerms, snippetPartsOf } from "@/lib/search/snippet";

describe("snippetPartsOf", () => {
  it("splits highlighted terms case-insensitively with offsets", () => {
    const parts = snippetPartsOf("The Login redirect loop and LOGIN again", ["login", "redirect"]);
    expect(parts.filter((p) => p.highlight).map((p) => p.text)).toEqual(["Login", "redirect", "LOGIN"]);
    expect(parts.map((p) => p.text).join("")).toBe("The Login redirect loop and LOGIN again");
    for (const part of parts)
      expect("The Login redirect loop and LOGIN again".slice(part.offset, part.offset + part.text.length)).toBe(part.text);
  });

  it("prefers the longest term at a position and never treats terms as regex", () => {
    const parts = snippetPartsOf("sign-in unavailable", ["sign", "sign-in"]);
    expect(parts.filter((p) => p.highlight).map((p) => p.text)).toEqual(["sign-in"]);
    const dotted = snippetPartsOf("value ENG.42 here", ["ENG.42"]);
    expect(dotted.filter((p) => p.highlight).map((p) => p.text)).toEqual(["ENG.42"]);
  });

  it("returns one plain part for empty terms and [] for empty snippets", () => {
    expect(snippetPartsOf("abc", [])).toEqual([{ text: "abc", highlight: false, offset: 0 }]);
    expect(snippetPartsOf("", ["x"])).toEqual([]);
  });
});

describe("highlightTerms", () => {
  it("includes the phrase and words of at least two characters", () => {
    expect(highlightTerms("login redirect loop")).toEqual(["login redirect loop", "login", "redirect", "loop"]);
    expect(highlightTerms("  ")).toEqual([]);
  });
});
