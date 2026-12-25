import "server-only";

import { marked } from "marked";

/**
 * Markdown to HTML for the /docs pages. The docs are trusted repository files
 * (changing one is changing the code), so no sanitizer runs - the wiki one is
 * client-only anyway (it needs the DOM) - but scripts, styles and embeds are
 * dropped outright, and heading ids are added so the docs' cross-references
 * (`#some-heading`) resolve.
 */
export function renderDocMarkdown(markdown: string): string {
  const html = marked.parse(markdown, { async: false, gfm: true }) as string;
  return addHeadingIds(rewriteDocLinks(rewriteDocImages(stripDangerous(html))));
}

/** Markdown image paths are relative to docs/*.md for GitHub; serve them from /public/docs/screenshots in the app. */
function rewriteDocImages(html: string): string {
  return html.replace(/src="(?:screenshots\/|\.\/screenshots\/)([^"]+)"/g, 'src="/docs/screenshots/$1"');
}

/** Removes script/style/iframe/object/embed elements (and stray opening tags) from rendered HTML. */
function stripDangerous(html: string): string {
  return html
    .replace(/<(script|style|iframe|object|embed)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<(script|style|iframe|object|embed)\b[^>]*\/?>/gi, "");
}

/** Relative links between docs (`env.md`, `reports/day-plan-plan.md#title`) become /docs routes. */
function rewriteDocLinks(html: string): string {
  return html.replace(/href="([^"#?]+\.md)([^"]*)"/g, (all, target: string, rest: string) => {
    const slug = target.split("/").pop()?.replace(/\.md$/, "") ?? "";
    if (!slug) return all;
    return `href="/docs/${slug}${rest}"`;
  });
}

/** GitHub-style heading anchors, matching the slugs the docs' links use. */
export function headingSlug(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .split("")
    .filter((char) => /[\p{L}\p{N}\p{M}_ -]/u.test(char))
    .join("")
    .replace(/ /g, "-");
}

function addHeadingIds(html: string): string {
  return html.replace(/<h([1-6])>([\s\S]*?)<\/h\1>/g, (_all, level: string, inner: string) => {
    const text = inner.replace(/<[^>]+>/g, "");
    return `<h${level} id="${headingSlug(text)}">${inner}</h${level}>`;
  });
}
