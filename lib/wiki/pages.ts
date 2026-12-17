import { and, eq, isNull, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db/index";
import { users } from "@/db/schema/identity";
import { pageIssueRefs, pagePermissions, pages, pageVersions } from "@/db/schema/wiki";
import { ValidationError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { avatarSrc } from "@/lib/profile/avatar";
import { rankBetween } from "@/lib/rank";
import { now } from "@/lib/time";
import { textFromJson } from "./content";
import type { CreatePageInput, MovePageInput } from "./schemas";
import { loadSpace, pageAccessOf, pageWithSpace, spaceByKey, spaceResource } from "./shared";
import type { PageNode } from "./types";
import { verificationStateFor } from "./verification-state";

const PageOwner = alias(users, "page_owner");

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
      editorAvatarKey: users.avatarKey,
      ownerName: PageOwner.name,
      verifiedAt: pages.verifiedAt,
      reviewDueOn: pages.reviewDueOn,
      updatedAt: pages.updatedAt,
      archived: sql<boolean>`${pages.archivedAt} is not null`,
    })
    .from(pages)
    .leftJoin(pageVersions, eq(pageVersions.id, pages.currentVersionId))
    .leftJoin(users, eq(users.id, pageVersions.authorId))
    .leftJoin(PageOwner, eq(PageOwner.id, pages.ownerId))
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
      editor: row.editorId
        ? { id: row.editorId, name: row.editorName ?? "", avatarUrl: avatarSrc(row.editorId, row.editorAvatarKey) }
        : null,
      updatedAt: row.updatedAt.toISOString(),
      archived: row.archived,
      verificationState: verificationStateFor({ verifiedAt: row.verifiedAt, reviewDueOn: row.reviewDueOn, updatedAt: row.updatedAt }),
      ownerName: row.ownerName ?? null,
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
    // Nesting under a page requires being able to open that page; without
    // this check users could create/probe inside restricted trees.
    parentId = (await pageWithSpace(ctx, workspaceId, spaceKey, input.parentId, "page:view")).id;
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
      .values({
        spaceId: space.id,
        parentId,
        title: input.title,
        rank: rankBetween(lastRank, null),
        createdBy: ctx.userId,
        ownerId: ctx.userId,
      })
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
async function isAncestorOf(
  pageId: string,
  candidateId: string,
  executor: typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0] = db,
): Promise<boolean> {
  const rows = await executor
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
    const parent = await pageWithSpace(ctx, workspaceId, spaceKey, input.parentId, "page:view");
    newParentId = parent.id;
  }

  await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${page.spaceId}))`);
    // Cycle check inside the lock: outside it, two concurrent moves can
    // both pass and create a cycle once serialized.
    if (newParentId && (await isAncestorOf(page.id, newParentId, tx)))
      throw new ValidationError("Cannot move a page under its own subpage");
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

/**
 * Duplicate a single page (C6; subtrees come later): the copy sits right after
 * the source among its siblings, starts at the source's published content as
 * version 1, and keeps the source's restriction posture (inherit flag, grants
 * and issue refs). Children, drafts, comments and reactions are not copied.
 * Requires edit access to the source so a view-only grant cannot launder a
 * restricted page into a space-visible copy.
 */
export async function duplicatePage(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
): Promise<{ id: string; title: string }> {
  const source = await pageWithSpace(ctx, workspaceId, spaceKey, pageId, "page:edit");
  const suffix = " (copy)";
  const title = `${source.title.slice(0, 255 - suffix.length)}${suffix}`;

  const created = await db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${source.spaceId}))`);
    const siblingRows = await tx
      .select({ id: pages.id, rank: pages.rank })
      .from(pages)
      .where(
        and(
          eq(pages.spaceId, source.spaceId),
          source.parentId === null ? isNull(pages.parentId) : eq(pages.parentId, source.parentId),
          isNull(pages.deletedAt),
        ),
      );
    const siblings = siblingRows.sort((a, b) => ((a.rank ?? "") < (b.rank ?? "") ? -1 : 1));
    const index = siblings.findIndex((row) => row.id === source.id);
    const rank = rankBetween(source.rank, siblings[index + 1]?.rank ?? null);

    const [inserted] = await tx
      .insert(pages)
      .values({
        spaceId: source.spaceId,
        parentId: source.parentId,
        title,
        rank,
        inheritSpaceAccess: source.inheritSpaceAccess,
        createdBy: ctx.userId,
        ownerId: source.ownerId ?? ctx.userId,
      })
      .returning({ id: pages.id });
    if (!inserted) throw new ValidationError("Page could not be duplicated");

    if (source.currentVersionId) {
      const [current] = await tx
        .select({ contentJson: pageVersions.contentJson })
        .from(pageVersions)
        .where(eq(pageVersions.id, source.currentVersionId))
        .limit(1);
      if (current) {
        const [version] = await tx
          .insert(pageVersions)
          .values({ pageId: inserted.id, versionNumber: 1, title, contentJson: current.contentJson, authorId: ctx.userId, message: null })
          .returning({ id: pageVersions.id });
        if (version) {
          await tx
            .update(pages)
            .set({ currentVersionId: version.id, contentText: textFromJson(current.contentJson) })
            .where(eq(pages.id, inserted.id));
        }
      }
    }

    if (!source.inheritSpaceAccess) {
      const grants = await tx
        .select({ userId: pagePermissions.userId, access: pagePermissions.access })
        .from(pagePermissions)
        .where(eq(pagePermissions.pageId, source.id));
      if (grants.length > 0) {
        await tx
          .insert(pagePermissions)
          .values(grants.map((grant) => ({ pageId: inserted.id, userId: grant.userId, access: grant.access })));
      }
    }

    const refs = await tx.select({ issueId: pageIssueRefs.issueId }).from(pageIssueRefs).where(eq(pageIssueRefs.pageId, source.id));
    if (refs.length > 0) {
      await tx.insert(pageIssueRefs).values(refs.map((ref) => ({ pageId: inserted.id, issueId: ref.issueId })));
    }

    return inserted;
  });
  return { id: created.id, title };
}
