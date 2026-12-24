import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { htmlToTiptap } from "@/lib/import/convert/html-to-tiptap";
import { storageToHtml } from "@/lib/import/convert/storage";
import { descriptionJsonSchema } from "@/lib/tickets/description";

const DIR = path.resolve("tests/import/fixtures/demo/small");

async function pages(): Promise<{ id: string; bodyStorage: string }[]> {
  return JSON.parse(await readFile(path.join(DIR, "confluence/pages.json"), "utf8"));
}

describe("Confluence storage conversion", () => {
  it("converts the storage constructs used by the demo pages", () => {
    const { html } = storageToHtml(
      "<p>Intro with <strong>bold</strong></p>" +
        '<ac:structured-macro ac:name="code"><ac:plain-text-body><![CDATA[select 1;]]></ac:plain-text-body></ac:structured-macro>' +
        '<p><ac:image><ri:attachment ri:filename="diagram.png" /></ac:image></p>' +
        '<ac:structured-macro ac:name="toc" />',
    );
    expect(html).toContain("<strong>bold</strong>");
    expect(html).toContain("<pre><code");
    expect(html).toContain("data-confluence-attachment");
    expect(html).toContain("[macro: toc]");
  });

  it("reports dynamic and unknown macros instead of dropping them silently", () => {
    const { warnings } = storageToHtml('<ac:structured-macro ac:name="toc" /><ac:structured-macro ac:name="mystery" />');
    expect(warnings.map((warning) => warning.code)).toEqual(expect.arrayContaining(["macro.dynamic", "macro.unknown"]));
  });

  it("keeps task lists, links and emoticons", () => {
    const { html } = storageToHtml(
      "<ac:task-list><ac:task><ac:task-status>complete</ac:task-status><ac:task-body>done</ac:task-body></ac:task></ac:task-list>" +
        '<p><ac:link><ri:page ri:content-title="Other page" /></ac:link><ac:emoticon ac:emoji-fallback=":)" /></p>',
    );
    expect(html).toContain('data-checked="true"');
    expect(html).toContain("Other page");
    expect(html).toContain(":)");
  });

  it("produces valid TipTap for every demo page body", async () => {
    for (const page of await pages()) {
      const { html } = storageToHtml(page.bodyStorage);
      const { json } = htmlToTiptap(html);
      expect(descriptionJsonSchema.safeParse(json).success, page.id).toBe(true);
    }
  });
});
