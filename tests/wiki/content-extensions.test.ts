import { getSchema } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { contentExtensions } from "@/components/wiki/editor/content-extensions";
import { commentExtensions, editorExtensions } from "@/components/wiki/editor/extensions";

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

  it("keeps the comment preset a subset of the full editor schema", () => {
    const full = getSchema(editorExtensions(""));
    const comment = getSchema(commentExtensions(""));
    expect(Object.keys(comment.nodes).filter((name) => !(name in full.nodes))).toEqual([]);
    expect(Object.keys(comment.marks).filter((name) => !(name in full.marks))).toEqual([]);
  });

  it("leaves the heavy blocks out of comments but keeps images, code blocks and issue chips", () => {
    const comment = getSchema(commentExtensions(""));
    for (const heavy of ["panel", "table", "video", "audio", "collapsible", "taskList"]) {
      expect(comment.nodes[heavy], heavy).toBeUndefined();
    }
    for (const kept of ["image", "codeBlock", "issue", "blockquote"]) {
      expect(comment.nodes[kept], kept).toBeDefined();
    }
  });
});
