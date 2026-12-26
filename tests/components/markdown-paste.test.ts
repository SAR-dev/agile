// @vitest-environment jsdom
import { Editor, type Extensions } from "@tiptap/core";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { commentExtensions, editorExtensions } from "@/components/wiki/editor/extensions";
import { checkContentJson } from "@/lib/editor/validate-content";

beforeAll(() => {
  // jsdom has no ClipboardEvent, which `pasteHTML` constructs.
  globalThis.ClipboardEvent ??= class extends Event {
    clipboardData = null;
  } as unknown as typeof ClipboardEvent;
});

let editor: Editor;
afterEach(() => editor.destroy());

function mount(extensions: Extensions, content = "") {
  editor = new Editor({ element: document.body.appendChild(document.createElement("div")), extensions, content });
  return editor;
}

function paste(data: Record<string, string>) {
  const event = Object.assign(new Event("paste", { cancelable: true }), {
    clipboardData: { getData: (type: string) => data[type] ?? "", files: [], items: [], types: Object.keys(data) },
  });
  editor.view.dom.dispatchEvent(event);
}

const SOURCE = [
  "# Title",
  "",
  "**bold** [link](https://example.com) [relative](docs/a.md)",
  "",
  "- one",
  "- two",
  "",
  "Tasks:",
  "",
  "- [x] done",
  "",
  "> quote",
  "",
  "```js",
  "const a = 1;",
  "```",
  "",
  "| a | b |",
  "|---|---|",
  "| 1 | 2 |",
  "",
  "![remote](https://example.com/a.png) <img src=x onerror=alert(1)>",
].join("\n");

const validate = () => checkContentJson(editor.getJSON(), { label: "Page" });

describe("Markdown paste", () => {
  it("converts blocks in the full editor into content that can be saved", () => {
    mount(editorExtensions("p"));
    paste({ "text/plain": SOURCE });
    const html = editor.getHTML();
    for (const tag of ["<h1>Title</h1>", "<strong>bold</strong>", "<ul>", 'data-type="taskList"', "<blockquote>", "<pre>", "<table"]) {
      expect(html).toContain(tag);
    }
    expect(html).toContain('data-checked="true"');
    expect(html).not.toContain('href="docs/');
    expect(html).toContain('href="https://example.com/a.png"');
    expect(editor.getJSON().content?.some((node) => node.type === "image")).toBe(false);
    expect(html).toContain("&lt;img src=x");
    expect(validate()).toBeNull();
  });

  it("stays within what a comment can hold", () => {
    mount(commentExtensions("p"));
    paste({ "text/plain": SOURCE });
    const html = editor.getHTML();
    expect(html).toContain("<p><strong>Title</strong></p>");
    expect(html).toContain("[x] done");
    expect(html).toContain("| a | b |");
    expect(html).not.toContain("<table");
    expect(validate()).toBeNull();
  });

  it("keeps a heading pasted on its own", () => {
    mount(editorExtensions("p"));
    paste({ "text/plain": "## Only a heading" });
    expect(editor.getHTML()).toContain("<h2>Only a heading</h2>");
  });

  it("merges inline Markdown into the current paragraph", () => {
    mount(editorExtensions("p"), "<p>see </p>");
    editor.commands.focus("end");
    paste({ "text/plain": "[the docs](https://example.com)" });
    expect(editor.getJSON().content).toHaveLength(1);
    expect(editor.getText()).toContain("the docs");
  });

  it("leaves a code block's paste literal", () => {
    mount(editorExtensions("p"), "<pre><code>x</code></pre>");
    editor.commands.focus("end");
    paste({ "text/plain": "# not a heading" });
    expect(editor.getText()).toContain("# not a heading");
    expect(editor.getHTML()).not.toContain("<h1");
  });

  it("converts a Markdown file copied from VS Code, but not other code", () => {
    mount(editorExtensions("p"));
    paste({ "text/plain": "# Title", "text/html": "<div># Title</div>", "vscode-editor-data": '{"mode":"markdown"}' });
    expect(editor.getHTML()).toContain("<h1>Title</h1>");
    editor.commands.clearContent();
    paste({ "text/plain": "# a python comment", "vscode-editor-data": '{"mode":"python"}' });
    expect(editor.getHTML()).toContain("<pre>");
  });

  it("leaves rich clipboard content and plain prose alone", () => {
    mount(editorExtensions("p"));
    paste({ "text/plain": "**x**", "text/html": "<p>rich</p>" });
    expect(editor.getText()).toContain("rich");
    editor.commands.clearContent();
    paste({ "text/plain": "a * b = c, see issue #4" });
    expect(editor.getText()).toBe("a * b = c, see issue #4");
  });
});

describe("Markdown paste of a mixed list", () => {
  it("keeps the brackets when only some items are tasks", () => {
    mount(editorExtensions("p"));
    paste({ "text/plain": "- plain\n- [ ] todo" });
    expect(editor.getText()).toContain("[ ] todo");
  });
});
