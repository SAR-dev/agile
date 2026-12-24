import { describe, expect, it } from "vitest";
import { htmlToTiptap, MAX_NODES } from "@/lib/import/convert/html-to-tiptap";
import { descriptionJsonSchema } from "@/lib/tickets/description";

const IMAGE = "/api/attachments/00000000-0000-4000-8000-000000000071/download";

describe("html to TipTap", () => {
  it("maps paragraphs, marks, links and headings", () => {
    const { json } = htmlToTiptap(
      '<h1>Title</h1><p>Hello <strong>bold</strong> <em>italic</em> <code>code</code> <a href="https://example.test">link</a></p>',
    );
    expect(json.content[0]).toMatchObject({ type: "heading", attrs: { level: 1 } });
    const paragraph = json.content[1];
    expect(paragraph?.type).toBe("paragraph");
    expect(paragraph?.content?.map((node) => node.marks?.[0]?.type ?? "text")).toEqual([
      "text",
      "bold",
      "text",
      "italic",
      "text",
      "code",
      "text",
      "link",
    ]);
  });

  it("maps lists, task lists, tables and code blocks", () => {
    const { json } = htmlToTiptap(
      '<ul><li>one</li></ul><ol><li>first</li></ol><ul data-task-list><li data-checked="true"><p>done</p></li></ul><table><tr><th>H</th><td>C</td></tr></table><pre><code class="language-sql">select 1;</code></pre>',
    );
    expect(json.content.map((node) => node.type)).toEqual(["bulletList", "orderedList", "taskList", "table", "codeBlock"]);
    expect(json.content[2]?.content?.[0]).toMatchObject({ type: "taskItem", attrs: { checked: true } });
    expect(json.content[3]?.content?.[0]?.content?.map((cell) => cell.type)).toEqual(["tableHeader", "tableCell"]);
    expect(json.content[4]).toMatchObject({ attrs: { language: "sql" }, content: [{ text: "select 1;" }] });
  });

  it("maps panels and falls back to info for unknown kinds", () => {
    const { json, warnings } = htmlToTiptap(
      '<div data-panel="success" class="wiki-panel"><p>done</p></div><div data-panel="bogus"><p>careful</p></div><div><p>plain</p></div>',
    );
    expect(json.content[0]).toMatchObject({ type: "panel", attrs: { kind: "success" } });
    expect(json.content[1]).toMatchObject({ type: "panel", attrs: { kind: "info" } });
    expect(json.content[2]?.type).toBe("paragraph");
    expect(warnings.map((warning) => warning.code)).toContain("panel.kind");
    expect(descriptionJsonSchema.safeParse(json).success).toBe(true);
  });

  it("keeps attachment images and drops images without a servable source", () => {
    const kept = htmlToTiptap(`<p><img src="${IMAGE}"></p>`);
    expect(kept.json.content[0]?.content?.[0]?.type).toBe("image");
    const dropped = htmlToTiptap('<p><img src="https://evil.test/x.png"></p>');
    expect(dropped.json.content).toHaveLength(0);
    expect(dropped.warnings.map((warning) => warning.code)).toContain("image.unresolved");
  });

  it("keeps unsafe links as text", () => {
    const { json, warnings } = htmlToTiptap('<p><a href="javascript:alert(1)">click</a></p>');
    expect(JSON.stringify(json)).not.toContain("javascript:");
    expect(json.content[0]?.content?.[0]).toMatchObject({ text: "click" });
    expect(warnings.map((warning) => warning.code)).toContain("link.unsafe");
  });

  it("never emits script or event handlers", () => {
    const { json } = htmlToTiptap('<p onclick="x()">ok<script>alert(1)</script><img src="x" onerror="y()"></p>');
    const serialised = JSON.stringify(json);
    expect(serialised).not.toContain("script");
    expect(serialised).not.toContain("onclick");
    expect(serialised).not.toContain("onerror");
  });

  it("truncates oversized content with a warning", () => {
    const huge = `<p>${Array.from({ length: MAX_NODES + 50 }, (_, index) => `<strong>w${index}</strong>`).join(" ")}</p>`;
    const { json, warnings, truncated } = htmlToTiptap(huge);
    expect(truncated).toBe(true);
    expect(warnings.map((warning) => warning.code)).toContain("content.truncated");
    expect(descriptionJsonSchema.safeParse(json).success).toBe(true);
  });

  it("always produces valid documents for the sample corpus", () => {
    const corpus = [
      "<p>plain</p>",
      "<blockquote><p>quote</p></blockquote>",
      "<hr>",
      "<h6>deep</h6>",
      "<table><tbody><tr><td><p>a</p></td></tr></tbody></table>",
      '<p><a href="mailto:a@b.test">mail</a></p>',
      "<p>unclosed <em>emphasis",
    ];
    for (const html of corpus) {
      const { json } = htmlToTiptap(html);
      expect(descriptionJsonSchema.safeParse(json).success, html).toBe(true);
    }
  });
});
