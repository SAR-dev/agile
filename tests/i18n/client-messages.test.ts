import { readdir, readFile } from "node:fs/promises";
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
 * the slice its segment ships. Scans "use client" files for
 * useTranslations("ns…") scopes and for root-scoped t("ns.…") calls.
 */
const root = process.cwd();

function topLevel(ns: string): string {
  return ns.split(".")[0] ?? ns;
}

function referencedNamespaces(source: string): Set<string> {
  const found = new Set<string>();
  for (const match of source.matchAll(/useTranslations\(\s*["'`]([\w.]+)["'`]/g)) {
    if (match[1]) found.add(topLevel(match[1]));
  }
  if (/useTranslations\(\s*\)/.test(source)) {
    for (const match of source.matchAll(/\bt\(\s*["'`]([\w]+)(?:\.|\$|["'`])/g)) {
      if (match[1]) found.add(match[1]);
    }
  }
  return found;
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

async function missingNamespaces(dirs: string[], allowed: readonly string[]): Promise<string[]> {
  const allowedSet = new Set(allowed);
  const missing: string[] = [];
  for (const dir of dirs) {
    for (const file of await clientFilesUnder(dir)) {
      const text = await readFile(path.join(root, file), "utf8");
      for (const ns of referencedNamespaces(text)) {
        if (!allowedSet.has(ns)) missing.push(`${file} -> ${ns}`);
      }
    }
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
      (entry) => !entry.startsWith("components/marketing/"),
    );
    expect(missing).toEqual([]);
  });

  it("auth segment", async () => {
    const missing = await missingNamespaces(["app/login", "app/auth", "app/invite", "components/auth"], AUTH_NAMESPACES);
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
    for (const ns of referencedNamespaces(dockerDocs)) {
      expect(DOCKER_DOCS_NAMESPACES).toContain(ns);
    }
  });

  it("workspace picker and root chrome", async () => {
    const pickerText = await readFile(path.join(root, "app/w/page.tsx"), "utf8");
    for (const ns of referencedNamespaces(pickerText)) {
      expect(PICKER_NAMESPACES).toContain(ns);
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
