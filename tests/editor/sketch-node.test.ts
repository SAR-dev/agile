// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { attachmentDownloadUrl } from "@/lib/attachments/urls";
import { checkCommentJson } from "@/lib/comments/rich-text";
import { isSvgText, MAX_SKETCH_SVG_CHARS, SKETCH_ASSET_PATH, SKETCH_FILE_NAME, sketchFile, sketchLangCode } from "@/lib/editor/sketch";
import { checkContentJson } from "@/lib/editor/validate-content";
import { isEmptyDescription } from "@/lib/tickets/description";
import { renderWikiHtml } from "@/lib/wiki/render-html";

const VALID_ID = "123e4567-e89b-12d3-a456-426614174000";

function docWithSketch(attrs?: Record<string, unknown>) {
  return { type: "doc", content: [attrs ? { type: "sketch", attrs } : { type: "sketch" }] };
}

describe("sketch node validation", () => {
  it("accepts a sketch referencing an attachment id with an optional caption", () => {
    expect(checkContentJson(docWithSketch({ attachmentId: VALID_ID }), { label: "Page" })).toBeNull();
    expect(checkContentJson(docWithSketch({ attachmentId: VALID_ID, caption: "Release flow" }), { label: "Page" })).toBeNull();
    expect(checkContentJson(docWithSketch({ attachmentId: VALID_ID, caption: null }), { label: "Description" })).toBeNull();
  });

  it("rejects sketches without a valid attachment id, including the transient placeholder", () => {
    for (const attrs of [
      {},
      { attachmentId: "" },
      { attachmentId: "not-a-uuid" },
      { attachmentId: 42 },
      { attachmentId: VALID_ID.slice(1) },
      { caption: "x" },
    ]) {
      expect(checkContentJson(docWithSketch(attrs), { label: "Page" })).not.toBeNull();
    }
    expect(checkContentJson(docWithSketch(), { label: "Page" })).not.toBeNull();
  });

  it("rejects extra attrs: the scene or any SVG must never be stored in the document", () => {
    for (const attrs of [
      { attachmentId: VALID_ID, scene: { elements: [] } },
      { attachmentId: VALID_ID, svg: "<svg onload=alert(1)>" },
      { attachmentId: VALID_ID, src: "https://evil.test/x.svg" },
    ]) {
      expect(checkContentJson(docWithSketch(attrs), { label: "Page" })).not.toBeNull();
    }
  });

  it("rejects overlong captions", () => {
    expect(checkContentJson(docWithSketch({ attachmentId: VALID_ID, caption: "x".repeat(256) }), { label: "Page" })).not.toBeNull();
  });

  it("keeps sketches out of comments (comment subset is unchanged)", () => {
    expect(checkCommentJson(docWithSketch({ attachmentId: VALID_ID }))).not.toBeNull();
  });

  it("counts as content for an otherwise empty description", () => {
    expect(isEmptyDescription({ type: "doc", content: [{ type: "paragraph" }] })).toBe(true);
    expect(isEmptyDescription(docWithSketch({ attachmentId: VALID_ID }))).toBe(false);
  });
});

describe("sketch helpers", () => {
  it("maps app locales to Excalidraw language codes, defaulting to English", () => {
    expect(sketchLangCode("en")).toBe("en");
    expect(sketchLangCode("ja")).toBe("ja-JP");
    expect(sketchLangCode("fr")).toBe("en");
  });

  it("recognises standalone SVG text only", () => {
    expect(isSvgText('<svg xmlns="http://www.w3.org/2000/svg"></svg>')).toBe(true);
    expect(isSvgText('<?xml version="1.0"?>\n<!DOCTYPE svg>\n<svg></svg>')).toBe(true);
    expect(isSvgText("  <svg>")).toBe(true);
    expect(isSvgText("<html><svg></svg></html>")).toBe(false);
    expect(isSvgText("PNG")).toBe(false);
    expect(isSvgText("")).toBe(false);
  });

  it("wraps exported text in an SVG upload file", async () => {
    const file = sketchFile("<svg></svg>");
    expect(file.name).toBe(SKETCH_FILE_NAME);
    expect(file.type).toBe("image/svg+xml");
    expect(await file.text()).toBe("<svg></svg>");
  });

  it("keeps the asset path absolute and the load limit at the default upload size", () => {
    expect(SKETCH_ASSET_PATH).toMatch(/^\/.+\/$/);
    expect(MAX_SKETCH_SVG_CHARS).toBe(25 * 1024 * 1024);
  });
});

describe("published sketch", () => {
  it("renders only the attachment image and the caption, with no wrapper or SVG markup", () => {
    const html = renderWikiHtml(docWithSketch({ attachmentId: VALID_ID, caption: "Release flow" }));
    expect(html).toContain(`src="${attachmentDownloadUrl(VALID_ID)}"`);
    expect(html).toContain("Release flow");
    expect(html).not.toContain("data-sketch");
    expect(html).not.toContain("<svg");
    expect(html).not.toContain("<script");
  });

  it("renders no image for a placeholder without an attachment", () => {
    const html = renderWikiHtml(docWithSketch({ attachmentId: "", caption: "" }));
    expect(html).not.toContain("<img");
  });
});
