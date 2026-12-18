// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import { afterEach, describe, expect, it } from "vitest";
import { commentExtensions } from "@/components/wiki/editor/extensions";
import { checkCommentJson, plainTextFromCommentJson } from "@/lib/comments/rich-text";

const editors: Editor[] = [];
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

/**
 * A comment as the previous comment editor stored it (StarterKit without
 * headings, underline and rules, plus a block image). Comments are rebuilt from
 * the shared nodes now, so old rows must keep loading unchanged.
 */
const storedComment = {
  type: "doc",
  content: [
    {
      type: "paragraph",
      content: [
        { type: "text", text: "Reproduced on " },
        { type: "text", text: "staging", marks: [{ type: "bold" }] },
        { type: "text", text: ", see " },
        { type: "text", text: "the docs", marks: [{ type: "link", attrs: { href: "https://example.test/docs" } }] },
        { type: "hardBreak" },
        { type: "text", text: "run ", marks: [] },
        { type: "text", text: "pnpm test", marks: [{ type: "code" }] },
      ],
    },
    { type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text", text: "quoted line" }] }] },
    {
      type: "bulletList",
      content: [
        { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "first" }] }] },
        { type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "second", marks: [{ type: "italic" }] }] }] },
      ],
    },
    { type: "orderedList", content: [{ type: "listItem", content: [{ type: "paragraph", content: [{ type: "text", text: "step" }] }] }] },
    { type: "codeBlock", content: [{ type: "text", text: "x++" }] },
    { type: "image", attrs: { src: "/api/attachments/123e4567-e89b-12d3-a456-426614174000/download", alt: "shot", title: null } },
  ],
};

describe("comments stored before the shared-node rebuild", () => {
  it("still pass the server's comment validation", () => {
    expect(checkCommentJson(storedComment)).toBeNull();
  });

  it("load into the comment editor with nothing dropped and still validate when saved again", () => {
    const editor = new Editor({ element: document.createElement("div"), extensions: commentExtensions(""), content: storedComment });
    editors.push(editor);
    const loaded = editor.getJSON();

    expect(plainTextFromCommentJson(loaded)).toBe(plainTextFromCommentJson(storedComment));
    expect(loaded.content?.map((node) => node.type)).toEqual(storedComment.content.map((node) => node.type));
    expect(checkCommentJson(loaded)).toBeNull();

    const image = loaded.content?.find((node) => node.type === "image");
    expect(image?.attrs?.src).toBe(storedComment.content[5]?.attrs?.src);
  });
});
