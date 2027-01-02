"use client";

import * as React from "react";
import { useResolvedTheme } from "@/lib/theme/use-resolved-theme";

/**
 * A rendered doc, with its ```mermaid blocks drawn as diagrams. The HTML comes from renderDocMarkdown over
 * trusted repository files. A diagram that fails to draw stays readable as its source.
 */
export function DocArticle({ html }: { html: string }) {
  const ref = React.useRef<HTMLElement>(null);
  const theme = useResolvedTheme();
  // Memoized so a re-render never puts the source blocks back over the drawn diagrams.
  const content = React.useMemo(() => ({ __html: html }), [html]);

  React.useEffect(() => {
    let stale = false;
    async function draw() {
      const blocks = ref.current?.querySelectorAll<HTMLElement>("pre:has(> code.language-mermaid), [data-mermaid]");
      if (!blocks?.length || !content.__html) return;
      const { default: mermaid } = await import("mermaid");
      // Strict mode draws inline SVG; sandbox mode needs a data: iframe, which the page's CSP blocks.
      mermaid.initialize({ startOnLoad: false, securityLevel: "strict", theme: theme === "dark" ? "dark" : "neutral" });
      for (const [index, block] of blocks.entries()) {
        const source = block.dataset.mermaid ?? block.textContent ?? "";
        try {
          const { svg } = await mermaid.render(`doc-mermaid-${theme}-${index}`, source);
          if (stale) return;
          const figure = document.createElement("div");
          figure.className = "my-4 overflow-x-auto";
          figure.dataset.mermaid = source;
          figure.innerHTML = svg;
          block.replaceWith(figure);
        } catch {
          // Leave the source block in place.
        }
      }
    }
    void draw();
    return () => {
      stale = true;
    };
  }, [content, theme]);

  // biome-ignore lint/security/noDangerouslySetInnerHtml: docs/*.md are trusted repository files
  return <article ref={ref} className="wiki-prose" dangerouslySetInnerHTML={content} />;
}
