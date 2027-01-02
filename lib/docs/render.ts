import "server-only";

import path from "node:path";
import { marked } from "marked";
import { GUIDE_SLUG, isDocSlug } from "./site";

/**
 * Markdown to HTML for the /docs pages. The docs are trusted repository files
 * (changing one is changing the code), so no sanitizer runs - the wiki one is
 * client-only anyway (it needs the DOM) - but scripts, styles and embeds are
 * dropped outright, and heading ids are added so the docs' cross-references
 * (`#some-heading`) resolve.
 */
export function renderDocMarkdown(markdown: string, file = "index.md"): string {
  const html = marked.parse(markdown, { async: false, gfm: true }) as string;
  return addHeadingIds(rewriteDocLinks(rewriteDocImages(stripDangerous(html)), file));
}

/** Markdown image paths are relative to docs/*.md for GitHub; serve them from /public/docs/screenshots in the app. */
function rewriteDocImages(html: string): string {
  return html.replace(/src="(?:\.{1,2}\/)*screenshots\/([^"]+)"/g, 'src="/docs/screenshots/$1"');
}

/** Removes script/style/iframe/object/embed elements (and stray opening tags) from rendered HTML. */
function stripDangerous(html: string): string {
  return html
    .replace(/<(script|style|iframe|object|embed)\b[\s\S]*?<\/\1>/gi, "")
    .replace(/<(script|style|iframe|object|embed)\b[^>]*\/?>/gi, "");
}

/**
 * Relative links between docs (`02-identity.md`, `../runbook.md#title`) become /docs routes, resolved from
 * the linking file. In the architecture guide, a link to a doc that is not published keeps only its text.
 */
function rewriteDocLinks(html: string, file: string): string {
  const inGuide = file.startsWith("architecture/");
  return html.replace(/<a href="(?![a-z]+:)([^"#?]+\.md)([^"]*)"([^>]*)>([\s\S]*?)<\/a>/g, (_all, target, rest, attrs, text) => {
    const resolved = path.posix.join(path.posix.dirname(file), target).replace(/^ja\//, "").replace(/\.md$/, "");
    const slug = resolved === "architecture/README" ? GUIDE_SLUG : resolved;
    if (isDocSlug(slug)) return `<a href="/docs/${slug}${rest}"${attrs}>${text}</a>`;
    if (inGuide) return text;
    return `<a href="/docs/${path.posix.basename(resolved)}${rest}"${attrs}>${text}</a>`;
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
