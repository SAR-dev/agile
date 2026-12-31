#!/usr/bin/env node
/**
 * Translation guard for Japanese docs under docs/ja/ (including subdirectories).
 *
 * Each Japanese doc starts with frontmatter naming its English source and the
 * sha256 of that source when the translation was last updated:
 *
 *   ---
 *   source: glossary.md
 *   source_hash: <sha256>
 *   ---
 *
 * The test (tests/docs/translations.test.ts) fails when the English file has
 * changed since (the Japanese version would be stale). After refreshing a
 * translation, run `pnpm docs:stamp` to record the new hashes.
 *
 *   node --import tsx scripts/check-doc-translations.ts           check
 *   node --import tsx scripts/check-doc-translations.ts --update  stamp
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";

const FRONTMATTER = /^---\n([\s\S]*?)\n---\n/;

export function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

export type TranslationEntry = { file: string; source: string; sourceHash: string | null };

function parseFrontmatter(text: string): { source: string; sourceHash: string | null } | null {
  const match = FRONTMATTER.exec(text);
  if (!match?.[1]) return null;
  const fields = new Map(
    match[1]
      .split("\n")
      .map((line) => line.split(/:\s*/, 2))
      .filter((pair) => pair.length === 2)
      .map(([key, value]) => [key?.trim(), value?.trim()] as const),
  );
  const source = fields.get("source");
  return source ? { source, sourceHash: fields.get("source_hash") ?? null } : null;
}

/** Markdown files under a directory, recursively. */
function markdownFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return markdownFiles(full);
    return entry.name.endsWith(".md") ? [full] : [];
  });
}

/** Every docs/ja file with its declared source and recorded hash. */
export function translations(root = process.cwd()): TranslationEntry[] {
  const dir = path.join(root, "docs", "ja");
  return markdownFiles(dir)
    .sort()
    .map((absolute) => {
      const file = path.relative(root, absolute).split(path.sep).join("/");
      const parsed = parseFrontmatter(readFileSync(absolute, "utf8"));
      if (!parsed) throw new Error(`${file} has no "source" frontmatter`);
      return { file, source: parsed.source, sourceHash: parsed.sourceHash };
    });
}

/** Problems for translations that are missing their source or are older than it. */
export function checkTranslations(root = process.cwd()): string[] {
  const problems: string[] = [];
  for (const entry of translations(root)) {
    let english: string;
    try {
      english = readFileSync(path.join(root, "docs", entry.source), "utf8");
    } catch {
      problems.push(`${entry.file}: source docs/${entry.source} does not exist`);
      continue;
    }
    if (entry.sourceHash !== sha256(english)) {
      problems.push(`${entry.file} is older than docs/${entry.source}: update the translation, then run pnpm docs:stamp`);
    }
  }
  return problems;
}

/** Records the current English hashes in every Japanese doc. */
export function stampTranslations(root = process.cwd()): number {
  let stamped = 0;
  for (const entry of translations(root)) {
    const english = readFileSync(path.join(root, "docs", entry.source), "utf8");
    const absolute = path.join(root, ...entry.file.split("/"));
    const text = readFileSync(absolute, "utf8");
    const updated = text.replace(FRONTMATTER, (block) => block.replace(/source_hash:.*\n/, `source_hash: ${sha256(english)}\n`));
    if (updated !== text) {
      writeFileSync(absolute, updated);
      stamped += 1;
    }
  }
  return stamped;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  if (process.argv.includes("--update")) {
    console.log(`Stamped ${stampTranslations()} translation(s).`);
  } else {
    const problems = checkTranslations();
    if (problems.length > 0) {
      console.error(problems.join("\n"));
      process.exit(1);
    }
    console.log("Translations are current.");
  }
}
