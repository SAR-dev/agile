// @vitest-environment jsdom
import { generateHTML, type JSONContent } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { contentExtensions } from "@/components/wiki/editor/content-extensions";
import { isInlineSafe } from "@/lib/attachments/filename";
import { checkContentJson } from "@/lib/editor/validate-content";
import { maxBytesForMimeType, resolveUploadLimits } from "@/lib/images/context";
import { isEmptyDescription } from "@/lib/tickets/description";
import { sanitizeHtml } from "@/lib/wiki/sanitize-html";

const ID = "123e4567-e89b-12d3-a456-426614174000";
const check = (content: unknown[]) => checkContentJson({ type: "doc", content }, { label: "Page" });
const render = (content: JSONContent[]) => sanitizeHtml(generateHTML({ type: "doc", content }, contentExtensions));

describe("audio node validation", () => {
  it("accepts an audio block that references an attachment", () => {
    expect(check([{ type: "audio", attrs: { attachmentId: ID } }])).toBeNull();
  });

  it("rejects a missing, malformed or extra attribute (never a stored URL or markup)", () => {
    for (const attrs of [{}, { attachmentId: "" }, { attachmentId: "nope" }, { attachmentId: ID, src: "https://evil.test/a.mp3" }]) {
      expect(check([{ type: "audio", attrs }])).not.toBeNull();
    }
    expect(check([{ type: "audio" }])).not.toBeNull();
  });

  it("counts an audio block as content, not an empty draft", () => {
    expect(isEmptyDescription({ type: "doc", content: [{ type: "audio", attrs: { attachmentId: ID } }] })).toBe(false);
  });
});

describe("audio node rendering", () => {
  it("renders a player and download link that point at the attachment", () => {
    const html = render([{ type: "audio", attrs: { attachmentId: ID } }]);
    expect(html).toContain(`/api/attachments/${ID}/download`);
    expect(html).toContain("<audio");
    expect(html).toContain("Download audio");
  });

  it("drops an audio element whose source is not an attachment download", () => {
    const html = sanitizeHtml(`<div data-audio="" data-attachment-id="${ID}"><audio src="https://evil.test/a.mp3"></audio></div>`);
    expect(html).not.toContain("evil.test");
    expect(html).not.toContain("<audio");
  });
});

describe("audio files", () => {
  it("are served inline for the common browser-playable containers only", () => {
    for (const mime of ["audio/mpeg", "audio/mp4", "audio/webm", "audio/ogg", "audio/wav"]) expect(isInlineSafe(mime)).toBe(true);
    expect(isInlineSafe("audio/x-ms-wma")).toBe(false);
  });

  it("use their own size limit, not the general one", () => {
    const limits = resolveUploadLimits("ticket", { maxAudioBytes: 5 * 1024 * 1024 });
    expect(maxBytesForMimeType(limits, "audio/webm")).toBe(5 * 1024 * 1024);
    expect(maxBytesForMimeType(limits, "application/pdf")).toBe(25 * 1024 * 1024);
  });
});
