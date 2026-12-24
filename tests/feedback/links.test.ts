import { describe, expect, it } from "vitest";
import { linkifyText } from "@/lib/feedback/links";

const links = (text: string) => linkifyText(text).flatMap((segment) => (segment.type === "link" ? [segment.value] : []));

describe("linkifyText", () => {
  it("links http and https only", () => {
    expect(links("see http://a.example.test and HTTPS://b.example.test/x?y=1#z")).toEqual([
      "http://a.example.test",
      "HTTPS://b.example.test/x?y=1#z",
    ]);
  });

  it.each([
    "javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:x",
    "file:///etc/passwd",
    "ftp://example.test/a",
    "//example.test/a",
    "www.example.test",
    "xhttps://example.test",
    "https://",
  ])("leaves %s as text", (text) => {
    expect(links(text)).toEqual([]);
  });

  it("keeps punctuation, brackets, quotes and Japanese text out of the URL", () => {
    expect(links("(https://example.test/a).")).toEqual(["https://example.test/a"]);
    expect(links("https://example.test/a_(b), ok")).toEqual(["https://example.test/a_(b)"]);
    expect(links('<a href="https://example.test">')).toEqual(["https://example.test"]);
    expect(links("詳しくはhttps://example.test/a。次")).toEqual(["https://example.test/a"]);
  });

  it("loses no text, markup included", () => {
    const text = "<img src=x> https://example.test/a, and **bold**";
    expect(
      linkifyText(text)
        .map((segment) => segment.value)
        .join(""),
    ).toBe(text);
  });
});
