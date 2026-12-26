import { getSchema } from "@tiptap/core";
import { describe, expect, it } from "vitest";
import { contentExtensions } from "@/components/wiki/editor/content-extensions";
import { commentExtensions, editorExtensions } from "@/components/wiki/editor/extensions";
import { COMMENT_MARK_TYPES, COMMENT_NODE_TYPES } from "@/lib/comments/rich-text";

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

  it("leaves the heavy blocks out of comments but keeps images, code blocks and ticket chips", () => {
    const comment = getSchema(commentExtensions(""));
    for (const heavy of ["panel", "table", "video", "audio", "collapsible", "taskList"]) {
      expect(comment.nodes[heavy], heavy).toBeUndefined();
    }
    for (const kept of ["image", "codeBlock", "ticket", "blockquote"]) {
      expect(comment.nodes[kept], kept).toBeDefined();
    }
  });

  it("matches the server's comment allow-list exactly, so the editor never offers what a save would reject", () => {
    const comment = getSchema(commentExtensions(""));
    expect(Object.keys(comment.nodes).sort()).toEqual([...COMMENT_NODE_TYPES].sort());
    expect(Object.keys(comment.marks).sort()).toEqual([...COMMENT_MARK_TYPES].sort());
  });
});
