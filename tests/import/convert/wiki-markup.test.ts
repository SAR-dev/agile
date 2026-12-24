import { describe, expect, it } from "vitest";
import { htmlToTiptap } from "@/lib/import/convert/html-to-tiptap";
import { wikiMarkupToHtml } from "@/lib/import/convert/wiki-markup";
import { descriptionJsonSchema } from "@/lib/tickets/description";

function convert(markup: string) {
  const { html, warnings: wikiWarnings } = wikiMarkupToHtml(markup);
  return { html, wikiWarnings, ...htmlToTiptap(html) };
}

describe("Jira wiki markup", () => {
  it("maps headings, paragraphs and inline marks", () => {
    const { html, json } = convert("h2. Plan\n\nThis is *bold* and _italic_ and {{code}} and +under+ and -gone-.");
    expect(html).toContain("<h2>Plan</h2>");
    const marked = (json.content[1]?.content ?? []).filter((node) => node.marks?.length).map((node) => [node.text, node.marks?.[0]?.type]);
    expect(marked).toEqual([
      ["bold", "bold"],
      ["italic", "italic"],
      ["code", "code"],
      ["under", "underline"],
      ["gone", "strike"],
    ]);
  });

  it("maps nested lists", () => {
    const { json } = convert("* one\n** nested\n* two\n# first ordered");
    expect(json.content[0]).toMatchObject({ type: "bulletList" });
    const first = json.content[0]?.content?.[0];
    expect(first?.content?.some((node) => node.type === "bulletList")).toBe(true);
    expect(json.content[1]).toMatchObject({ type: "orderedList" });
  });

  it("maps tables with header rows", () => {
    const { json } = convert("||Name||Value||\n|owner|team-a|");
    const table = json.content[0];
    expect(table?.type).toBe("table");
    expect(table?.content?.[0]?.content?.map((cell) => cell.type)).toEqual(["tableHeader", "tableHeader"]);
    expect(table?.content?.[1]?.content?.map((cell) => cell.type)).toEqual(["tableCell", "tableCell"]);
  });

  it("maps links, ticket keys and attachments", () => {
    const { json } = convert("[docs|https://example.test] see ENG-42 !diagram.png!");
    const paragraph = json.content[0];
    const link = paragraph?.content?.find((node) => node.marks?.[0]?.type === "link");
    expect(link?.marks?.[0]?.attrs).toEqual({ href: "https://example.test" });
    const text = JSON.stringify(paragraph);
    expect(text).toContain("/tickets/ENG-42");
  });

  it("maps block macros", () => {
    const { html } = convert("{code:language=sql}\nselect 1;\n{code}\n{info:title=Heads up}\nRead this\n{info}");
    expect(html).toContain('<pre><code class="language-sql">select 1;');
    expect(html).toContain("<strong>Heads up</strong>");
  });

  it("reports unknown macros and always produces valid TipTap", () => {
    const { wikiWarnings, json } = convert("{mystery}\nbody\n{mystery}\n\nh1. Title");
    expect(wikiWarnings.map((warning) => warning.code)).toContain("macro.unknown");
    expect(descriptionJsonSchema.safeParse(json).success).toBe(true);
  });

  it("keeps hostile markup inert", () => {
    const { json } = convert("<script>alert(1)</script> [x|javascript:alert(1)] <img src=x onerror=alert(1)>");
    // Dangerous input may survive as inert text, but never as a link or image.
    const marks = JSON.stringify(json).match(/"marks":\[[^\]]*\]/g) ?? [];
    expect(marks.join(" ")).not.toContain("javascript:");
    const dangerousNodes = JSON.stringify(json).match(/"type":"(image|link)"/g) ?? [];
    expect(dangerousNodes).toEqual([]);
    expect(descriptionJsonSchema.safeParse(json).success).toBe(true);
  });
});
