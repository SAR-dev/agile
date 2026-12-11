import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { pagePermissions, pages, pageVersions } from "@/db/schema/wiki";
import { ValidationError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { rankBetween } from "@/lib/rank";
import { now } from "@/lib/time";
import type { CreatePageInput, MovePageInput } from "./schemas";
import { loadSpace, pageAccessOf, pageInSpace, pageWithSpace, spaceByKey, spaceResource } from "./shared";
import type { PageNode } from "./types";

export async function listTree(ctx: Ctx, workspaceId: string, spaceKey: string): Promise<PageNode[]> {
  const { s: space, memberAccess } = await loadSpace(ctx, workspaceId, spaceKey);
  assertCan(ctx, "page:view", { workspaceId, space: spaceResource(space, memberAccess) });
  const rows = await db
    .select({
      id: pages.id,
      parentId: pages.parentId,
      title: pages.title,
      rank: pages.rank,
      excerpt: sql<string | null>`left(${pages.contentText}, 140)`,
      inheritSpaceAccess: pages.inheritSpaceAccess,
      grantAccess: pagePermissions.access,
      versionNumber: pageVersions.versionNumber,
      editorId: pageVersions.authorId,
      editorName: users.name,
      updatedAt: pages.updatedAt,
      archived: sql<boolean>`${pages.archivedAt} is not null`,
    })
    .from(pages)
    .leftJoin(pageVersions, eq(pageVersions.id, pages.currentVersionId))
    .leftJoin(users, eq(users.id, pageVersions.authorId))
    .leftJoin(pagePermissions, and(eq(pagePermissions.pageId, pages.id), eq(pagePermissions.userId, ctx.userId)))
    .where(and(eq(pages.spaceId, space.id), isNull(pages.deletedAt)))
    .orderBy(sql`${pages.parentId} ASC NULLS FIRST, ${pages.rank} ASC`);
  return rows
    .filter(
      (row) =>
        pageAccessOf(ctx, workspaceId, {
          space,
          memberAccess,
          inheritSpaceAccess: row.inheritSpaceAccess,
          grantAccess: row.grantAccess,
        }) !== "none",
    )
    .map((row) => ({
      id: row.id,
      parentId: row.parentId,
      title: row.title,
      rank: row.rank,
      versionNumber: row.versionNumber,
      excerpt: row.excerpt,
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
  const row = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${space.id}))`);
    const siblings = await tx
      .select({ rank: pages.rank })
      .from(pages)
      .where(
        and(
          eq(pages.spaceId, space.id),
          parentId === null ? isNull(pages.parentId) : eq(pages.parentId, parentId),
          isNull(pages.deletedAt),
        ),
      );
    const lastRank =
      siblings
        .map((sibling) => sibling.rank ?? "")
        .sort()
        .at(-1) || null;
    const [inserted] = await tx
      .insert(pages)
      .values({ spaceId: space.id, parentId, title: input.title, rank: rankBetween(lastRank, null), createdBy: ctx.userId })
      .returning({ id: pages.id });
    return inserted;
  });
  if (!row) throw new ValidationError("Page could not be created");
  return { id: row.id, title: input.title };
}

export async function renamePage(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string, title: string): Promise<void> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:edit");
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
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:edit");

  let newParentId: string | null = null;
  if (input.parentId) {
    if (input.parentId === page.id) throw new ValidationError("A page cannot be its own parent");
    const parent = await pageInSpace(page.spaceId, input.parentId);
    if (await isAncestorOf(page.id, parent.id)) throw new ValidationError("Cannot move a page under its own subpage");
    newParentId = parent.id;
  }

  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${page.spaceId}))`);
    const siblingRows = await tx
      .select({ id: pages.id, rank: pages.rank })
      .from(pages)
      .where(
        and(
          eq(pages.spaceId, page.spaceId),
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
    await tx
      .update(pages)
      .set({ parentId: newParentId, rank: rankBetween(beforeRank, afterRank), updatedAt: now() })
      .where(eq(pages.id, page.id));
  });
}

export async function archivePage(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string): Promise<void> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:edit");
  await db.update(pages).set({ archivedAt: now(), updatedAt: now() }).where(eq(pages.id, page.id));
}

export async function restorePage(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string): Promise<void> {
  const page = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:edit");
  await db.update(pages).set({ archivedAt: null, updatedAt: now() }).where(eq(pages.id, page.id));
}
