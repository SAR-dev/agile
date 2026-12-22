import { describe, expect, it } from "vitest";
import { plainEditorJson } from "@/lib/editor/plain-json";

const editorWith = (json: unknown) => ({ getJSON: () => json });
const paragraph = (text: string) => ({ type: "paragraph", content: [{ type: "text", text }] });

describe("plainEditorJson", () => {
  it("drops a diagram placeholder that has no attachment yet", () => {
    const json = {
      type: "doc",
      content: [paragraph("Before"), { type: "diagram", attrs: { attachmentId: "", caption: "" } }, paragraph("After")],
    };
    expect(plainEditorJson(editorWith(json))).toEqual({ type: "doc", content: [paragraph("Before"), paragraph("After")] });
  });

  it("keeps a diagram that references its saved attachment", () => {
    const diagram = { type: "diagram", attrs: { attachmentId: "123e4567-e89b-12d3-a456-426614174000", caption: "Arch" } };
    expect(plainEditorJson(editorWith({ type: "doc", content: [diagram] }))).toEqual({ type: "doc", content: [diagram] });
  });

  it("drops a sketch placeholder nested deeper in the document", () => {
    const json = {
      type: "doc",
      content: [
        { type: "bulletList", content: [{ type: "listItem", content: [paragraph("x"), { type: "sketch", attrs: { attachmentId: "" } }] }] },
      ],
    };
    expect(JSON.stringify(plainEditorJson(editorWith(json)))).not.toContain("sketch");
  });
});
