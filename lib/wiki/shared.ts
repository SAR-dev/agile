import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { pagePermissions, pages, spaceMembers, spaces } from "@/db/schema/wiki";
import { one } from "@/lib/db/one";
import { NotFoundError } from "@/lib/errors";
import { assertCan, type Ctx, effectiveSpaceAccess, isOwnerIn, type Resource, type SpaceAccess } from "@/lib/permissions/can";
import type { SpaceView } from "./types";

export function spaceResource(space: { defaultAccess: SpaceAccess }, memberAccess: SpaceAccess | null): Resource["space"] {
  return { defaultAccess: space.defaultAccess, memberAccess };
}

/** Loads a space and the caller's member access without asserting anything. */
export async function loadSpace(ctx: Ctx, workspaceId: string, key: string) {
  const row = await one(
    db
      .select({ s: spaces, memberAccess: spaceMembers.access })
      .from(spaces)
      .leftJoin(spaceMembers, and(eq(spaceMembers.spaceId, spaces.id), eq(spaceMembers.userId, ctx.userId)))
      .where(and(eq(spaces.workspaceId, workspaceId), eq(spaces.key, key)))
      .limit(1),
  );
  if (!row) throw new NotFoundError("Space not found");
  return row;
}

export async function spaceByKey(ctx: Ctx, workspaceId: string, key: string, action: "page:view" | "page:edit" | "space:access") {
  const row = await loadSpace(ctx, workspaceId, key);
  const resource: Resource = { workspaceId, space: spaceResource(row.s, row.memberAccess) };
  assertCan(ctx, action, resource);
  return row.s;
}

export function toSpaceView(
  ctx: Ctx,
  row: { s: typeof spaces.$inferSelect; memberAccess: SpaceAccess | null; pageCount: number },
): SpaceView {
  const resource: Resource = { workspaceId: row.s.workspaceId, space: spaceResource(row.s, row.memberAccess) };
  return {
    id: row.s.id,
    key: row.s.key,
    name: row.s.name,
    description: row.s.description,
    icon: row.s.icon,
    defaultAccess: row.s.defaultAccess,
    access: effectiveSpaceAccess(ctx, resource),
    archived: row.s.archivedAt !== null,
    pageCount: row.pageCount,
    updatedAt: row.s.updatedAt.toISOString(),
  };
}

export async function pageInSpace(spaceId: string, pageId: string) {
  // Explicit projection without the large contentText twin: access checks
  // and commands need metadata, not the full-text body (loaded separately
  // on the read path that displays it).
  const page = await one(
    db
      .select({
        id: pages.id,
        spaceId: pages.spaceId,
        parentId: pages.parentId,
        title: pages.title,
        rank: pages.rank,
        currentVersionId: pages.currentVersionId,
        createdBy: pages.createdBy,
        ownerId: pages.ownerId,
        verifiedById: pages.verifiedById,
        verifiedAt: pages.verifiedAt,
        reviewDueOn: pages.reviewDueOn,
        createdAt: pages.createdAt,
        updatedAt: pages.updatedAt,
        archivedAt: pages.archivedAt,
        deletedAt: pages.deletedAt,
        inheritSpaceAccess: pages.inheritSpaceAccess,
      })
      .from(pages)
      .where(and(eq(pages.id, pageId), isNull(pages.deletedAt))),
  );
  if (!page || page.spaceId !== spaceId) throw new NotFoundError("Page not found");
  return page;
}

export async function pageWithSpace(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string, action: "page:view" | "page:edit") {
  const { s: space, memberAccess } = await loadSpace(ctx, workspaceId, spaceKey);
  const page = await pageInSpace(space.id, pageId);
  await assertPageAccess(ctx, workspaceId, space, memberAccess, page, action);
  return page;
}

/**
 * Pure page-access resolution from already-loaded rows: workspace owners
 * always reach every page; restricted pages use the grant row (or none),
 * inheriting pages use the space access.
 */
export function pageAccessOf(
  ctx: Ctx,
  workspaceId: string,
  args: {
    space: { defaultAccess: SpaceAccess };
    memberAccess: SpaceAccess | null;
    inheritSpaceAccess: boolean;
    grantAccess: SpaceAccess | null;
  },
): SpaceAccess {
  if (isOwnerIn(ctx, workspaceId)) return "admin";
  if (!args.inheritSpaceAccess) return args.grantAccess ?? "none";
  return effectiveSpaceAccess(ctx, { workspaceId, space: spaceResource(args.space, args.memberAccess) });
}

/** Resolves the caller's effective access to one page, loading the grant row when restricted. */
export async function resolvePageAccess(
  ctx: Ctx,
  workspaceId: string,
  space: { defaultAccess: SpaceAccess },
  memberAccess: SpaceAccess | null,
  page: { id: string; inheritSpaceAccess: boolean },
  /** Preloaded grant for batched callers; omitted means load it here. */
  grantAccess?: SpaceAccess | null,
): Promise<SpaceAccess> {
  if (page.inheritSpaceAccess || isOwnerIn(ctx, workspaceId)) {
    return pageAccessOf(ctx, workspaceId, { space, memberAccess, inheritSpaceAccess: true, grantAccess: null });
  }
  let access = grantAccess;
  if (access === undefined) {
    const [grant] = await db
      .select({ access: pagePermissions.access })
      .from(pagePermissions)
      .where(and(eq(pagePermissions.pageId, page.id), eq(pagePermissions.userId, ctx.userId)))
      .limit(1);
    access = grant?.access;
  }
  return pageAccessOf(ctx, workspaceId, { space, memberAccess, inheritSpaceAccess: false, grantAccess: access ?? null });
}

/** Asserts `page:view`/`page:edit` against the caller's effective access to one page. */
export async function assertPageAccess(
  ctx: Ctx,
  workspaceId: string,
  space: { defaultAccess: SpaceAccess },
  memberAccess: SpaceAccess | null,
  page: { id: string; inheritSpaceAccess: boolean },
  action: "page:view" | "page:edit",
): Promise<void> {
  const pageAccess = await resolvePageAccess(ctx, workspaceId, space, memberAccess, page);
  assertCan(ctx, action, { workspaceId, space: spaceResource(space, memberAccess), pageAccess });
}
