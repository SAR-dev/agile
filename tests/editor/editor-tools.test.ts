// @vitest-environment jsdom
import { Editor, generateHTML, generateJSON, type JSONContent } from "@tiptap/core";
import { Image } from "@tiptap/extension-image";
import { DOMParser } from "@tiptap/pm/model";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { contentExtensions } from "@/components/wiki/editor/content-extensions";
import { createEmojiSuggestion, EMOJIS } from "@/components/wiki/editor/emoji";
import { SafePaste } from "@/components/wiki/editor/safe-paste";
import { TablePasteGuard } from "@/components/wiki/editor/safe-table";
import { checkContentJson } from "@/lib/editor/validate-content";
import { sanitizeHtml } from "@/lib/wiki/sanitize-html";

const USER = "123e4567-e89b-12d3-a456-426614174000";
const check = (content: unknown[]) => checkContentJson({ type: "doc", content }, { label: "Page" });
const render = (content: JSONContent[]) => sanitizeHtml(generateHTML({ type: "doc", content }, contentExtensions));

describe("table attrs", () => {
  it("accepts pasted column widths", () => {
    const parsed = generateJSON(
      '<table><tbody><tr><th colwidth="120"><p>a</p></th><td colwidth="80"><p>b</p></td></tr></tbody></table>',
      contentExtensions,
    );
    expect(JSON.stringify(parsed)).toContain("colwidth");
    expect(checkContentJson(parsed, { label: "Page" })).toBeNull();
  });

  it("clamps pasted cell spans and accepts them", () => {
    const parsed = generateJSON(
      '<table><tbody><tr><td colspan="999999999">x</td><td rowspan="0">y</td></tr></tbody></table>',
      contentExtensions,
    );
    const json = JSON.stringify(parsed);
    expect(json).not.toContain("999999999");
    expect(json).toContain('"colspan":1000');
    expect(json).toContain('"rowspan":1');
    expect(checkContentJson(parsed, { label: "Page" })).toBeNull();
  });

  it("rejects a non-number span and an oversized grid", () => {
    expect(
      check([{ type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", attrs: { colspan: "500" } }] }] }]),
    ).not.toBeNull();
    const row = { type: "tableRow", content: [{ type: "tableCell", attrs: { colspan: 1000, rowspan: 1000 } }] };
    expect(check([{ type: "table", content: Array.from({ length: 1300 }, () => row) }])).not.toBeNull();
  });

  it("rejects schema-invalid nesting inside a table", () => {
    expect(
      check([
        { type: "table", content: [{ type: "blockquote", content: [{ type: "paragraph", content: [{ type: "text", text: "x" }] }] }] },
      ]),
    ).not.toBeNull();
    expect(check([{ type: "table", content: [{ type: "tableRow", content: [{ type: "paragraph" }] }] }])).not.toBeNull();
  });

  it("rejects a malformed column width", () => {
    expect(
      check([{ type: "table", content: [{ type: "tableRow", content: [{ type: "tableCell", attrs: { colwidth: ["x"] } }] }] }]),
    ).not.toBeNull();
  });
});

describe("mention node", () => {
  it("accepts a member reference with a display name", () => {
    expect(check([{ type: "paragraph", content: [{ type: "mention", attrs: { userId: USER, name: "Ana Novak" } }] }])).toBeNull();
  });

  it("rejects a missing id, a non-uuid id, an empty name and extra attributes", () => {
    for (const attrs of [
      {},
      { userId: "nope", name: "Ana" },
      { userId: USER, name: "" },
      { userId: USER, name: "Ana", href: "https://evil.test" },
    ]) {
      expect(check([{ type: "paragraph", content: [{ type: "mention", attrs }] }])).not.toBeNull();
    }
    // No attrs at all, content on the atom, and control characters in the name.
    expect(check([{ type: "paragraph", content: [{ type: "mention" }] }])).not.toBeNull();
    expect(
      check([
        { type: "paragraph", content: [{ type: "mention", attrs: { userId: USER, name: "Ana" }, content: [{ type: "text", text: "x" }] }] },
      ]),
    ).not.toBeNull();
    expect(check([{ type: "paragraph", content: [{ type: "mention", attrs: { userId: USER, name: "An\u0007a" } }] }])).not.toBeNull();
  });

  it("keeps a malformed pasted mention as plain text instead of an unsavable atom", () => {
    const parsed = generateJSON('<p><span data-mention data-user-id="nope">@Evil</span></p>', contentExtensions);
    expect(JSON.stringify(parsed)).not.toContain('"mention"');
    expect(JSON.stringify(parsed)).toContain("Evil");
  });

  it("renders @name inside a member span, and drops a non-member span", () => {
    const html = render([{ type: "paragraph", content: [{ type: "mention", attrs: { userId: USER, name: "Ana Novak" } }] }]);
    expect(html).toContain(`data-user-id="${USER}"`);
    expect(html).toContain("@Ana Novak");
    expect(html).toContain('class="mention"');
    const stripped = sanitizeHtml('<span data-mention data-user-id="not-a-uuid" onclick="x()">@Evil</span>');
    expect(stripped).not.toContain("data-mention");
    expect(stripped).not.toContain("onclick");
    // Only the span the mention node renders; other tags with data-mention go through the allowlist.
    const dangerous = sanitizeHtml(
      `<style data-mention data-user-id="${USER}">body{color:red}</style><script data-mention data-user-id="${USER}">alert(1)</script>`,
    );
    expect(dangerous).not.toContain("<style");
    expect(dangerous).not.toContain("<script");
  });
});

describe("highlight and alignment", () => {
  it("accepts a hex highlight color and a known alignment", () => {
    expect(
      check([
        {
          type: "paragraph",
          attrs: { textAlign: "center" },
          content: [{ type: "text", text: "hi", marks: [{ type: "highlight", attrs: { color: "#fef08a" } }] }],
        },
      ]),
    ).toBeNull();
  });

  it("rejects a non-hex color, extra mark attributes and an unknown alignment", () => {
    expect(
      check([{ type: "paragraph", content: [{ type: "text", text: "hi", marks: [{ type: "highlight", attrs: { color: "red" } }] }] }]),
    ).not.toBeNull();
    expect(
      check([
        {
          type: "paragraph",
          content: [{ type: "text", text: "hi", marks: [{ type: "highlight", attrs: { color: "#fff", style: "x" } }] }],
        },
      ]),
    ).not.toBeNull();
    expect(check([{ type: "paragraph", attrs: { textAlign: "middle" } }])).not.toBeNull();
  });

  it("keeps a hex inline-style highlight on paste (the browser reports rgb)", () => {
    const parsed = generateJSON('<p><mark style="background-color: #fef08a">hi</mark></p>', contentExtensions);
    expect(JSON.stringify(parsed)).toContain("#fef08a");
  });

  it("drops non-hex colors from pasted HTML instead of failing validation on save", () => {
    for (const html of ["<p><mark>hi</mark></p>", '<p><mark style="background-color: yellow">hi</mark></p>']) {
      const parsed = generateJSON(html, contentExtensions);
      expect(JSON.stringify(parsed)).not.toContain("yellow");
      expect(checkContentJson(parsed, { label: "Page" })).toBeNull();
    }
  });

  it("keeps only safe alignment styles and hex highlight colors", () => {
    expect(sanitizeHtml('<p style="text-align: center">hi</p>')).toContain('style="text-align: center"');
    expect(sanitizeHtml('<p style="color: red; background: url(x)">hi</p>')).not.toContain("style=");
    expect(sanitizeHtml('<p style="text-align: url(x)">hi</p>')).not.toContain("style=");
    expect(sanitizeHtml('<mark data-color="#fef08a" style="background-color: #fef08a">hi</mark>')).toContain(
      'style="background-color: #fef08a"',
    );
    expect(sanitizeHtml('<mark data-color="red" style="background-color: red">hi</mark>')).not.toContain("data-color");
    // Real TipTap output uses rgb() and adds color: inherit; it must keep its color.
    const real = render([
      { type: "paragraph", content: [{ type: "text", text: "hi", marks: [{ type: "highlight", attrs: { color: "#fef08a" } }] }] },
    ]);
    expect(real).toContain('data-color="#fef08a"');
    expect(sanitizeHtml(real)).toContain('style="background-color: #fef08a"');
    expect(sanitizeHtml('<mark style="background-color: rgb(187, 247, 208)">hi</mark>')).toContain('data-color="#bbf7d0"');
  });
});

describe("table paste guard", () => {
  const paste = (html: string) => {
    const editor = new Editor({ extensions: [...contentExtensions, TablePasteGuard], content: "<p>x</p>" });
    // jsdom has no ClipboardEvent; the paste hooks only read clipboardData, which is optional.
    editor.view.pasteHTML(html, {} as ClipboardEvent);
    const json = editor.getJSON();
    editor.destroy();
    return json;
  };

  it("strips a pasted table whose grid is too large, keeping its text", () => {
    const cell = '<td colspan="1000" rowspan="10">y</td>';
    const html = `<table><tbody>${`<tr>${cell.repeat(10)}</tr>`.repeat(10)}</tbody></table>`;
    const json = paste(html);
    expect(json.content?.some((node) => node.type === "table")).toBe(false);
    expect(JSON.stringify(json)).toContain("y");
  });

  it("keeps a normal pasted table", () => {
    expect(paste("<table><tbody><tr><td>a</td></tr></tbody></table>").content?.some((node) => node.type === "table")).toBe(true);
  });
});

describe("task lists", () => {
  it("keep their structure and checkbox state in published HTML", () => {
    const html = render([
      {
        type: "taskList",
        content: [
          { type: "taskItem", attrs: { checked: true }, content: [{ type: "paragraph", content: [{ type: "text", text: "done" }] }] },
        ],
      },
    ]);
    const out = sanitizeHtml(html);
    expect(out).toContain('data-type="taskList"');
    expect(out).toContain('data-type="taskItem"');
    expect(out).toMatch(/<input[^>]*type="checkbox"[^>]*checked/);
    expect(out).toMatch(/<input[^>]*disabled/);
    expect(out).toContain("done");
  });
});

describe("safe paste", () => {
  it("turns remote HTML images into plain text and drops unsafe link marks", () => {
    const editor = new Editor({ extensions: [StarterKit, Image, SafePaste], content: "<p>x</p>" });
    const div = document.createElement("div");
    div.innerHTML =
      '<p><img src="https://evil.test/track.png" alt="remote"> <a href="javascript:alert(1)">bad</a> <a href="https://example.com">good</a></p>';
    const slice = DOMParser.fromSchema(editor.schema).parseSlice(div);
    const clean = editor.view.someProp("transformPasted", (fn) => fn(slice, editor.view, false)) ?? slice;
    editor.view.dispatch(editor.state.tr.replaceSelection(clean));
    const json = JSON.stringify(editor.getJSON());
    expect(json).not.toContain("evil.test/track.png");
    expect(json).not.toContain('"type":"image"');
    expect(json).toContain("remote");
    expect(json).toContain("bad");
    expect(json).not.toContain("javascript:");
    expect(json).toContain("https://example.com");
    expect(checkContentJson(editor.getJSON(), { label: "Page" })).toBeNull();
    editor.destroy();
  });
});

describe("emoji picker", () => {
  it("does not crash when inserted text ends in a colon", () => {
    // The suggestion reads the post-transaction document; the old one is shorter than the match range.
    const editor = new Editor({ extensions: [StarterKit, createEmojiSuggestion()], content: "<p></p>" });
    expect(() => editor.commands.insertContent("ab:")).not.toThrow();
    editor.destroy();
  });
});

describe("emoji picker data", () => {
  it("has unique names and a glyph for every entry", () => {
    expect(EMOJIS.length).toBeGreaterThan(0);
    expect(new Set(EMOJIS.map((emoji) => emoji.name)).size).toBe(EMOJIS.length);
    for (const emoji of EMOJIS) expect(emoji.char.length).toBeGreaterThan(0);
  });
});
