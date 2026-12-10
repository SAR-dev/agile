import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { pages, spaceMembers, spaces } from "@/db/schema/wiki";
import { one } from "@/lib/db/one";
import { NotFoundError } from "@/lib/errors";
import { assertCan, type Ctx, effectiveSpaceAccess, type Resource, type SpaceAccess } from "@/lib/permissions/can";
import type { SpaceView } from "./types";

export function spaceResource(space: { defaultAccess: SpaceAccess }, memberAccess: SpaceAccess | null): Resource["space"] {
  return { defaultAccess: space.defaultAccess, memberAccess };
}

export async function spaceByKey(ctx: Ctx, workspaceId: string, key: string, action: "page:view" | "page:edit" | "space:access") {
  const row = await one(
    db
      .select({ s: spaces, memberAccess: spaceMembers.access })
      .from(spaces)
      .leftJoin(spaceMembers, and(eq(spaceMembers.spaceId, spaces.id), eq(spaceMembers.userId, ctx.userId)))
      .where(and(eq(spaces.workspaceId, workspaceId), eq(spaces.key, key)))
      .limit(1),
  );
  if (!row) throw new NotFoundError("Space not found");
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
  const page = await one(
    db
      .select()
      .from(pages)
      .where(and(eq(pages.id, pageId), isNull(pages.deletedAt))),
  );
  if (!page || page.spaceId !== spaceId) throw new NotFoundError("Page not found");
  return page;
}

export async function pageWithSpace(ctx: Ctx, workspaceId: string, spaceKey: string, pageId: string, action: "page:view" | "page:edit") {
  const space = await spaceByKey(ctx, workspaceId, spaceKey, action);
  return pageInSpace(space.id, pageId);
}
