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

/** Public top-level docs/*.md files exposed under /docs. */
export function docSlugs(): string[] {
  return readdirSync(DOCS_DIR)
    .filter((name) => name.endsWith(".md"))
    .map((name) => name.slice(0, -3))
    .filter((slug) => PUBLIC_DOC_SLUGS.has(slug))
    .sort();
}

export function isDocSlug(slug: string): boolean {
  return /^[a-z0-9-]+$/.test(slug) && PUBLIC_DOC_SLUGS.has(slug) && existsSync(path.join(DOCS_DIR, `${slug}.md`));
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
    const jaPath = path.join(JA_DIR, `${slug}.md`);
    const file = locale === "ja" && existsSync(jaPath) ? jaPath : path.join(DOCS_DIR, `${slug}.md`);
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
  const english = readFileSync(path.join(DOCS_DIR, `${slug}.md`), "utf8");
  const jaPath = path.join(JA_DIR, `${slug}.md`);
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
