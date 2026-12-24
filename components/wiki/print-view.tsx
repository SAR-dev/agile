"use client";

import * as React from "react";
import { useWikiPageContent } from "@/components/wiki/use-wiki-page-content";

/** Standalone printable rendering of a published page; triggers the print dialog once rendered. */
export function PrintView({ title, byline, initialHtml }: { title: string; byline: string; initialHtml?: string }) {
  const { html } = useWikiPageContent(undefined, initialHtml);
  React.useEffect(() => {
    if (!html) return;
    // Diagrams are rendered with the active theme; force light tokens before
    // printing and restore afterwards so print output is always Warm Paper.
    const root = document.documentElement;
    const previous = root.dataset.theme;
    root.dataset.theme = "light";
    const restore = () => {
      if (previous) root.dataset.theme = previous;
      else delete root.dataset.theme;
      window.removeEventListener("afterprint", restore);
    };
    window.addEventListener("afterprint", restore);
    const timer = window.setTimeout(() => window.print(), 300);
    return () => {
      window.clearTimeout(timer);
      restore();
    };
  }, [html]);

  return (
    <article className="print-article mx-auto w-full max-w-3xl p-5">
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">{byline}</p>
      {html ? (
        // biome-ignore lint/security/noDangerouslySetInnerHtml: html is TipTap-generated and passed through sanitizeHtml() in the hook
        <div className="wiki-prose mt-4" dangerouslySetInnerHTML={{ __html: html }} />
      ) : null}
    </article>
  );
}
