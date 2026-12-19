import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { stars } from "@/db/schema/projects";
import { pagePermissions, pages, spaceMembers, spaces } from "@/db/schema/wiki";
import { NotFoundError } from "@/lib/errors";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { now } from "@/lib/time";
import { accessColumns, accessJoins, canRead } from "./page-visibility";
import { pageAccessOf, spaceResource } from "./shared";

/**
 * Starred pages (Phase 3): the same `stars` table as projects and spaces, with
 * `target_type = 'page'`. `stars.target_id` has no foreign key, so every read
 * joins through `pages`/`spaces` (workspace scope, live rows only) and applies
 * the page ACL - a stored id is never trusted on its own.
 */

export type StarredPage = { id: string; title: string; spaceKey: string };

/** Stars or unstars one page (toggle). Needs view access to the page. */
export async function togglePageStar(ctx: Ctx, workspaceId: string, pageId: string): Promise<{ starred: boolean }> {
  const { spaceMembersJoin, pagePermissionsJoin } = accessJoins(ctx);
  const [row] = await db
    .select({ ...accessColumns })
    .from(pages)
    .innerJoin(spaces, eq(spaces.id, pages.spaceId))
    .leftJoin(spaceMembers, spaceMembersJoin)
    .leftJoin(pagePermissions, pagePermissionsJoin)
    .where(and(eq(pages.id, pageId), eq(spaces.workspaceId, workspaceId)))
    .limit(1);
  if (!row || row.deletedAt) throw new NotFoundError("Page not found");
  const pageAccess = pageAccessOf(ctx, workspaceId, {
    space: { defaultAccess: row.spaceDefaultAccess },
    memberAccess: row.memberAccess,
    inheritSpaceAccess: row.inheritSpaceAccess,
    grantAccess: row.grantAccess,
  });
  assertCan(ctx, "page:view", {
    workspaceId,
    space: spaceResource({ defaultAccess: row.spaceDefaultAccess }, row.memberAccess),
    pageAccess,
  });

  return db.transaction(async (tx) => {
    const scope = and(eq(stars.userId, ctx.userId), eq(stars.targetType, "page"), eq(stars.targetId, row.id));
    const [inserted] = await tx
      .insert(stars)
      .values({ userId: ctx.userId, targetType: "page", targetId: row.id, createdAt: now() })
      .onConflictDoNothing({ target: [stars.userId, stars.targetType, stars.targetId] })
      .returning({ targetId: stars.targetId });
    if (inserted) return { starred: true };
    await tx.delete(stars).where(scope);
    return { starred: false };
  });
}

/** Whether the caller has starred this page. */
export async function pageStarred(ctx: Ctx, workspaceId: string, pageId: string): Promise<boolean> {
  const rows = await db
    .select({ targetId: stars.targetId })
    .from(stars)
    .innerJoin(pages, eq(pages.id, stars.targetId))
    .innerJoin(spaces, eq(spaces.id, pages.spaceId))
    .where(
      and(
        eq(stars.userId, ctx.userId),
        eq(stars.targetType, "page"),
        eq(stars.targetId, pageId),
        eq(spaces.workspaceId, workspaceId),
        isNull(pages.deletedAt),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

/**
 * The caller's starred pages in one workspace, newest star first: live,
 * non-archived pages they can still read. An orphan row (the page was
 * hard-deleted) never matches the join and simply disappears.
 */
export async function listStarredPages(ctx: Ctx, workspaceId: string): Promise<StarredPage[]> {
  const { spaceMembersJoin, pagePermissionsJoin } = accessJoins(ctx);
  const rows = await db
    .select({ ...accessColumns, spaceKey: spaces.key, starredAt: stars.createdAt })
    .from(stars)
    .innerJoin(pages, eq(pages.id, stars.targetId))
    .innerJoin(spaces, eq(spaces.id, pages.spaceId))
    .leftJoin(spaceMembers, spaceMembersJoin)
    .leftJoin(pagePermissions, pagePermissionsJoin)
    .where(
      and(
        eq(stars.userId, ctx.userId),
        eq(stars.targetType, "page"),
        eq(spaces.workspaceId, workspaceId),
        isNull(pages.deletedAt),
        isNull(pages.archivedAt),
      ),
    )
    .orderBy(desc(stars.createdAt));
  return rows.filter((row) => canRead(ctx, workspaceId, row)).map((row) => ({ id: row.id, title: row.title, spaceKey: row.spaceKey }));
}
