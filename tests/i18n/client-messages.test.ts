import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  APP_NAMESPACES,
  AUTH_NAMESPACES,
  BASE_NAMESPACES,
  DOCKER_DOCS_NAMESPACES,
  MARKETING_NAMESPACES,
  PICKER_NAMESPACES,
  pickMessages,
} from "@/i18n/pick-messages";

/**
 * Guards the per-segment message slicing in i18n/pick-messages.ts: every
 * top-level namespace a client component references must be included in
 * the slice its segment ships. Scans client entry files ("use client")
 * plus their transitive imports (client components without the directive
 * still ship in the client bundle when an entry imports them) for
 * useTranslations("ns…") scopes, root-scoped t("ns.…") calls, and
 * t.rich/t.raw literals. Root translators called with a variable key
 * cannot be resolved statically; those files must ship in a segment
 * whose slice includes the `enums` namespace (the usual dynamic source).
 */
const root = process.cwd();

function topLevel(ns: string): string {
  return ns.split(".")[0] ?? ns;
}

function referencedNamespaces(source: string): { namespaces: Set<string>; dynamicRoot: boolean } {
  const found = new Set<string>();
  for (const match of source.matchAll(/useTranslations\(\s*["'`]([\w.]+)["'`]/g)) {
    if (match[1]) found.add(topLevel(match[1]));
  }
  let dynamicRoot = false;
  for (const match of source.matchAll(/const (\w+) = useTranslations\(\s*\)/g)) {
    const variable = match[1] ?? "";
    // Root-scoped calls carry the namespace as the key's first segment:
    // t("ns.key"), t.rich("ns.key", …), t.raw("ns.key"). Scoped translators
    // are already covered by their useTranslations("ns…") literal above.
    for (const literal of source.matchAll(new RegExp(`\\b${variable}(?:\\.(?:rich|raw))?\\(\\s*["'\`]([\\w]+)(?:\\.|\\$|["'\`])`, "g"))) {
      if (literal[1]) found.add(literal[1]);
    }
    if (new RegExp(`\\b${variable}(?:\\.(?:rich|raw))?\\(\\s*[A-Za-z_$]`).test(source)) dynamicRoot = true;
  }
  return { namespaces: found, dynamicRoot };
}

async function clientFilesUnder(dir: string): Promise<string[]> {
  const entries = await readdir(path.join(root, dir), { recursive: true, withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    if (!entry.isFile() || !/\.(tsx|ts)$/.test(entry.name)) continue;
    const full = path.join(entry.parentPath, entry.name);
    const text = await readFile(full, "utf8");
    if (/^"use client"|^'use client'/m.test(text)) files.push(path.relative(root, full));
  }
  return files;
}

async function resolveImport(fromFile: string, spec: string): Promise<string | null> {
  let base: string | null = null;
  if (spec.startsWith("@/")) base = path.join(root, spec.slice(2));
  else if (spec.startsWith(".")) base = path.resolve(path.dirname(path.join(root, fromFile)), spec);
  else return null;
  for (const candidate of [base, `${base}.tsx`, `${base}.ts`, path.join(base, "index.tsx"), path.join(base, "index.ts")]) {
    try {
      if ((await stat(candidate)).isFile()) return path.relative(root, candidate);
    } catch {
      // try next candidate
    }
  }
  return null;
}

/** Client entries plus everything they transitively import (the client bundle graph). */
async function clientClosure(entries: string[]): Promise<string[]> {
  const seen = new Set<string>();
  const queue = [...entries];
  while (queue.length > 0) {
    const file = queue.pop() ?? "";
    if (seen.has(file) || !file) continue;
    seen.add(file);
    // Email templates render server-side only; they never ship to the client.
    if (file.startsWith("emails/")) continue;
    let text: string;
    try {
      text = await readFile(path.join(root, file), "utf8");
    } catch {
      continue;
    }
    const specs = new Set<string>();
    for (const match of text.matchAll(/(?:from\s+|import\s*\(\s*)["']([^"']+)["']/g)) {
      if (match[1]) specs.add(match[1]);
    }
    for (const spec of specs) {
      const resolved = await resolveImport(file, spec);
      if (resolved && !seen.has(resolved)) queue.push(resolved);
    }
  }
  return [...seen];
}

async function missingNamespaces(dirs: string[], allowed: readonly string[]): Promise<string[]> {
  const allowedSet = new Set(allowed);
  const entries: string[] = [];
  for (const dir of dirs) entries.push(...(await clientFilesUnder(dir)));
  const missing: string[] = [];
  for (const file of await clientClosure(entries)) {
    const text = await readFile(path.join(root, file), "utf8");
    const { namespaces, dynamicRoot } = referencedNamespaces(text);
    // Normalise the separators so the callers' "dir/" prefix filters work on every platform.
    const rel = file.split(path.sep).join("/");
    for (const ns of namespaces) {
      if (!allowedSet.has(ns)) missing.push(`${rel} -> ${ns}`);
    }
    if (dynamicRoot && !allowedSet.has("enums")) missing.push(`${rel} -> dynamic-keys(enums)`);
  }
  return missing;
}

describe("pickMessages", () => {
  it("returns only the requested namespaces", () => {
    const picked = pickMessages("en", ["common", "auth"]);
    expect(Object.keys(picked).sort()).toEqual(["auth", "common"]);
  });

  it("ignores unknown namespaces and falls back to English for unknown locales", () => {
    expect(Object.keys(pickMessages("en", ["noSuchNamespace"]))).toEqual([]);
    expect(Object.keys(pickMessages("xx", ["common"]))).toEqual(["common"]);
  });
});

describe("client message slices cover the components that ships them", () => {
  it("app segments (workspace/account/admin + shared components)", async () => {
    const dirs = ["app/w", "app/account", "app/admin", "components"];
    const missing = (await missingNamespaces(dirs, [...APP_NAMESPACES, ...BASE_NAMESPACES])).filter(
      // Marketing and showcase content renders only on public pages, whose
      // slices are checked by their own tests below (showcase ships its
      // namespaces through the showcase and marketing pages, never the app).
      (entry) => !entry.startsWith("components/marketing/") && !entry.startsWith("app/showcase/"),
    );
    expect(missing).toEqual([]);
  });

  it("login segment (AUTH_NAMESPACES: BASE + account)", async () => {
    const missing = await missingNamespaces(["app/login", "components/auth"], AUTH_NAMESPACES);
    expect(missing).toEqual([]);
  });

  it("invite and auth-callback segments ship BASE only", async () => {
    // app/invite and app/auth have no layout provider of their own, so
    // their client components render with the root layout's BASE slice.
    const missing = await missingNamespaces(["app/invite", "app/auth"], BASE_NAMESPACES);
    expect(missing).toEqual([]);
  });

  it("marketing landing", async () => {
    const missing = await missingNamespaces(["components/marketing"], [...MARKETING_NAMESPACES, ...DOCKER_DOCS_NAMESPACES]);
    // docker-docs.tsx ships on /docs/docker, not the landing page; its
    // namespaces are covered by DOCKER_DOCS_NAMESPACES (checked next).
    expect(missing.filter((entry) => !entry.startsWith("components/marketing/docker-docs"))).toEqual([]);
  });

  it("docker docs page", async () => {
    const missing = await missingNamespaces(["app/docs"], DOCKER_DOCS_NAMESPACES);
    expect(missing).toEqual([]);
    const dockerDocs = await readFile(path.join(root, "components/marketing/docker-docs.tsx"), "utf8");
    for (const ns of referencedNamespaces(dockerDocs).namespaces) {
      expect(DOCKER_DOCS_NAMESPACES).toContain(ns);
    }
  });

  it("workspace picker and root chrome", async () => {
    // The picker UI lives in workspace-list.tsx (client), not the server page.
    const pickerFiles = await clientClosure(["app/w/workspace-list.tsx"]);
    for (const file of pickerFiles) {
      const text = await readFile(path.join(root, file), "utf8");
      for (const ns of referencedNamespaces(text).namespaces) {
        expect(PICKER_NAMESPACES, file).toContain(ns);
      }
    }
    const missing = await missingNamespaces(["components/system", "components/shell"], BASE_NAMESPACES);
    // Shell components additionally render inside the app segments, whose
    // APP slice is a superset of BASE; only files that also render on
    // public pages (navbar, language switcher, system pages) must fit BASE.
    const publicChrome = [
      "components/shell/site-navbar.tsx",
      "components/shell/sign-out-button.tsx",
      "components/system/announcement-banner.tsx",
      "components/system/action-error-guard.tsx",
      "components/system/language-switcher.tsx",
      "components/system/error-500-page.tsx",
      "components/system/not-found-page.tsx",
      "components/system/no-access-page.tsx",
      "components/system/maintenance-page.tsx",
      "components/system/segment-error-page.tsx",
    ];
    expect(missing.filter((entry) => publicChrome.some((file) => entry.startsWith(file)))).toEqual([]);
  });
});
