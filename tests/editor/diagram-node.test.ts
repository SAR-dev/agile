import { describe, expect, it } from "vitest";
import { attachmentDownloadUrl, attachmentIdFromDownloadUrl } from "@/lib/attachments/urls";
import { checkCommentJson } from "@/lib/comments/rich-text";
import {
  embedUrlFor,
  exportMessage,
  isDiagramsOrigin,
  loadMessage,
  originOf,
  parseDiagramMessage,
  pngBytesFromDataUrl,
  saveMessage,
  validateDiagramExport,
} from "@/lib/editor/diagram-protocol";
import { checkContentJson } from "@/lib/editor/validate-content";

const VALID_ID = "123e4567-e89b-12d3-a456-426614174000";

function docWithDiagram(attrs: Record<string, unknown>) {
  return { type: "doc", content: [{ type: "diagram", attrs }] };
}

describe("diagram node validation", () => {
  it("accepts a diagram referencing an attachment id with an optional caption", () => {
    expect(checkContentJson(docWithDiagram({ attachmentId: VALID_ID }), { label: "Page" })).toBeNull();
    expect(checkContentJson(docWithDiagram({ attachmentId: VALID_ID, caption: "Checkout flow" }), { label: "Page" })).toBeNull();
    expect(checkContentJson(docWithDiagram({ attachmentId: VALID_ID, caption: null }), { label: "Description" })).toBeNull();
  });

  it("rejects diagrams without a valid attachment id", () => {
    for (const attrs of [
      {},
      { attachmentId: "" },
      { attachmentId: "not-a-uuid" },
      { attachmentId: 42 },
      { attachmentId: VALID_ID.slice(1) },
      { caption: "x" },
    ]) {
      expect(checkContentJson(docWithDiagram(attrs), { label: "Page" })).not.toBeNull();
    }
    // No attrs at all is also rejected.
    expect(checkContentJson({ type: "doc", content: [{ type: "diagram" }] }, { label: "Page" })).not.toBeNull();
  });

  it("rejects extra attrs (raw XML/markup must never be stored in the document)", () => {
    for (const attrs of [
      { attachmentId: VALID_ID, xml: "<mxfile/>" },
      { attachmentId: VALID_ID, src: "https://evil.test/x.svg" },
      { attachmentId: VALID_ID, html: "<svg onload=alert(1)>" },
    ]) {
      expect(checkContentJson(docWithDiagram(attrs), { label: "Page" })).not.toBeNull();
    }
  });

  it("rejects overlong captions", () => {
    expect(checkContentJson(docWithDiagram({ attachmentId: VALID_ID, caption: "x".repeat(256) }), { label: "Page" })).not.toBeNull();
  });

  it("keeps diagrams out of comments (comment subset is unchanged)", () => {
    expect(checkCommentJson(docWithDiagram({ attachmentId: VALID_ID }))).not.toBeNull();
  });
});

describe("diagram protocol helpers", () => {
  it("parses editor messages from JSON strings and objects", () => {
    expect(parseDiagramMessage('{"event":"init"}')).toEqual({ event: "init" });
    expect(parseDiagramMessage({ event: "load" })).toEqual({ event: "load" });
    expect(parseDiagramMessage({ event: "save", xml: "<mxfile/>" })).toEqual({ event: "save", xml: "<mxfile/>" });
    expect(parseDiagramMessage('{"event":"autosave","xml":"<mxfile/>"}')).toEqual({ event: "autosave", xml: "<mxfile/>" });
    expect(parseDiagramMessage({ event: "export", data: "<svg/>", format: "svg" })).toEqual({
      event: "export",
      data: "<svg/>",
      format: "svg",
    });
    expect(parseDiagramMessage({ event: "exit" })).toEqual({ event: "exit" });
  });

  it("rejects malformed or unbounded messages", () => {
    expect(parseDiagramMessage("not json")).toBeNull();
    expect(parseDiagramMessage({ event: "unknown" })).toBeNull();
    expect(parseDiagramMessage({ event: "save" })).toBeNull();
    expect(parseDiagramMessage({ event: "export", data: "" })).toBeNull();
    expect(parseDiagramMessage({ event: "export", data: 42 })).toBeNull();
    expect(parseDiagramMessage(null)).toBeNull();
    expect(parseDiagramMessage([1, 2])).toBeNull();
  });

  it("builds load/save/export messages", () => {
    expect(loadMessage("<mxfile/>")).toEqual({ action: "load", xml: "<mxfile/>", autosave: 1 });
    // A blank diagram still sends load: the embed editor waits on it.
    expect(loadMessage()).toEqual({ action: "load", autosave: 1 });
    expect(saveMessage()).toEqual({ action: "save" });
    expect(exportMessage("svg")).toEqual({ action: "export", format: "svg" });
    expect(exportMessage("svg", "<mxfile/>")).toEqual({ action: "export", format: "svg", xml: "<mxfile/>" });
  });

  it("checks origins exactly", () => {
    expect(originOf("https://embed.diagrams.net/?embed=1")).toBe("https://embed.diagrams.net");
    expect(originOf("not a url")).toBeNull();
    expect(originOf(null)).toBeNull();
    expect(isDiagramsOrigin("https://embed.diagrams.net", "https://embed.diagrams.net")).toBe(true);
    expect(isDiagramsOrigin("https://evil.diagrams.net", "https://embed.diagrams.net")).toBe(false);
    expect(isDiagramsOrigin("https://embed.diagrams.net.evil.test", "https://embed.diagrams.net")).toBe(false);
    expect(isDiagramsOrigin("https://embed.diagrams.net", null)).toBe(false);
  });

  it("builds the embed URL preserving a configured path", () => {
    const url = embedUrlFor("https://diagrams.example.test/app");
    expect(url).not.toBeNull();
    const parsed = new URL(url ?? "");
    expect(parsed.origin).toBe("https://diagrams.example.test");
    expect(parsed.pathname).toBe("/app");
    expect(parsed.searchParams.get("embed")).toBe("1");
    expect(parsed.searchParams.get("proto")).toBe("json");
    expect(embedUrlFor("::bad::")).toBeNull();
  });

  it("validates exports as bounded SVG/PNG payloads only", () => {
    expect(validateDiagramExport('<svg xmlns="http://www.w3.org/2000/svg"><text>hi</text></svg>')?.kind).toBe("svg");
    expect(validateDiagramExport('<?xml version="1.0"?>\n<svg></svg>')?.kind).toBe("svg");
    expect(validateDiagramExport(`data:image/svg+xml;base64,${btoa("<svg></svg>")}`)).toEqual({ kind: "svg", text: "<svg></svg>" });
    expect(validateDiagramExport("data:image/png;base64,iVBORw0KGgo=")).toEqual({
      kind: "png",
      dataUrl: "data:image/png;base64,iVBORw0KGgo=",
    });
    expect(validateDiagramExport("<html><script>alert(1)</script></html>")).toBeNull();
    expect(validateDiagramExport("")).toBeNull();
    expect(validateDiagramExport(`<svg${"x".repeat(8_000_001)}`)).toBeNull();
  });

  it("decodes PNG data URIs to bytes", () => {
    const bytes = pngBytesFromDataUrl("data:image/png;base64,aGk=");
    expect(bytes).toEqual(new Uint8Array([104, 105]));
    expect(pngBytesFromDataUrl("data:image/gif;base64,aGk=")).toBeNull();
  });
});

describe("attachment download URL helpers", () => {
  it("round-trips canonical download paths", () => {
    expect(attachmentDownloadUrl(VALID_ID)).toBe(`/api/attachments/${VALID_ID}/download`);
    expect(attachmentIdFromDownloadUrl(`/api/attachments/${VALID_ID}/download`)).toBe(VALID_ID);
    expect(attachmentIdFromDownloadUrl(`/api/attachments/${VALID_ID}/download?thumb=1`)).toBe(VALID_ID);
  });

  it("rejects non-canonical paths", () => {
    expect(attachmentIdFromDownloadUrl(`https://evil.test/api/attachments/${VALID_ID}/download`)).toBeNull();
    expect(attachmentIdFromDownloadUrl(`/api/attachments/${VALID_ID}/download/extra`)).toBeNull();
    expect(attachmentIdFromDownloadUrl(null)).toBeNull();
    expect(attachmentIdFromDownloadUrl(undefined)).toBeNull();
  });
});
