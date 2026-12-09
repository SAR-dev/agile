import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { attachments } from "@/db/schema/attachments";
import { importRefs } from "@/db/schema/import";
import { pages, pageVersions, spaces } from "@/db/schema/wiki";
import { importConfluenceHtml } from "@/lib/import/import-confluence";
import { readConfluenceHtmlExport } from "@/lib/import/sources/confluence-html";
import type { Ctx } from "@/lib/permissions/can";
import { ensureBucket } from "@/lib/storage/s3";
import { resetTestDb } from "../factories/test-db";
import { createUser, createWorkspace } from "../factories/workspaces";

vi.mock("@/db/index", async () => {
  const { testDb } = await import("../factories/test-db");
  return { db: testDb };
});

const DIR = path.resolve("tests/import/fixtures/demo/small");
const EXPORT = path.join(DIR, "confluence/html");

beforeAll(async () => {
  await ensureBucket();
});

async function setup() {
  const owner = await createUser({ name: "Docs Owner", email: "docs-owner@example.test" });
  const workspace = await createWorkspace({ ownerId: owner.id, slug: "docs-import" });
  const ctx: Ctx = { userId: owner.id, memberships: new Map([[workspace.id, "owner"]]) };
  return { owner, workspace, ctx, target: { id: workspace.id, slug: workspace.slug, name: workspace.name } };
}

async function manifest() {
  return JSON.parse(await readFile(path.join(DIR, "manifest.json"), "utf8")) as { confluence: Record<string, number> };
}

beforeEach(async () => {
  await resetTestDb();
});

describe("Confluence HTML export import", () => {
  it("reads the page tree from index.html", async () => {
    const exported = await readConfluenceHtmlExport(EXPORT);
    const expected = await manifest();
    expect(exported.pages).toHaveLength(expected.confluence.pages);
    expect(exported.pages[0]?.parentId).toBeNull();
    expect(exported.pages.some((page) => page.parentId !== null)).toBe(true);
    // Parents always appear before their children.
    for (const page of exported.pages) {
      if (!page.parentId) continue;
      expect(exported.pages.findIndex((item) => item.id === page.parentId)).toBeLessThan(exported.pages.indexOf(page));
    }
  });

  it("imports pages with versions, tree and attachments", async () => {
    const { ctx, target } = await setup();
    const expected = await manifest();
    const outcome = await importConfluenceHtml(
      { ctx, workspace: target, update: false, spaceKey: "DOCS" },
      await readConfluenceHtmlExport(EXPORT),
    );

    expect(outcome.failed).toBe(0);
    expect(outcome.created).toBe(expected.confluence.pages);
    expect(outcome.counts.versions).toBe(expected.confluence.pages);
    expect(outcome.counts.attachments).toBe(expected.confluence.attachments);

    const rows = await db.select().from(pages);
    expect(rows).toHaveLength(expected.confluence.pages);
    expect(rows.every((row) => row.currentVersionId !== null && row.contentText !== null)).toBe(true);
    expect(rows.some((row) => row.parentId !== null)).toBe(true);
    expect(await db.select().from(pageVersions)).toHaveLength(expected.confluence.pages);
    expect(await db.select().from(spaces)).toHaveLength(1);
  });

  it("is idempotent", async () => {
    const { ctx, target } = await setup();
    const exported = await readConfluenceHtmlExport(EXPORT);
    const first = await importConfluenceHtml({ ctx, workspace: target, update: false, spaceKey: "DOCS" }, exported);
    const second = await importConfluenceHtml({ ctx, workspace: target, update: false, spaceKey: "DOCS" }, exported);
    expect(second.created).toBe(0);
    expect(second.skipped).toBe(first.created);
    expect(await db.select().from(importRefs)).toHaveLength(first.created + 1); // + the space ref
    expect(await db.select().from(pages)).toHaveLength(first.created);
  });

  it("stores attachment bytes and rewrites image sources", async () => {
    const { ctx, target } = await setup();
    const dir = await mkdtemp(path.join(tmpdir(), "confluence-img-"));
    try {
      await mkdir(path.join(dir, "pages"), { recursive: true });
      await mkdir(path.join(dir, "attachments/42"), { recursive: true });
      await writeFile(
        path.join(dir, "index.html"),
        '<html><head><title>Img Space</title></head><body><ul><li><a href="pages/42.html">Image page</a></li></ul></body></html>',
      );
      await writeFile(
        path.join(dir, "pages/42.html"),
        '<html><body><p>Look <img src="attachments/42/pic.png" alt="pic.png"></p></body></html>',
      );
      await writeFile(
        path.join(dir, "attachments/42/pic.png"),
        Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64"),
      );
      const outcome = await importConfluenceHtml(
        { ctx, workspace: target, update: false, spaceKey: "IMG" },
        await readConfluenceHtmlExport(dir),
      );
      expect(outcome.counts.attachments).toBe(1);
      const [row] = await db.select().from(attachments);
      expect(row?.mimeType).toBe("image/png");
      expect(row?.sizeBytes).toBeGreaterThan(0);
      const [version] = await db
        .select()
        .from(pageVersions)
        .where(eq(pageVersions.pageId, row?.pageId ?? ""));
      expect(JSON.stringify(version?.contentJson)).toContain(`/api/attachments/${row?.id}/download`);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("never stores executable content from a hostile page", async () => {
    const { ctx, target } = await setup();
    await importConfluenceHtml({ ctx, workspace: target, update: false, spaceKey: "DOCS" }, await readConfluenceHtmlExport(EXPORT));
    const versions = await db.select({ json: pageVersions.contentJson }).from(pageVersions);
    const serialised = JSON.stringify(versions);
    expect(serialised).not.toContain("javascript:");
    expect(serialised).not.toContain("onerror");
    expect(serialised).not.toContain("<script");
  });

  it("rejects page links that escape the export root", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "confluence-export-"));
    try {
      await mkdir(path.join(dir, "pages"), { recursive: true });
      await writeFile(path.join(dir, "index.html"), '<html><body><ul><li><a href="../outside.html">Outside</a></li></ul></body></html>');
      const exported = await readConfluenceHtmlExport(dir);
      expect(exported.pages).toHaveLength(0);
      expect(exported.warnings.map((warning) => warning.code)).toContain("html.traversal");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("scopes everything to the target workspace", async () => {
    const { ctx, target, workspace } = await setup();
    await importConfluenceHtml({ ctx, workspace: target, update: false, spaceKey: "DOCS" }, await readConfluenceHtmlExport(EXPORT));
    const [space] = await db
      .select()
      .from(spaces)
      .where(and(eq(spaces.workspaceId, workspace.id), eq(spaces.key, "DOCS")));
    expect(space).toBeDefined();
    expect(await db.select().from(spaces).where(eq(spaces.workspaceId, crypto.randomUUID()))).toHaveLength(0);
  });
});
