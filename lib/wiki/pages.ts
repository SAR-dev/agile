import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { pages, pageVersions } from "@/db/schema/wiki";
import { ValidationError } from "@/lib/errors";
import type { Ctx } from "@/lib/permissions/can";
import { rankBetween } from "@/lib/rank";
import { now } from "@/lib/time";
import type { CreatePageInput, MovePageInput } from "./schemas";
import { pageInSpace, spaceByKey } from "./shared";
import type { PageNode } from "./types";

export async function listTree(ctx: Ctx, workspaceId: string, spaceKey: string): Promise<PageNode[]> {
  const space = await spaceByKey(ctx, workspaceId, spaceKey, "page:view");
  const rows = await db
    .select({
      id: pages.id,
      parentId: pages.parentId,
      title: pages.title,
      rank: pages.rank,
      contentText: pages.contentText,
      versionNumber: pageVersions.versionNumber,
      editorId: pageVersions.authorId,
      editorName: users.name,
      updatedAt: pages.updatedAt,
      archived: sql<boolean>`${pages.archivedAt} is not null`,
    })
    .from(pages)
    .leftJoin(pageVersions, eq(pageVersions.id, pages.currentVersionId))
    .leftJoin(users, eq(users.id, pageVersions.authorId))
    .where(and(eq(pages.spaceId, space.id), isNull(pages.deletedAt)))
    .orderBy(sql`${pages.parentId} ASC NULLS FIRST, ${pages.rank} ASC`);
  return rows.map((row) => ({
    id: row.id,
    parentId: row.parentId,
    title: row.title,
    rank: row.rank,
    versionNumber: row.versionNumber,
    excerpt: row.contentText ? row.contentText.slice(0, 140) : null,
    editor: row.editorId ? { id: row.editorId, name: row.editorName ?? "Unknown" } : null,
    updatedAt: row.updatedAt.toISOString(),
    archived: row.archived,
  }));
}

export async function createPage(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  input: CreatePageInput,
): Promise<{ id: string; title: string }> {
  const space = await spaceByKey(ctx, workspaceId, spaceKey, "page:edit");
  let parentId: string | null = null;
  if (input.parentId) {
    parentId = (await pageInSpace(space.id, input.parentId)).id;
  }
  const siblings = await db
    .select({ rank: pages.rank })
    .from(pages)
    .where(
      and(eq(pages.spaceId, space.id), parentId === null ? isNull(pages.parentId) : eq(pages.parentId, parentId), isNull(pages.deletedAt)),
    );
  const lastRank =
    siblings
      .map((row) => row.rank ?? "")
      .sort()
      .at(-1) || null;
  const [row] = await db
    .insert(pages)
    .values({ spaceId: space.id, parentId, title: input.title, rank: rankBetween(lastRank, null), createdBy: ctx.userId })
    .returning({ id: pages.id });
  return { id: row.id, title: input.title };
}

export async function renamePage(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string, title: string): Promise<void> {
  const space = await spaceByKey(ctx, workspaceId, spaceKey, "page:edit");
  const page = await pageInSpace(space.id, pageId);
  await db.update(pages).set({ title, updatedAt: now() }).where(eq(pages.id, page.id));
}

/** True when `pageId` is an ancestor of `candidateId` (i.e. moving candidate under pageId would create a cycle). */
async function isAncestorOf(pageId: string, candidateId: string): Promise<boolean> {
  const rows = await db
    .select({ hit: sql<number>`1` })
    .from(pages)
    .where(
      sql`EXISTS (
        WITH RECURSIVE ancestors AS (
          SELECT id, parent_id FROM ${pages} WHERE id = ${candidateId}
          UNION ALL
          SELECT p.id, p.parent_id FROM ${pages} p JOIN ancestors a ON p.id = a.parent_id
        )
        SELECT 1 FROM ancestors WHERE id = ${pageId}
      )`,
    )
    .limit(1);
  return rows.length > 0;
}

export async function movePage(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string, input: MovePageInput): Promise<void> {
  const space = await spaceByKey(ctx, workspaceId, spaceKey, "page:edit");
  const page = await pageInSpace(space.id, pageId);

  let newParentId: string | null = null;
  if (input.parentId) {
    if (input.parentId === page.id) throw new ValidationError("A page cannot be its own parent");
    const parent = await pageInSpace(space.id, input.parentId);
    if (await isAncestorOf(page.id, parent.id)) throw new ValidationError("Cannot move a page under its own subpage");
    newParentId = parent.id;
  }

  const siblingRows = await db
    .select({ id: pages.id, rank: pages.rank })
    .from(pages)
    .where(
      and(
        eq(pages.spaceId, space.id),
        newParentId === null ? isNull(pages.parentId) : eq(pages.parentId, newParentId),
        isNull(pages.deletedAt),
      ),
    );
  const siblings = siblingRows.filter((row) => row.id !== page.id).sort((a, b) => ((a.rank ?? "") < (b.rank ?? "") ? -1 : 1));
  let beforeRank: string | null = null;
  let afterRank: string | null = null;
  if (input.beforeId) {
    const index = siblings.findIndex((row) => row.id === input.beforeId);
    if (index === -1) throw new ValidationError("Move target not found in this space");
    beforeRank = siblings.slice(0, index).at(-1)?.rank ?? null;
    afterRank = siblings[index].rank ?? null;
  } else {
    beforeRank = siblings.at(-1)?.rank ?? null;
  }
  await db
    .update(pages)
    .set({ parentId: newParentId, rank: rankBetween(beforeRank, afterRank), updatedAt: now() })
    .where(eq(pages.id, page.id));
}

export async function archivePage(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string): Promise<void> {
  const space = await spaceByKey(ctx, workspaceId, spaceKey, "page:edit");
  const page = await pageInSpace(space.id, pageId);
  await db.update(pages).set({ archivedAt: now(), updatedAt: now() }).where(eq(pages.id, page.id));
}

export async function restorePage(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string): Promise<void> {
  const space = await spaceByKey(ctx, workspaceId, spaceKey, "page:edit");
  const page = await pageInSpace(space.id, pageId);
  await db.update(pages).set({ archivedAt: null, updatedAt: now() }).where(eq(pages.id, page.id));
}
