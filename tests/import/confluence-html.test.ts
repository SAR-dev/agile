import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { and, eq } from "drizzle-orm";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { db } from "@/db/index";
import { attachments } from "@/db/schema/attachments";
import { importRefs } from "@/db/schema/import";
import { pageComments, pages, pageVersions, spaces } from "@/db/schema/wiki";
import { importConfluence } from "@/lib/import/import-confluence";
import { htmlExportToNormalized, readConfluenceHtmlExport } from "@/lib/import/sources/confluence-html";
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
  const ctx: Ctx = {
    userId: owner.id,
    memberships: new Map([[workspace.id, "owner"]]),
    projectRoles: new Map(),
    restrictedProjects: new Set(),
  };
  return { owner, workspace, ctx, target: { id: workspace.id, slug: workspace.slug, name: workspace.name } };
}

async function importFromExport(ctx: Ctx, target: { id: string; slug: string; name: string }) {
  const normalized = await htmlExportToNormalized(await readConfluenceHtmlExport(EXPORT), "DOCS");
  return importConfluence({ ctx, workspace: target, update: false }, normalized.space, normalized.pages);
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
    const outcome = await importFromExport(ctx, target);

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
    const normalized = await htmlExportToNormalized(exported, "DOCS");
    const first = await importConfluence({ ctx, workspace: target, update: false }, normalized.space, normalized.pages);
    const second = await importConfluence({ ctx, workspace: target, update: false }, normalized.space, normalized.pages);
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
      const normalized = await htmlExportToNormalized(await readConfluenceHtmlExport(dir), "IMG");
      const outcome = await importConfluence({ ctx, workspace: target, update: false }, normalized.space, normalized.pages);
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

  it("imports multiple versions and flattens comment replies", async () => {
    const { ctx, target } = await setup();
    const body = (text: string) => ({ type: "doc", content: [{ type: "paragraph", content: [{ type: "text", text }] }] });
    const page = {
      externalId: "rest-1",
      title: "History page",
      parentExternalId: null,
      versions: [
        {
          number: 1,
          title: "History page",
          contentJson: body("one"),
          author: { displayName: "Owner", email: "docs-owner@example.test" },
          message: "first",
          createdAt: new Date("2026-01-01T00:00:00Z"),
        },
        {
          number: 2,
          title: "History page",
          contentJson: body("two"),
          author: { displayName: "Unknown" },
          message: "second",
          createdAt: new Date("2026-02-01T00:00:00Z"),
        },
      ],
      comments: [
        {
          externalId: "c1",
          parentExternalId: null,
          bodyJson: body("root"),
          bodyText: "root",
          author: { displayName: "A" },
          createdAt: new Date("2026-03-01T00:00:00Z"),
        },
        {
          externalId: "c2",
          parentExternalId: "c1",
          bodyJson: body("reply"),
          bodyText: "reply",
          author: { displayName: "B" },
          createdAt: new Date("2026-03-02T00:00:00Z"),
        },
        {
          externalId: "c3",
          parentExternalId: "c2",
          bodyJson: body("deep"),
          bodyText: "deep",
          author: { displayName: "C" },
          createdAt: new Date("2026-03-03T00:00:00Z"),
        },
      ],
      attachments: [],
    };
    const outcome = await importConfluence({ ctx, workspace: target, update: false }, { key: "HIST", name: "History" }, [page]);

    expect(outcome.counts.versions).toBe(2);
    expect(outcome.counts.comments).toBe(3);
    expect(outcome.warnings.map((warning) => warning.code)).toContain("comment.deep-reply");
    const versions = await db.select().from(pageVersions).orderBy(pageVersions.versionNumber);
    expect(versions.map((row) => row.versionNumber)).toEqual([1, 2]);
    expect(versions[0]?.authorId).toBe(ctx.userId); // matched by email
    expect(versions[1]?.authorId).toBe(ctx.userId); // unknown author falls back to the operator
    const [pageRow] = await db.select().from(pages);
    expect(pageRow?.currentVersionId).toBe(versions[1]?.id);
    const rows = await db.select().from(pageComments).orderBy(pageComments.createdAt);
    expect(rows[2]?.parentCommentId).toBe(rows[0]?.id); // reply-to-reply flattened to the root
  });

  it("never stores executable content from a hostile page", async () => {
    const { ctx, target } = await setup();
    await importFromExport(ctx, target);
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
    await importFromExport(ctx, target);
    const [space] = await db
      .select()
      .from(spaces)
      .where(and(eq(spaces.workspaceId, workspace.id), eq(spaces.key, "DOCS")));
    expect(space).toBeDefined();
    expect(await db.select().from(spaces).where(eq(spaces.workspaceId, crypto.randomUUID()))).toHaveLength(0);
  });
});
