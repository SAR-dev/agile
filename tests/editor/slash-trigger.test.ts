// @vitest-environment jsdom
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { afterEach, describe, expect, it } from "vitest";
import { createSlashSuggestion } from "@/components/wiki/editor/slash-menu";

const editors: Editor[] = [];
afterEach(() => {
  for (const editor of editors.splice(0)) editor.destroy();
});

function makeEditor(content: object): Editor {
  const editor = new Editor({
    element: document.createElement("div"),
    extensions: [StarterKit, createSlashSuggestion(() => [])],
    content,
  });
  editors.push(editor);
  return editor;
}

const paragraph = (text?: string) => ({ type: "paragraph", ...(text ? { content: [{ type: "text", text }] } : {}) });

/** What the suggestion plugin currently thinks: whether the menu is open and what was typed after `/`. */
function slashState(editor: Editor): { active: boolean; query: string | null } {
  // ProseMirror numbers repeated plugin keys ("slashSuggestion$", "slashSuggestion$1", ...), so match the prefix.
  const plugin = editor.state.plugins.find((candidate) => (candidate as unknown as { key: string }).key.startsWith("slashSuggestion$"));
  const state = plugin?.getState(editor.state) as { active: boolean; query: string | null } | undefined;
  if (!state) throw new Error("slash suggestion plugin is not installed");
  return { active: state.active, query: state.query };
}

/** Type `text` at the end of the document, as the user would. */
function typeAtEnd(editor: Editor, text: string) {
  editor.commands.focus("end");
  editor.commands.insertContent(text);
}

describe("slash menu trigger", () => {
  it("opens at the start of a line and keeps the typed query", () => {
    const editor = makeEditor({ type: "doc", content: [paragraph()] });
    typeAtEnd(editor, "/tab");
    expect(slashState(editor)).toEqual({ active: true, query: "tab" });
  });

  it("does not open for a slash inside a path or a fraction", () => {
    const editor = makeEditor({ type: "doc", content: [paragraph()] });
    typeAtEnd(editor, "src/foo");
    expect(slashState(editor).active).toBe(false);
  });

  it("does not open for a slash after a word on the same line", () => {
    const editor = makeEditor({ type: "doc", content: [paragraph("see the docs")] });
    typeAtEnd(editor, " /image");
    expect(slashState(editor).active).toBe(false);
  });

  it("does not open inside a code block", () => {
    const editor = makeEditor({ type: "doc", content: [{ type: "codeBlock" }] });
    typeAtEnd(editor, "/table");
    expect(slashState(editor).active).toBe(false);
  });
});
