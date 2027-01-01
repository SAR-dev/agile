import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Phase 4 guard: every page in a shell area renders `PageHeader` (directly or
 * through the client component it renders), unless it is allow-listed as a
 * Reading page (own frame), a Full height page (Chat/Notes), or redirect-only.
 */
const ALLOWLIST = new Map<string, string>([
  ["app/w/[ws]/dashboard/page.tsx", "redirect-only: folds into Home"],
  ["app/w/[ws]/chat/page.tsx", "full height: chat column layout"],
  ["app/w/[ws]/p/[key]/chat/page.tsx", "full height: chat column layout"],
  ["app/notes/page.tsx", "full height: notes column layout"],
  ["app/w/[ws]/tickets/[KEY-N]/page.tsx", "reading: ticket detail own frame"],
  ["app/w/[ws]/wiki/[space]/[pageId]/edit/page.tsx", "reading: wiki editor own frame"],
  ["app/w/[ws]/wiki/[space]/settings/templates/[templateId]/edit/page.tsx", "reading: template editor own frame"],
]);

const AREAS = ["app/w", "app/account", "app/admin", "app/feedback", "app/notes"];
const ROOT = process.cwd();

function pageFiles(dir: string): string[] {
  if (!existsSync(path.join(ROOT, dir))) return [];
  return readdirSync(path.join(ROOT, dir), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name === "page.tsx")
    .map((entry) => path.join(entry.parentPath, entry.name));
}

function resolveImport(spec: string, fromFile: string): string | null {
  const base = spec.startsWith("@/")
    ? path.join(ROOT, spec.slice(2))
    : spec.startsWith(".")
      ? path.resolve(path.dirname(fromFile), spec)
      : null;
  if (!base) return null;
  for (const candidate of [base, `${base}.tsx`, `${base}.ts`, path.join(base, "index.tsx"), path.join(base, "index.ts")]) {
    if (existsSync(candidate) && !candidate.endsWith(".css")) return candidate;
  }
  return null;
}

function usesPageHeader(file: string, seen = new Set<string>(), depth = 0): boolean {
  if (seen.has(file) || depth > 2) return false;
  seen.add(file);
  const source = readFileSync(file, "utf8");
  // A rendered element, not a mention in a comment or an unused import.
  if (/<(Project)?PageHeader[\s/>]/.test(source)) return true;
  for (const match of source.matchAll(/(?:from\s+|import\s*\(\s*|import\s+)["']([^"']+)["']/g)) {
    const resolved = resolveImport(match[1] as string, file);
    if (resolved && usesPageHeader(resolved, seen, depth + 1)) return true;
  }
  return false;
}

describe("page header coverage", () => {
  it("uses PageHeader on every shell page except the allow-listed types", () => {
    const missing: string[] = [];
    for (const area of AREAS) {
      for (const file of pageFiles(area)) {
        const rel = path.relative(ROOT, file);
        if (!ALLOWLIST.has(rel) && !usesPageHeader(file)) missing.push(rel);
      }
    }
    expect(missing.sort()).toEqual([]);
  });

  it("allow-list entries exist and still have no PageHeader", () => {
    for (const file of ALLOWLIST.keys()) {
      const full = path.join(ROOT, file);
      expect(existsSync(full), file).toBe(true);
      expect(usesPageHeader(full), file).toBe(false);
    }
  });

  it("gives the sidebar the shared h-14 header", () => {
    const source = readFileSync(path.join(ROOT, "components/shell/app-shell.tsx"), "utf8");
    expect(source).toContain("flex h-14 shrink-0 items-center border-b border-border");
  });
});
