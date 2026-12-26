import { describe, expect, it } from "vitest";
import { codeFileName, tableToCsv } from "@/lib/ai/reply-downloads";

describe("reply downloads", () => {
  it("picks an extension only for known languages", () => {
    expect(codeFileName("TypeScript")).toBe("snippet.ts");
    expect(codeFileName("../x")).toBe("snippet.txt");
    expect(codeFileName("constructor")).toBe("snippet.txt");
  });

  it("quotes cells and disarms formulas", () => {
    expect(tableToCsv([["**a**", "b,c", '"d"']])).toBe('a,"b,c","""d"""\r\n');
    expect(tableToCsv([["=1+1", "@x", "-5", "+1,200"]])).toBe("'=1+1,'@x,-5,\"+1,200\"\r\n");
  });
});
