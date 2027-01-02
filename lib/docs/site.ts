import "server-only";

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";

/**
 * The markdown documentation shipped in docs/ and rendered under /docs.
 * Read at request time from the repository folder; the standalone build
 * copies it in through outputFileTracingIncludes (next.config.ts).
 */
const DOCS_DIR = path.join(process.cwd(), "docs");
const JA_DIR = path.join(DOCS_DIR, "ja");
const FRONTMATTER = /^---\n([\s\S]*?)\n---\n/;

/** User-facing docs hosted under /docs (keep in sync with the product's public surface). */
const PUBLIC_DOC_SLUGS = new Set([
  "architecture",
  "cloudflare",
  "docker",
  "features",
  "glossary",
  "notifications",
  "runbook",
  "user-guide",
]);

/** Every file in this docs/ folder is public too, as `architecture/<file>`. */
const GUIDE_DIR = "architecture";
/** The folder's README.md is served under this slug. */
export const GUIDE_SLUG = `${GUIDE_DIR}/guide`;
const GUIDE_PART = new RegExp(`^${GUIDE_DIR}/[a-z0-9-]+$`);

/** A slug's markdown file, relative to docs/. */
export function docFile(slug: string): string {
  return `${slug === GUIDE_SLUG ? `${GUIDE_DIR}/README` : slug}.md`;
}

export type DocEntry = { slug: string; title: string; summary: string };

export type DocContent = {
  slug: string;
  title: string;
  markdown: string;
  /** The viewer got the Japanese translation. */
  translated: boolean;
  /** The translation was made from an older English version. */
  stale: boolean;
};

const markdownNames = (dir: string) =>
  readdirSync(dir)
    .filter((name) => name.endsWith(".md"))
    .map((name) => name.slice(0, -3));

/** Public docs exposed under /docs: the top-level pages, then the architecture guide and its parts. */
export function docSlugs(): string[] {
  const top = markdownNames(DOCS_DIR)
    .filter((slug) => PUBLIC_DOC_SLUGS.has(slug))
    .sort();
  const guide = markdownNames(path.join(DOCS_DIR, GUIDE_DIR))
    .map((name) => (name === "README" ? GUIDE_SLUG : `${GUIDE_DIR}/${name}`))
    // The overview first, then the numbered parts.
    .sort((a, b) => Number(b === GUIDE_SLUG) - Number(a === GUIDE_SLUG) || a.localeCompare(b));
  return [...top, ...guide];
}

export function isDocSlug(slug: string): boolean {
  return (PUBLIC_DOC_SLUGS.has(slug) || GUIDE_PART.test(slug)) && existsSync(path.join(DOCS_DIR, docFile(slug)));
}

const sha256 = (text: string) => createHash("sha256").update(text, "utf8").digest("hex");

function stripFrontmatter(text: string): string {
  return text.replace(FRONTMATTER, "");
}

/** The first h1 and the first prose paragraph, for the index cards. */
function titleAndSummary(markdown: string): { title: string; summary: string } {
  const lines = stripFrontmatter(markdown).split("\n");
  const titleIndex = lines.findIndex((line) => line.startsWith("# "));
  const title = titleIndex >= 0 ? (lines[titleIndex] ?? "").slice(2).trim() : "";
  const summary =
    lines
      .slice(titleIndex + 1)
      .find((line) => {
        const trimmed = line.trim();
        return trimmed !== "" && !/^[#|>]|^- |^\d+\. |^```|^<!--/.test(trimmed);
      })
      ?.trim() ?? "";
  return { title, summary };
}

/** Index cards in the viewer's language, falling back to English when no translation exists. */
export function listDocs(locale = "en"): DocEntry[] {
  return docSlugs().map((slug) => {
    const jaPath = path.join(JA_DIR, docFile(slug));
    const file = locale === "ja" && existsSync(jaPath) ? jaPath : path.join(DOCS_DIR, docFile(slug));
    const { title, summary } = titleAndSummary(readFileSync(file, "utf8"));
    return { slug, title: title || slug, summary };
  });
}

/**
 * One doc in the viewer's language: the Japanese translation when it exists,
 * English otherwise (the index and page mark a fallback and a stale translation).
 */
export function readDoc(slug: string, locale: string): DocContent | null {
  if (!isDocSlug(slug)) return null;
  const english = readFileSync(path.join(DOCS_DIR, docFile(slug)), "utf8");
  const jaPath = path.join(JA_DIR, docFile(slug));
  const wantsJapanese = locale === "ja" && existsSync(jaPath);
  const raw = wantsJapanese ? readFileSync(jaPath, "utf8") : english;
  const markdown = stripFrontmatter(raw);
  const recordedHash = FRONTMATTER.exec(raw)?.[1]?.match(/source_hash:\s*(\w+)/)?.[1] ?? null;
  return {
    slug,
    title: titleAndSummary(markdown).title || slug,
    markdown,
    translated: wantsJapanese,
    stale: wantsJapanese && recordedHash !== sha256(english),
  };
}
