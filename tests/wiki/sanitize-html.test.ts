// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { sanitizeHtml } from "@/lib/wiki/sanitize-html";

/**
 * Direct adversarial tests for the render-time HTML sanitizer (the last
 * line of defence for stored rich text). Each case asserts dangerous
 * markup is neutralized while legitimate editor output survives.
 */
describe("sanitizeHtml", () => {
  it("strips script elements but keeps surrounding text", () => {
    const out = sanitizeHtml(`<p>hi</p><script>alert(1)</script><p>bye</p>`);
    expect(out).not.toContain("<script");
    expect(out).toContain("hi");
    expect(out).toContain("bye");
  });

  it("removes event handler attributes and unsafe img src", () => {
    const out = sanitizeHtml(`<img src="x" onerror="alert(1)" alt="pic">`);
    expect(out).not.toContain("onerror");
    expect(out).not.toContain("src=");
    expect(out).toContain('alt="pic"');
  });

  it("removes javascript: hrefs regardless of casing or padding", () => {
    for (const href of [
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      "  javascript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
    ]) {
      const out = sanitizeHtml(`<a href="${href}">click</a>`);
      expect(out).not.toContain("href=");
      expect(out).toContain("click");
    }
  });

  it("rejects protocol-relative URLs (they leave the site)", () => {
    const out = sanitizeHtml(`<a href="//evil.example/phish">click</a><img src="//evil.example/x.png" alt="x">`);
    expect(out).not.toContain("evil.example");
  });

  it("rejects backslash and control-char URL forms browsers normalize off-site", () => {
    for (const href of ["/\\evil.example/phish", "/\t/evil.example", "/\n/evil.example"]) {
      const out = sanitizeHtml(`<a href="${href}">click</a>`);
      expect(out).not.toContain("href=");
      expect(out).toContain("click");
    }
  });

  it("keeps https links, adds rel and target=_blank", () => {
    const out = sanitizeHtml(`<a href="https://example.com/page" title="t" onclick="x()">go</a>`);
    expect(out).toContain('href="https://example.com/page"');
    expect(out).toContain('title="t"');
    expect(out).toContain('rel="noreferrer noopener"');
    expect(out).toContain('target="_blank"');
    expect(out).not.toContain("onclick");
  });

  it("keeps same-site relative and attachment URLs without forcing target", () => {
    const out = sanitizeHtml(`<a href="/w/demo/issues/ENG-1">ENG-1</a><img src="/api/attachments/abc/download" alt="a">`);
    expect(out).toContain('href="/w/demo/issues/ENG-1"');
    expect(out).not.toContain('target="_blank"');
    expect(out).toContain('src="/api/attachments/abc/download"');
  });

  it("unwraps math/iframe/form vectors and strips active SVG content", () => {
    const out = sanitizeHtml(
      `<svg><animate onbegin="alert(1)"></animate></svg><math><annotation-xml encoding="text/html"><style>x</style></annotation-xml></math><iframe srcdoc="<script>alert(1)</script>"></iframe><form><button formaction="javascript:alert(1)">x</button></form>`,
    );
    expect(out).not.toMatch(/<animate|<math|<iframe|<form|<button|<style/i);
    expect(out).not.toContain("javascript:");
    expect(out).not.toContain("onbegin");
  });

  it("keeps a safe SVG subset (mermaid output) with handlers, scripts and external refs removed", () => {
    const out = sanitizeHtml(
      `<svg viewBox="0 0 100 40" onclick="alert(1)"><style>.x{fill:red}</style><script>alert(2)</script><path class="fixed inset-0" d="M0 0L10 10" fill="url(#grad)" stroke="#000" style="fill:url(javascript:alert(3))"/><foreignObject><div>html</div></foreignObject><use href="https://evil.example/x.svg#y"/><use href="#marker"/><text x="1" y="2">Label</text></svg>`,
    );
    expect(out).toContain("<svg");
    expect(out).toContain('viewBox="0 0 100 40"');
    expect(out).toContain("<path");
    expect(out).toContain('fill="url(#grad)"');
    expect(out).toContain("Label");
    expect(out).not.toMatch(/onclick|<script|<style|<foreignObject|evil\.example|javascript:|class="fixed"/i);
    expect(out).toContain('href="#marker"');
  });

  it("strips style/class injection on plain elements and unwraps stray divs/spans", () => {
    const out = sanitizeHtml(`<div onclick="x()"><span style="color:red" onmouseover="y()">text</span></div>`);
    expect(out).not.toContain("onclick");
    expect(out).not.toContain("onmouseover");
    expect(out).not.toContain("style=");
    expect(out).toContain("text");
  });

  it("keeps panel divs only with allowlisted kinds and forces the class", () => {
    const good = sanitizeHtml(`<div data-panel="note" class="evil" id="x"><p>body</p></div>`);
    expect(good).toContain('class="wiki-panel"');
    expect(good).not.toContain("evil");
    expect(good).not.toContain('id="x"');
    const bad = sanitizeHtml(`<div data-panel="bogus"><p>body</p></div>`);
    expect(bad).not.toContain("data-panel");
    expect(bad).toContain("body");
  });

  it("keeps valid issue chips and unwraps invalid ones", () => {
    const good = sanitizeHtml(
      `<span data-issue="1" data-project-key="ENG" data-number="42" data-status="done" onclick="x()"><span class="issue-chip-key">ENG-42</span></span>`,
    );
    expect(good).toContain('data-project-key="ENG"');
    expect(good).toContain('data-status="done"');
    expect(good).not.toContain("onclick");
    const bad = sanitizeHtml(`<span data-issue="1" data-project-key="eng" data-number="x"><span class="issue-chip-key">bad</span></span>`);
    expect(bad).not.toContain("data-issue");
    expect(bad).toContain("bad");
  });

  it("keeps table structure attrs and drops handlers", () => {
    const out = sanitizeHtml(`<table><tr><td colspan="2" onclick="x()">cell</td></tr></table>`);
    expect(out).toContain('colspan="2"');
    expect(out).not.toContain("onclick");
    expect(out).toContain("cell");
  });

  it("drops link-embed cards with unsafe or credentialed URLs", () => {
    const evil = sanitizeHtml(
      `<div data-link-embed="1" data-url="https://user:pass@evil.example/x"><span class="wiki-link-embed-title">t</span></div>`,
    );
    expect(evil).not.toContain("evil.example");
    const protoRelative = sanitizeHtml(
      `<div data-link-embed="1" data-url="//evil.example/x"><span class="wiki-link-embed-title">t</span></div>`,
    );
    expect(protoRelative).not.toContain("data-link-embed");
  });

  it("preserves ordinary editor markup byte-for-byte-ish", () => {
    const html = `<h2>Title</h2><p>Some <strong>bold</strong> and <em>italic</em> text.</p><ul><li data-checked="true">done</li></ul><blockquote><p>quoted</p></blockquote>`;
    const out = sanitizeHtml(html);
    expect(out).toContain("<h2>Title</h2>");
    expect(out).toContain("<strong>bold</strong>");
    expect(out).toContain('data-checked="true"');
    expect(out).toContain("<blockquote><p>quoted</p></blockquote>");
  });
});
