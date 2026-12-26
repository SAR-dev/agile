import { describe, expect, it } from "vitest";
import { markdownFromJson } from "@/lib/wiki/markdown";

const text = (value: string, marks?: { type: string; attrs?: Record<string, unknown> }[]) => ({
  type: "text",
  text: value,
  ...(marks ? { marks } : {}),
});
const doc = (...content: unknown[]) => ({ type: "doc", content });

describe("markdownFromJson", () => {
  it("exports headings, paragraphs and inline marks", () => {
    const markdown = markdownFromJson(
      doc(
        { type: "heading", attrs: { level: 2 }, content: [text("Title")] },
        {
          type: "paragraph",
          content: [
            text("plain "),
            text("bold", [{ type: "bold" }]),
            text(" and "),
            text("link", [{ type: "link", attrs: { href: "https://example.com" } }]),
          ],
        },
      ),
    );
    expect(markdown).toBe("## Title\n\nplain **bold** and [link](https://example.com)");
  });

  it("exports lists, task lists and nested lists", () => {
    const markdown = markdownFromJson(
      doc(
        {
          type: "bulletList",
          content: [
            {
              type: "listItem",
              content: [
                { type: "paragraph", content: [text("one")] },
                { type: "bulletList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [text("nested")] }] }] },
              ],
            },
          ],
        },
        { type: "orderedList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [text("first")] }] }] },
        {
          type: "taskList",
          content: [
            { type: "taskItem", attrs: { checked: true }, content: [{ type: "paragraph", content: [text("done")] }] },
            { type: "taskItem", attrs: { checked: false }, content: [{ type: "paragraph", content: [text("todo")] }] },
          ],
        },
      ),
    );
    expect(markdown).toContain("- one");
    expect(markdown).toContain("  - nested");
    expect(markdown).toContain("1. first");
    expect(markdown).toContain("- [x] done");
    expect(markdown).toContain("- [ ] todo");
  });

  it("exports code blocks, quotes, rules, tables and images", () => {
    const markdown = markdownFromJson(
      doc(
        { type: "codeBlock", attrs: { language: "ts" }, content: [text("const x = 1;")] },
        { type: "blockquote", content: [{ type: "paragraph", content: [text("quoted")] }] },
        { type: "horizontalRule" },
        {
          type: "table",
          content: [
            { type: "tableRow", content: [{ type: "tableHeader", content: [{ type: "paragraph", content: [text("H")] }] }] },
            { type: "tableRow", content: [{ type: "tableCell", content: [{ type: "paragraph", content: [text("C")] }] }] },
          ],
        },
        { type: "image", attrs: { src: "/api/attachments/abc/download", alt: "shot" } },
      ),
    );
    expect(markdown).toContain("```ts\nconst x = 1;\n```");
    expect(markdown).toContain("> quoted");
    expect(markdown).toContain("---");
    expect(markdown).toContain("| H |");
    expect(markdown).toContain("| --- |");
    expect(markdown).toContain("| C |");
    expect(markdown).toContain("![shot](/api/attachments/abc/download)");
  });

  it("exports chips, mentions and resolved page links, and skips derived macros", () => {
    const pageId = "5f0c6f0e-8a4a-4d3e-9c1b-2f7a9d8e4b10";
    const markdown = markdownFromJson(
      doc(
        {
          type: "paragraph",
          content: [
            { type: "ticket", attrs: { projectKey: "ENG", number: 4, title: "Cart" } },
            text(" "),
            { type: "mention", attrs: { userId: pageId, name: "Ana" } },
            text(" "),
            { type: "pageLink", attrs: { pageId } },
          ],
        },
        { type: "tocMacro" },
        { type: "childPagesMacro" },
      ),
      { pageLinks: new Map([[pageId, { label: "Handbook", href: "/w/demo/wiki/ENG/5f0c6f0e" }]]) },
    );
    expect(markdown).toBe("ENG-4 @Ana [Handbook](/w/demo/wiki/ENG/5f0c6f0e)");
  });

  it("keeps a page link without a resolution out of the export", () => {
    expect(markdownFromJson(doc({ type: "paragraph", content: [{ type: "pageLink", attrs: { pageId: "missing" } }] }))).toBe("");
  });

  it("exports panels, collapsibles, media links and link embeds", () => {
    const markdown = markdownFromJson(
      doc(
        { type: "panel", attrs: { kind: "warning" }, content: [{ type: "paragraph", content: [text("careful")] }] },
        { type: "collapsible", attrs: { title: "More" }, content: [{ type: "paragraph", content: [text("inside")] }] },
        { type: "video", attrs: { attachmentId: "33333333-4444-4555-8666-777777777777" } },
        { type: "linkEmbed", attrs: { url: "https://example.com", title: "Example" } },
      ),
    );
    expect(markdown).toContain("> **warning**");
    expect(markdown).toContain("> careful");
    expect(markdown).toContain("### More");
    expect(markdown).toContain("inside");
    expect(markdown).toContain("[video attachment](/api/attachments/33333333-4444-4555-8666-777777777777/download)");
    expect(markdown).toContain("[Example](https://example.com)");
  });
});
