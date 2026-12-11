"use client";

import * as React from "react";
import { useWikiPageContent } from "@/components/wiki/use-wiki-page-content";

/** Standalone printable rendering of a published page; triggers the print dialog once rendered. */
export function PrintView({ title, byline, contentJson }: { title: string; byline: string; contentJson: Record<string, unknown> | null }) {
  const { html } = useWikiPageContent(contentJson);
  React.useEffect(() => {
    if (!html) return;
    const timer = window.setTimeout(() => window.print(), 300);
    return () => window.clearTimeout(timer);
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
