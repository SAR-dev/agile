import { getSchema } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { contentExtensions } from "@/components/wiki/editor/content-extensions";
import { editorExtensions } from "@/components/wiki/editor/extensions";

/**
 * The server rendering list and the editor list must describe the same
 * schema: generateHTML silently drops any node the two lists disagree
 * on, so a drift here would eat published content without an error.
 */
describe("contentExtensions vs editorExtensions schema parity", () => {
  it("produces identical node and mark sets", () => {
    const rendered = getSchema(contentExtensions);
    const edited = getSchema(editorExtensions(""));
    expect(Object.keys(rendered.nodes).sort()).toEqual(Object.keys(edited.nodes).sort());
    expect(Object.keys(rendered.marks).sort()).toEqual(Object.keys(edited.marks).sort());
  });
});
