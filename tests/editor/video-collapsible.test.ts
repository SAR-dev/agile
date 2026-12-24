// @vitest-environment jsdom
import { generateHTML, generateJSON, type JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { contentExtensions } from "@/components/wiki/editor/content-extensions";
import { isInlineSafe } from "@/lib/attachments/filename";
import { checkContentJson, MAX_COLLAPSIBLE_TITLE } from "@/lib/editor/validate-content";
import { isEmptyDescription } from "@/lib/tickets/description";
import { jsonToPlainText } from "@/lib/wiki/content-text";
import { sanitizeHtml } from "@/lib/wiki/sanitize-html";

const ID = "123e4567-e89b-12d3-a456-426614174000";
const check = (content: unknown[]) => checkContentJson({ type: "doc", content }, { label: "Page" });
const render = (content: JSONContent[]) => sanitizeHtml(generateHTML({ type: "doc", content }, contentExtensions));

describe("video node validation", () => {
  it("accepts a video that references an attachment", () => {
    expect(check([{ type: "video", attrs: { attachmentId: ID } }])).toBeNull();
  });

  it("rejects a missing, malformed or extra attribute (never a stored URL or markup)", () => {
    for (const attrs of [
      {},
      { attachmentId: "" },
      { attachmentId: "nope" },
      { attachmentId: 7 },
      { attachmentId: ID, src: "https://evil.test/a.mp4" },
    ]) {
      expect(check([{ type: "video", attrs }])).not.toBeNull();
    }
    expect(check([{ type: "video" }])).not.toBeNull();
  });
});

describe("collapsible node validation", () => {
  const section = (attrs: Record<string, unknown> | undefined) => ({
    type: "collapsible",
    ...(attrs ? { attrs } : {}),
    content: [{ type: "paragraph" }],
  });

  it("accepts a titled or untitled section holding blocks", () => {
    expect(check([section({ title: "Rollout notes" })])).toBeNull();
    expect(check([section({ title: "" })])).toBeNull();
    expect(check([section(undefined)])).toBeNull();
  });

  it("rejects stored open state, other attributes, and bad or oversized titles", () => {
    expect(check([section({ title: "x", open: true })])).not.toBeNull();
    expect(check([section({ title: 5 })])).not.toBeNull();
    expect(check([section({ title: "x".repeat(MAX_COLLAPSIBLE_TITLE + 1) })])).not.toBeNull();
    expect(check([section({ title: "x".repeat(MAX_COLLAPSIBLE_TITLE) })])).toBeNull();
  });
});

describe("published rendering", () => {
  it("renders a video as a native player pointed at the attachment, with a download link", () => {
    const html = render([{ type: "video", attrs: { attachmentId: ID } }]);
    expect(html).toContain('class="wiki-video"');
    expect(html).toContain(
      `<video src="/api/attachments/${ID}/download" controls="" preload="metadata" playsinline="" class="wiki-video-player"></video>`,
    );
    expect(html).toContain(`href="/api/attachments/${ID}/download?download=1"`);
  });

  it("renders a collapsible as a closed details element holding its blocks", () => {
    const html = render([
      {
        type: "collapsible",
        attrs: { title: "Rollout notes" },
        content: [
          { type: "paragraph", content: [{ type: "text", text: "Hidden text" }] },
          { type: "codeBlock", attrs: { language: "ts" }, content: [{ type: "text", text: "const a = 1;" }] },
        ],
      },
    ]);
    expect(html).toContain('<details class="wiki-collapsible" data-collapsible="">');
    expect(html).toContain("<summary>Rollout notes</summary>");
    expect(html).toContain('<div class="wiki-collapsible-body"><p>Hidden text</p>');
    expect(html).toContain("const a = 1;");
    expect(html).not.toMatch(/<details[^>]*\sopen/);
  });

  it("round-trips both blocks through HTML without losing attributes or content", () => {
    const doc: JSONContent = {
      type: "doc",
      content: [
        {
          type: "collapsible",
          attrs: { title: "Notes" },
          content: [
            { type: "paragraph", content: [{ type: "text", text: "Inside" }] },
            { type: "video", attrs: { attachmentId: ID } },
          ],
        },
      ],
    };
    const roundTripped = generateJSON(generateHTML(doc, contentExtensions), contentExtensions);
    expect(roundTripped.content?.[0]?.attrs).toEqual({ title: "Notes" });
    expect(roundTripped.content?.[0]?.content?.[1]).toEqual({ type: "video", attrs: { attachmentId: ID } });
  });
});

describe("sanitizer", () => {
  it("drops the open attribute and anything else on a collapsible", () => {
    const html = sanitizeHtml(
      '<details open class="x" onclick="alert(1)" data-collapsible><summary onclick="alert(1)">T</summary><div class="wiki-collapsible-body" style="position:fixed"><p>b</p></div></details>',
    );
    expect(html).toBe(
      '<details class="wiki-collapsible" data-collapsible=""><summary>T</summary><div class="wiki-collapsible-body"><p>b</p></div></details>',
    );
  });

  it("unwraps a details element the editor did not produce and a body div outside one", () => {
    expect(sanitizeHtml("<details open><summary>T</summary><p>b</p></details>")).not.toContain("<details");
    expect(sanitizeHtml('<div class="wiki-collapsible-body"><p>b</p></div>')).not.toContain("wiki-collapsible-body");
  });

  it("keeps a player only when it points at an attachment download", () => {
    const ok = sanitizeHtml(
      `<div data-video data-attachment-id="${ID}" class="x"><video src="/api/attachments/${ID}/download" controls autoplay loop poster="/x.png" onerror="alert(1)"><source src="https://evil.test/a.mp4"><track src="/t.vtt"></video></div>`,
    );
    expect(ok).toContain(
      `<video src="/api/attachments/${ID}/download" controls="" preload="metadata" playsinline="" class="wiki-video-player"></video>`,
    );
    for (const bad of ["autoplay", "loop", "poster", "onerror", "<source", "<track"]) expect(ok).not.toContain(bad);

    for (const src of [
      "https://evil.test/a.mp4",
      "//evil.test/a.mp4",
      "/other/path.mp4",
      `/api/attachments/${ID}/download?x=1`,
      "javascript:alert(1)",
    ]) {
      expect(sanitizeHtml(`<div data-video data-attachment-id="${ID}"><video src="${src}"></video></div>`)).not.toContain("<video");
    }
    expect(sanitizeHtml('<p>x</p><video src="/api/attachments/123e4567-e89b-12d3-a456-426614174000/download" controls></video>')).toContain(
      "<video",
    );
  });

  it("unwraps a video wrapper whose attachment id is malformed", () => {
    const html = sanitizeHtml(
      '<div data-video data-attachment-id="x&quot; onmouseover=&quot;alert(1)"><a href="/api/attachments/x/download">d</a></div>',
    );
    expect(html).not.toContain("data-video");
    expect(html).not.toContain("onmouseover");
  });
});

describe("what a video or section means elsewhere", () => {
  it("serves playable video containers inline and keeps other types as downloads", () => {
    for (const type of ["video/mp4", "video/webm", "video/ogg", "video/quicktime", "image/png"]) expect(isInlineSafe(type)).toBe(true);
    for (const type of ["video/x-msvideo", "video/x-matroska", "image/svg+xml", "text/html", "application/pdf"])
      expect(isInlineSafe(type)).toBe(false);
  });

  it("does not treat a description holding only a video or a titled section as empty", () => {
    expect(isEmptyDescription({ type: "doc", content: [{ type: "video", attrs: { attachmentId: ID } }] })).toBe(false);
    expect(
      isEmptyDescription({ type: "doc", content: [{ type: "collapsible", attrs: { title: "Notes" }, content: [{ type: "paragraph" }] }] }),
    ).toBe(false);
    expect(
      isEmptyDescription({ type: "doc", content: [{ type: "collapsible", attrs: { title: " " }, content: [{ type: "paragraph" }] }] }),
    ).toBe(true);
  });

  it("keeps a section's title and body in the plain text used for diffs", () => {
    const text = jsonToPlainText({
      type: "doc",
      content: [
        {
          type: "collapsible",
          attrs: { title: "Notes" },
          content: [
            {
              type: "bulletList",
              content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "one" }] }] }],
            },
          ],
        },
      ],
    });
    expect(text).toBe("Notes\n- one");
  });
});
