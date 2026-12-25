"use client";

import * as React from "react";
import { useWikiPageContent } from "@/components/wiki/use-wiki-page-content";

const DIAGRAM_TIMEOUT_MS = 8000;

/** Standalone printable rendering of a published page; triggers the print dialog once diagrams are ready. */
export function PrintView({ title, byline, initialHtml }: { title: string; byline: string; initialHtml?: string }) {
  const { html, contentRef, diagramsReady } = useWikiPageContent(undefined, initialHtml, "light");
  React.useEffect(() => {
    if (!html) return;
    // Diagrams are rendered with the active theme; force light tokens before
    // printing and restore afterwards so print output is always Warm Paper.
    const root = document.documentElement;
    const previous = root.dataset.theme;
    root.dataset.theme = "light";
    let cancelled = false;
    const restore = () => {
      if (previous) root.dataset.theme = previous;
      else delete root.dataset.theme;
      window.removeEventListener("afterprint", restore);
    };
    window.addEventListener("afterprint", restore);
    // Mermaid/PlantUML render asynchronously in the browser; wait for them so
    // the print dialog never captures raw diagram source (bounded so a slow or
    // broken diagram cannot block printing forever).
    const timeout = new Promise<void>((resolve) => window.setTimeout(resolve, DIAGRAM_TIMEOUT_MS));
    void Promise.race([diagramsReady, timeout]).then(() => {
      if (cancelled) return;
      window.setTimeout(() => {
        if (!cancelled) window.print();
      }, 100);
    });
    return () => {
      cancelled = true;
      restore();
    };
  }, [html, diagramsReady]);

  return (
    <article className="print-article mx-auto w-full max-w-3xl p-5">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{byline}</p>
      {html ? (
        // biome-ignore lint/security/noDangerouslySetInnerHtml: html is TipTap-generated and passed through sanitizeHtml() in the hook
        <div ref={contentRef} className="wiki-prose mt-4" dangerouslySetInnerHTML={{ __html: html }} />
      ) : null}
    </article>
  );
}
