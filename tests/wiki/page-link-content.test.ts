import { describe, expect, it } from "vitest";
import { checkCommentJson } from "@/lib/comments/rich-text";
import { type EditorJson } from "@/lib/editor/validate-content";
import { pageLinkIdsFromJson, textFromJson } from "@/lib/wiki/content";
import { jsonToPlainText } from "@/lib/wiki/content-text";
import { mergeWikiDocs } from "@/lib/wiki/merge";
import type { PageLinkTarget } from "@/lib/wiki/page-links";
import { pageLinkRenderMap, renderWikiHtml } from "@/lib/wiki/render-html";
import { wikiContentJsonSchema } from "@/lib/wiki/schemas";

const PAGE = "5f0c6f0e-8a4a-4d3e-9c1b-2f7a9d8e4b10";
const OTHER = "9a1b2c3d-4e5f-4a6b-8c7d-0e1f2a3b4c5d";
const FOREIGN = "11111111-2222-4333-8444-555555555555";

const pageLink = (pageId: string) => ({ type: "pageLink", attrs: { pageId } });
const doc = (...content: EditorJson[]): EditorJson => ({ type: "doc", content: [{ type: "paragraph", content }, { type: "paragraph" }] });

describe("pageLink in content helpers", () => {
  it("collects target ids in order, deduplicated, skipping malformed ones", () => {
    const json = {
      type: "doc",
      content: [
        { type: "paragraph", content: [pageLink(PAGE), { type: "text", text: " and " }, pageLink(OTHER)] },
        { type: "panel", attrs: { kind: "info" }, content: [{ type: "paragraph", content: [pageLink(PAGE)] }] },
        { type: "paragraph", content: [pageLink("not-a-uuid"), { type: "pageLink", attrs: {} }] },
      ],
    };
    expect(pageLinkIdsFromJson(json)).toEqual([PAGE, OTHER]);
  });

  it("indexes no text for a link in either extractor", () => {
    const json = doc({ type: "text", text: "Before" }, pageLink(PAGE), { type: "text", text: "After" });
    expect(textFromJson(json)).toBe("BeforeAfter");
    expect(jsonToPlainText(json as Record<string, unknown>)).toBe("BeforeAfter");
  });
});

describe("pageLink validation", () => {
  it("accepts a well-formed link in wiki content", () => {
    expect(wikiContentJsonSchema.safeParse(doc(pageLink(PAGE))).success).toBe(true);
  });

  it("rejects extra attributes and non-UUID ids", () => {
    expect(wikiContentJsonSchema.safeParse(doc({ type: "pageLink", attrs: { pageId: PAGE, title: "Leak" } })).success).toBe(false);
    expect(wikiContentJsonSchema.safeParse(doc(pageLink("../../etc/passwd"))).success).toBe(false);
    expect(wikiContentJsonSchema.safeParse(doc({ type: "pageLink" })).success).toBe(false);
  });

  it("is rejected in comments, which never get page links", () => {
    expect(checkCommentJson(doc(pageLink(PAGE)))).toMatch(/unsupported/);
  });
});

describe("pageLink rendering", () => {
  const targets = new Map<string, PageLinkTarget>([
    [PAGE, { pageId: PAGE, state: "ok", title: "Engineering home", spaceKey: "ENG", archived: false }],
    [OTHER, { pageId: OTHER, state: "restricted" }],
    [FOREIGN, { pageId: FOREIGN, state: "missing" }],
  ]);

  it("resolves readable pages to a titled link and hides the rest", () => {
    const html = renderWikiHtml(
      doc(pageLink(PAGE), { type: "text", text: " " }, pageLink(OTHER), { type: "text", text: " " }, pageLink(FOREIGN)),
      {
        pageLinks: pageLinkRenderMap(targets, {
          workspaceSlug: "acme",
          labels: {
            restricted: "Restricted page",
            deleted: "Deleted page",
            missing: "Page not found",
            archived: (title) => `${title} (archived)`,
          },
        }),
      },
    );
    expect(html).toContain('href="/w/acme/wiki/ENG/' + PAGE + '"');
    expect(html).toContain("Engineering home");
    expect(html).toContain("Restricted page");
    expect(html).not.toContain('href="/w/acme/wiki/ENG/' + OTHER + '"');
    expect(html).toContain("Page not found");
  });

  it("marks an archived target in the label", () => {
    const html = renderWikiHtml(doc(pageLink(PAGE)), {
      pageLinks: new Map([[PAGE, { label: "Old page (archived)", state: "archived" as const }]]),
    });
    expect(html).toContain("Old page (archived)");
    expect(html).toContain('data-state="archived"');
  });

  it("keeps a hostile label as text and drops a non-wiki href", () => {
    const html = renderWikiHtml(doc(pageLink(PAGE)), {
      pageLinks: new Map([[PAGE, { label: "<img src=x onerror=alert(1)>", state: "ok" as const, href: "javascript:alert(1)" }]]),
    });
    expect(html).not.toContain("<img");
    expect(html).not.toContain("javascript:");
    expect(html).toContain("&lt;img");
  });

  it("unwraps a link whose stored id is not a UUID", () => {
    const html = renderWikiHtml(doc(pageLink("not-a-uuid")));
    expect(html).not.toContain("data-page-link");
    expect(html).not.toContain("data-page-id");
  });
});

describe("pageLink through a three-way merge", () => {
  it("keeps the link when both sides edit around it", () => {
    const base = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Intro" }] },
        { type: "paragraph", content: [pageLink(PAGE)] },
        { type: "paragraph", content: [{ type: "text", text: "Outro" }] },
      ],
    };
    const current = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Intro edited by them" }] },
        { type: "paragraph", content: [pageLink(PAGE)] },
        { type: "paragraph", content: [{ type: "text", text: "Outro" }] },
      ],
    };
    const yours = {
      type: "doc",
      content: [
        { type: "paragraph", content: [{ type: "text", text: "Intro" }] },
        { type: "paragraph", content: [pageLink(PAGE)] },
        { type: "paragraph", content: [{ type: "text", text: "Outro edited by me" }] },
      ],
    };
    const merged = mergeWikiDocs(base, current, yours);
    expect(merged.conflictBlocks).toBe(0);
    expect(pageLinkIdsFromJson(merged.doc)).toEqual([PAGE]);
  });
});

describe("round trip of every node type", () => {
  const fullDoc = {
    type: "doc",
    content: [
      { type: "heading", attrs: { level: 2 }, content: [{ type: "text", text: "Heading" }] },
      { type: "paragraph", content: [{ type: "text", text: "Body" }, pageLink(PAGE)] },
      { type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text", text: "Quote" }] }] },
      { type: "codeBlock", content: [{ type: "text", text: "const x = 1;" }] },
      {
        type: "bulletList",
        content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "Bullet" }] }] }],
      },
      { type: "orderedList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "One" }] }] }] },
      {
        type: "taskList",
        content: [
          { type: "taskItem", attrs: { checked: false }, content: [{ type: "paragraph", content: [{ type: "text", text: "Todo" }] }] },
        ],
      },
      { type: "horizontalRule" },
      {
        type: "table",
        content: [
          {
            type: "tableRow",
            content: [
              { type: "tableHeader", content: [{ type: "paragraph", content: [{ type: "text", text: "H" }] }] },
              { type: "tableCell", content: [{ type: "paragraph", content: [{ type: "text", text: "C" }] }] },
            ],
          },
        ],
      },
      { type: "image", attrs: { src: "/api/attachments/33333333-4444-4555-8666-777777777777/download", alt: "img" } },
      { type: "panel", attrs: { kind: "info" }, content: [{ type: "paragraph", content: [{ type: "text", text: "Panel" }] }] },
      { type: "issue", attrs: { projectKey: "ENG", number: 1, title: "Chip", status: "todo" } },
      { type: "linkEmbed", attrs: { url: "https://example.com/page", title: "Embed" } },
      { type: "mention", attrs: { userId: "44444444-5555-4666-8777-888888888888", name: "Ana" } },
      { type: "collapsible", attrs: { title: "Section" }, content: [{ type: "paragraph", content: [{ type: "text", text: "Inside" }] }] },
      { type: "tocMacro" },
      { type: "childPagesMacro" },
      {
        type: "paragraph",
        content: [
          { type: "text", marks: [{ type: "bold" }], text: "Bold" },
          { type: "text", marks: [{ type: "highlight", attrs: { color: "#ff0" } }], text: "Mark" },
        ],
      },
    ],
  };

  it("validates and renders with the same node set as the editor", () => {
    expect(wikiContentJsonSchema.safeParse(fullDoc).success).toBe(true);
    const html = renderWikiHtml(fullDoc, { pageLinks: new Map([[PAGE, { label: "Target", state: "ok" as const }]]) });
    expect(html).toContain("Heading");
    expect(html).toContain("Target");
    expect(html).toContain("data-issue");
    expect(html).toContain("data-panel");
    expect(html).toContain("data-link-embed");
    expect(html).toContain("<table");
  });
});
