// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { decorateCodeBlocks } from "@/components/wiki/editor/code-blocks";
import { sanitizeHtml } from "@/lib/wiki/sanitize-html";

describe("code block language class", () => {
  it("keeps a language class", () => {
    expect(sanitizeHtml('<pre><code class="language-mermaid">graph TD</code></pre>')).toContain('class="language-mermaid"');
  });

  it("drops any other class", () => {
    expect(sanitizeHtml('<pre><code class="fixed inset-0">x</code></pre>')).not.toContain("class=");
  });
});

describe("code block decoration", () => {
  const labels = {
    copy: "Copy code",
    preview: "Preview",
    code: "Code",
    invalid: { mermaid: "bad", plantuml: "bad" },
    onCopyError: () => {},
  };

  it("adds a header without adding text", () => {
    const root = document.createElement("div");
    root.innerHTML = '<pre><code class="language-plaintext">hello</code></pre>';
    decorateCodeBlocks(root, labels);
    decorateCodeBlocks(root, labels);
    expect(root.querySelectorAll(".code-block-header")).toHaveLength(1);
    expect(root.textContent).toBe("hello");
  });

  it("returns a promise that settles after diagram rendering (print waits for it)", async () => {
    const root = document.createElement("div");
    root.innerHTML = '<pre><code class="language-plantuml">Alice -> Bob</code></pre>';
    const ready = decorateCodeBlocks(root, labels);
    expect(ready).toBeInstanceOf(Promise);
    await ready;
    expect(root.querySelector(".code-block-preview")).not.toBeNull();
  });
});
