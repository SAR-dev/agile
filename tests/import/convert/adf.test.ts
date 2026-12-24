import { describe, expect, it } from "vitest";
import { adfToHtml } from "@/lib/import/convert/adf";
import { htmlToTiptap } from "@/lib/import/convert/html-to-tiptap";
import { descriptionJsonSchema } from "@/lib/tickets/description";

const doc = (...content: unknown[]) => ({ version: 1, type: "doc", content });

function convert(adf: unknown) {
  const { html, warnings } = adfToHtml(adf);
  return { html, ...htmlToTiptap(html), adfWarnings: warnings };
}

describe("ADF conversion", () => {
  it("maps the common block and inline nodes", () => {
    const { json, html } = convert(
      doc(
        { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Title" }] },
        {
          type: "paragraph",
          content: [
            { type: "text", text: "bold", marks: [{ type: "strong" }] },
            { type: "text", text: " and " },
            { type: "text", text: "link", marks: [{ type: "link", attrs: { href: "https://example.test" } }] },
          ],
        },
        {
          type: "bulletList",
          content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "item" }] }] }],
        },
        { type: "codeBlock", attrs: { language: "sql" }, content: [{ type: "text", text: "select 1;" }] },
      ),
    );
    expect(html).toContain("<h2>Title</h2>");
    expect(html).toContain("<strong>bold</strong>");
    expect(json.content.map((node) => node.type)).toEqual(["heading", "paragraph", "bulletList", "codeBlock"]);
    expect(json.content[1]?.content?.[0]?.marks).toEqual([{ type: "bold" }]);
    expect(json.content[3]).toMatchObject({ type: "codeBlock", attrs: { language: "sql" } });
  });

  it("renders panels, tasks, mentions and media placeholders", () => {
    const { json, html } = convert(
      doc(
        { type: "panel", attrs: { panelType: "warning" }, content: [{ type: "paragraph", content: [{ type: "text", text: "careful" }] }] },
        { type: "taskList", content: [{ type: "taskItem", attrs: { state: "DONE" }, content: [{ type: "text", text: "done" }] }] },
        { type: "paragraph", content: [{ type: "mention", attrs: { id: "acc-1", text: "@Dev" } }] },
        { type: "mediaSingle", content: [{ type: "media", attrs: { type: "file", id: "media-1", alt: "diagram.png" } }] },
      ),
    );
    expect(html).toContain('data-panel="warning"');
    expect(json.content[0]).toMatchObject({ type: "panel", attrs: { kind: "warning" } });
    expect(JSON.stringify(json.content[0])).toContain("careful");
    expect(json.content[1]?.type).toBe("taskList");
    expect(json.content[1]?.content?.[0]?.attrs).toEqual({ checked: true });
    expect(json.content[2]?.content?.[0]?.text).toBe("@Dev");
  });

  it("keeps unknown nodes' content and warns", () => {
    const { html, adfWarnings } = convert(
      doc({ type: "somethingNew", content: [{ type: "paragraph", content: [{ type: "text", text: "kept" }] }] }),
    );
    expect(html).toContain("kept");
    expect(adfWarnings.map((warning) => warning.code)).toContain("adf.node-unknown");
  });

  it("always produces a document that passes descriptionJsonSchema", () => {
    const samples = [
      doc({ type: "paragraph", content: [{ type: "text", text: "plain" }] }),
      doc(
        {
          type: "table",
          content: [
            {
              type: "tableRow",
              content: [
                { type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "h" }] }] },
                { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "c" }] }] },
              ],
            },
          ],
        },
        { type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text", text: "q" }] }] },
        { type: "rule" },
        {
          type: "orderedList",
          content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "one" }] }] }],
        },
        { type: "expand", attrs: { title: "More" }, content: [{ type: "paragraph", content: [{ type: "text", text: "hidden" }] }] },
      ),
      doc({ type: "paragraph", content: [{ type: "text", text: "x".repeat(30_000) }] }),
    ];
    for (const sample of samples) {
      const { json } = convert(sample);
      expect(descriptionJsonSchema.safeParse(json).success, JSON.stringify(json).slice(0, 200)).toBe(true);
    }
  });
});
