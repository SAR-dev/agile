import { describe, expect, it } from "vitest";
import { adfToHtml } from "@/lib/import/convert/adf";
import { htmlToTiptap } from "@/lib/import/convert/html-to-tiptap";
import { storageToHtml } from "@/lib/import/convert/storage";
import { descriptionJsonSchema } from "@/lib/tickets/description";

/** Seeded PRNG so a failing round is reproducible from the printed seed. */
function rng(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const HOSTILE = [
  "<script>alert(1)</script>",
  '<img src=x onerror="alert(1)">',
  '<a href="javascript:alert(1)">x</a>',
  "&lt;b&gt; &amp; &#0; &#x110000;",
  "🚀 שלום 漢字",
  "x".repeat(3000),
  "<<<>>> <!-- --> <![CDATA[ raw ]]>",
];

const ADF_TYPES = [
  "paragraph",
  "heading",
  "blockquote",
  "bulletList",
  "listItem",
  "codeBlock",
  "table",
  "tableRow",
  "tableHeader",
  "tableCell",
  "panel",
  "mediaSingle",
  "media",
  "mention",
  "emoji",
  "taskList",
  "taskItem",
  "expand",
  "rule",
  "hardBreak",
  "text",
  "unknownThing",
];

function randomAdf(seed: number) {
  const random = rng(seed);
  const pick = <T>(items: readonly T[]): T => items[Math.floor(random() * items.length)] as T;
  const node = (depth: number): unknown => {
    const type = pick(ADF_TYPES);
    if (type === "text") {
      return {
        type: "text",
        text: pick(HOSTILE),
        ...(random() > 0.7 ? { marks: [{ type: pick(["strong", "em", "code", "link", "weird"]) }] } : {}),
      };
    }
    if (type === "hardBreak" || type === "rule" || type === "media" || type === "mention" || type === "emoji") return { type };
    return {
      type,
      ...(type === "heading" ? { attrs: { level: Math.floor(random() * 8) } } : {}),
      ...(type === "expand" ? { attrs: { title: pick(HOSTILE) } } : {}),
      content: depth > 4 ? [] : Array.from({ length: Math.floor(random() * 4) }, () => node(depth + 1)),
    };
  };
  return { version: 1, type: "doc", content: Array.from({ length: 1 + Math.floor(random() * 5) }, () => node(0)) };
}

function randomStorage(seed: number) {
  const random = rng(seed);
  const tokens = [
    "<p>text</p>",
    "<h2>heading</h2>",
    "<ul><li>item</li></ul>",
    '<ac:structured-macro ac:name="code"><ac:plain-text-body><![CDATA[select 1]]></ac:plain-text-body></ac:structured-macro>',
    '<ac:image><ri:attachment ri:filename="a.png" /></ac:image>',
    '<ac:link><ri:page ri:content-title="Other" /></ac:link>',
    "<ac:task-list><ac:task><ac:task-status>complete</ac:task-status><ac:task-body>x</ac:task-body></ac:task></ac:task-list>",
    '<ac:structured-macro ac:name="toc" />',
    "<table><tr><td>c</td></tr></table>",
    ...HOSTILE,
  ];
  return Array.from({ length: 1 + Math.floor(random() * 8) }, () => tokens[Math.floor(random() * tokens.length)]).join("");
}

function assertSafe(html: string, seed: number) {
  const { json } = htmlToTiptap(html);
  const parsed = descriptionJsonSchema.safeParse(json);
  expect(parsed.success, `seed ${seed}: ${JSON.stringify(json).slice(0, 300)}`).toBe(true);
  for (const mark of json.content.flatMap(function walk(node): { type: string; attrs?: Record<string, unknown> }[] {
    return [...(node.marks ?? []), ...(node.content ?? []).flatMap(walk)];
  })) {
    if (mark.type === "link") expect(String(mark.attrs?.href), `seed ${seed}`).not.toMatch(/^javascript:/i);
  }
  for (const node of JSON.stringify(json).match(/"type":"image","attrs":\{[^}]*\}/g) ?? []) {
    expect(node, `seed ${seed}`).toContain("/api/attachments/");
  }
}

describe("converter fuzz", () => {
  it("ADF never throws and always yields a valid, safe document", () => {
    for (let seed = 1; seed <= 300; seed += 1) {
      const { html } = adfToHtml(randomAdf(seed));
      assertSafe(html, seed);
    }
  });

  it("storage format never throws and always yields a valid, safe document", () => {
    for (let seed = 1; seed <= 300; seed += 1) {
      const { html } = storageToHtml(randomStorage(seed));
      assertSafe(html, seed);
    }
  });

  it("arbitrary HTML never throws", () => {
    const random = rng(99);
    const tags = [
      "p",
      "div",
      "ul",
      "li",
      "table",
      "tr",
      "td",
      "strong",
      "em",
      "a",
      "pre",
      "code",
      "blockquote",
      "ac:image",
      "ri:attachment",
    ];
    for (let round = 0; round < 300; round += 1) {
      const pieces: string[] = [];
      for (let index = 0; index < 20; index += 1) {
        const tag = tags[Math.floor(random() * tags.length)];
        const roll = random();
        if (roll < 0.4) pieces.push(`<${tag}>`);
        else if (roll < 0.7) pieces.push(`</${tag}>`);
        else if (roll < 0.8) pieces.push(`<${tag} href="javascript:x" onclick="y">`);
        else pieces.push(HOSTILE[Math.floor(random() * HOSTILE.length)] ?? "");
      }
      assertSafe(pieces.join(""), round);
    }
  });
});
