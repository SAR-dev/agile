/**
 * Micro (T0) golden fixtures: converts each construct directory and writes its
 * checked-in expected.json. Run after an intentional converter change and
 * review the diff before committing.
 *
 *   pnpm import:golden
 */
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { adfToHtml } from "@/lib/import/convert/adf";
import { htmlToTiptap } from "@/lib/import/convert/html-to-tiptap";
import { storageToHtml } from "@/lib/import/convert/storage";
import { wikiMarkupToHtml } from "@/lib/import/convert/wiki-markup";

export const MICRO_DIR = path.resolve("tests/import/fixtures/micro");

export function convertMicroFixture(dir: string): { json: unknown; warnings: string[] } {
  const files = readdirSync(dir);
  const finish = (html: string, sourceWarnings: string[]) => {
    const { json, warnings } = htmlToTiptap(html);
    return { json, warnings: [...sourceWarnings, ...warnings.map((warning) => warning.code)] };
  };
  if (files.includes("adf.json")) {
    const { html, warnings } = adfToHtml(JSON.parse(readFileSync(path.join(dir, "adf.json"), "utf8")));
    return finish(
      html,
      warnings.map((warning) => warning.code),
    );
  }
  if (files.includes("storage.xhtml")) {
    const { html, warnings } = storageToHtml(readFileSync(path.join(dir, "storage.xhtml"), "utf8"));
    return finish(
      html,
      warnings.map((warning) => warning.code),
    );
  }
  if (files.includes("wiki.txt")) {
    const { html, warnings } = wikiMarkupToHtml(readFileSync(path.join(dir, "wiki.txt"), "utf8"));
    return finish(
      html,
      warnings.map((warning) => warning.code),
    );
  }
  throw new Error(`No source file in ${dir}`);
}

function main(): void {
  for (const entry of readdirSync(MICRO_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const dir = path.join(MICRO_DIR, entry.name);
    const converted = convertMicroFixture(dir);
    writeFileSync(path.join(dir, "expected.json"), `${JSON.stringify(converted, null, 2)}\n`);
    console.log(`wrote ${path.relative(process.cwd(), path.join(dir, "expected.json"))}`);
  }
}

if (process.argv[1]?.endsWith("scripts/import-fixtures/micro.ts")) main();
