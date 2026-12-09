import { describe, expect, it } from "vitest";
import { parseHtml, textContent, toHtml } from "@/lib/import/convert/html";

describe("html parser", () => {
  it("builds a tree with attributes and nested children", () => {
    const root = parseHtml('<p class="a b">Hello <strong>world</strong></p>');
    const p = root.children[0];
    expect(p).toMatchObject({ type: "element", tag: "p", attrs: { class: "a b" } });
    if (p?.type !== "element") throw new Error("expected element");
    expect(p.children[0]).toEqual({ type: "text", text: "Hello " });
    expect(p.children[1]).toMatchObject({ tag: "strong" });
    expect(textContent(p)).toBe("Hello world");
  });

  it("decodes entities and keeps CDATA verbatim", () => {
    const root = parseHtml("<p>a &amp; b &#65; &lt;x&gt;</p><pre><![CDATA[if (a < b) {}]]></pre>");
    expect(textContent(root.children[0] as never)).toBe("a & b A <x>");
    expect(textContent(root.children[1] as never)).toBe("if (a < b) {}");
  });

  it("drops script and style content entirely", () => {
    const root = parseHtml("<p>ok</p><script>alert(1)</script><style>p{}</style>");
    expect(toHtml(root)).toBe("<p>ok</p>");
  });

  it("handles void and self-closing tags", () => {
    const root = parseHtml('<p>a<br>b<hr/><img src="x"></p>');
    const p = root.children[0];
    if (p?.type !== "element") throw new Error("expected element");
    expect(p.children.map((child) => (child.type === "element" ? child.tag : "text"))).toEqual(["text", "br", "text", "hr", "img"]);
  });

  it("auto-closes list items and tolerates a stray '<'", () => {
    const root = parseHtml("<ul><li>one<li>two</ul><p>1 < 2</p>");
    const ul = root.children[0];
    if (ul?.type !== "element") throw new Error("expected element");
    expect(ul.children).toHaveLength(2);
    expect(textContent(root.children[1] as never)).toBe("1 < 2");
  });

  it("round-trips through toHtml", () => {
    const html = "<p>a &amp; b</p><ul><li>x</li></ul>";
    expect(toHtml(parseHtml(html))).toBe(html);
  });
});
