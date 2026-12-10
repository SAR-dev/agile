/**
 * i18n guardrails, run by `pnpm tsx scripts/check-i18n.ts` and by the Vitest suite:
 * (a) the `ja` catalog has exactly the keys and ICU placeholders of `en`;
 * (b) .tsx files in the directories listed in `i18n/migrated.json` contain no
 *     hardcoded JSX text or aria-label/placeholder/title/alt literals outside `t()`.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import ts from "typescript";

type Catalog = { [key: string]: string | Catalog };

export type CatalogProblem = string;

export function flattenCatalog(catalog: Catalog, prefix = ""): Map<string, string> {
  const flat = new Map<string, string>();
  for (const [key, value] of Object.entries(catalog)) {
    const keyPath = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") flat.set(keyPath, value);
    else for (const [nested, text] of flattenCatalog(value, keyPath)) flat.set(nested, text);
  }
  return flat;
}

function placeholders(message: string): string[] {
  return [...message.matchAll(/\{([a-zA-Z0-9_]+)[,}]/g)].map((match) => match[1] ?? "").sort();
}

/** Key and placeholder parity between two catalogs; an empty array means they match. */
export function compareCatalogs(en: Catalog, ja: Catalog): CatalogProblem[] {
  const problems: CatalogProblem[] = [];
  const enFlat = flattenCatalog(en);
  const jaFlat = flattenCatalog(ja);
  for (const key of enFlat.keys()) if (!jaFlat.has(key)) problems.push(`ja.json is missing "${key}"`);
  for (const key of jaFlat.keys()) if (!enFlat.has(key)) problems.push(`ja.json has an unexpected "${key}"`);
  for (const [key, message] of enFlat) {
    const translated = jaFlat.get(key);
    if (translated === undefined) continue;
    if (translated.trim() === "") problems.push(`ja.json has an empty "${key}"`);
    const expected = placeholders(message);
    const actual = placeholders(translated);
    if (expected.join(",") !== actual.join(",")) {
      problems.push(`"${key}" placeholders differ: en {${expected.join(", ")}} vs ja {${actual.join(", ")}}`);
    }
  }
  return problems;
}

/** English strings that are deliberately not translated (issue keys, symbols, the brand). */
const ALLOWED_TEXT = [/^[A-Z][A-Z0-9]*-\d+$/, /^[\d\s.,:;!?()[\]{}<>/\\|•·–—-]+$/, /^Agile$/, /^[^\p{L}]+$/u];

function isAllowed(text: string): boolean {
  const trimmed = text.trim();
  return trimmed === "" || ALLOWED_TEXT.some((pattern) => pattern.test(trimmed));
}

export type HardcodedString = { file: string; line: number; column: number; text: string };

const TRANSLATED_ATTRIBUTES = new Set(["aria-label", "placeholder", "title", "alt"]);

function wrapsTranslation(expression: ts.Expression): boolean {
  let found = false;
  const visit = (node: ts.Node): void => {
    if (found) return;
    if (ts.isCallExpression(node)) {
      const callee = node.expression;
      const name = ts.isIdentifier(callee) ? callee.text : ts.isPropertyAccessExpression(callee) ? callee.name.text : "";
      if (name === "t" || name === "rich") found = true;
    }
    ts.forEachChild(node, visit);
  };
  visit(expression);
  return found;
}

/** Hardcoded user-visible strings in one .tsx source. */
export function findHardcodedStrings(file: string, source: string): HardcodedString[] {
  const found: HardcodedString[] = [];
  const document = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const report = (node: ts.Node, text: string) => {
    if (isAllowed(text)) return;
    const { line, character } = document.getLineAndCharacterOfPosition(node.getStart(document));
    found.push({ file, line: line + 1, column: character + 1, text: text.trim() });
  };

  const visit = (node: ts.Node): void => {
    if (ts.isJsxText(node)) {
      report(node, node.text);
    } else if (ts.isJsxAttribute(node) && TRANSLATED_ATTRIBUTES.has(node.name.getText(document))) {
      const initializer = node.initializer;
      if (initializer && ts.isStringLiteral(initializer)) {
        report(initializer, initializer.text);
      } else if (initializer && ts.isJsxExpression(initializer) && initializer.expression && !wrapsTranslation(initializer.expression)) {
        const expression = initializer.expression;
        if (ts.isStringLiteral(expression) || ts.isNoSubstitutionTemplateLiteral(expression)) {
          report(expression, expression.text);
        } else if (ts.isTemplateExpression(expression)) {
          report(expression, expression.getText(document));
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(document);
  return found;
}

function tsxFiles(dir: string): string[] {
  const absolute = path.resolve(dir);
  const files: string[] = [];
  const walk = (current: string) => {
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      const entryPath = path.join(current, entry.name);
      if (entry.isDirectory()) walk(entryPath);
      else if (entry.isFile() && entry.name.endsWith(".tsx")) files.push(entryPath);
    }
  };
  walk(absolute);
  return files;
}

/** Reads `i18n/migrated.json` and scans every migrated directory. */
export function checkMigratedDirectories(root = process.cwd()): HardcodedString[] {
  const migrated: string[] = JSON.parse(readFileSync(path.join(root, "i18n/migrated.json"), "utf8"));
  return migrated.flatMap((dir) =>
    tsxFiles(path.join(root, dir)).flatMap((file) => findHardcodedStrings(path.relative(root, file), readFileSync(file, "utf8"))),
  );
}

export function checkCatalogs(root = process.cwd()): CatalogProblem[] {
  const en: Catalog = JSON.parse(readFileSync(path.join(root, "messages/en.json"), "utf8"));
  const ja: Catalog = JSON.parse(readFileSync(path.join(root, "messages/ja.json"), "utf8"));
  return compareCatalogs(en, ja);
}

export function checkAll(root = process.cwd()): string[] {
  return [
    ...checkCatalogs(root).map((problem) => `catalog: ${problem}`),
    ...checkMigratedDirectories(root).map((item) => `hardcoded: ${item.file}:${item.line}:${item.column} "${item.text}"`),
  ];
}

function main(): void {
  const problems = checkAll();
  if (problems.length > 0) {
    for (const problem of problems) console.error(problem);
    process.exitCode = 1;
    return;
  }
  console.log("i18n checks passed");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
