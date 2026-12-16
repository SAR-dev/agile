// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { sanitizeHtml } from "@/lib/wiki/sanitize-html";

describe("code block language class", () => {
  it("keeps a language class", () => {
    expect(sanitizeHtml('<pre><code class="language-mermaid">graph TD</code></pre>')).toContain('class="language-mermaid"');
  });

  it("drops any other class", () => {
    expect(sanitizeHtml('<pre><code class="fixed inset-0">x</code></pre>')).not.toContain("class=");
  });
});
