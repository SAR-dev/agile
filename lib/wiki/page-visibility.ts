import { and, eq } from "drizzle-orm";
import { pagePermissions, pages, spaceMembers, spaces } from "@/db/schema/wiki";
import type { Ctx, SpaceAccess } from "@/lib/permissions/can";
import { pageAccessOf } from "./shared";

/**
 * The page read ACL for list-style queries: select `accessColumns`, join
 * `accessJoins`, then filter the loaded rows with `canRead`. One query per
 * list, no query per row. Shared by page links, labels, macros and stars so a
 * restricted page is hidden the same way everywhere.
 */

export type AccessRow = {
  id: string;
  title: string;
  archivedAt: Date | null;
  deletedAt: Date | null;
  inheritSpaceAccess: boolean;
  grantAccess: SpaceAccess | null;
  spaceDefaultAccess: SpaceAccess;
  memberAccess: SpaceAccess | null;
};

/** The columns every page-link query needs to apply the same page ACL as the rest of the wiki. */
export const accessColumns = {
  id: pages.id,
  title: pages.title,
  archivedAt: pages.archivedAt,
  deletedAt: pages.deletedAt,
  inheritSpaceAccess: pages.inheritSpaceAccess,
  grantAccess: pagePermissions.access,
  spaceDefaultAccess: spaces.defaultAccess,
  memberAccess: spaceMembers.access,
};

export function accessJoins(ctx: Ctx) {
  return {
    spaceMembersJoin: and(eq(spaceMembers.spaceId, spaces.id), eq(spaceMembers.userId, ctx.userId)),
    pagePermissionsJoin: and(eq(pagePermissions.pageId, pages.id), eq(pagePermissions.userId, ctx.userId)),
  };
}

/** The page ACL, applied to an already-loaded row (no query per row). */
export function canRead(ctx: Ctx, workspaceId: string, row: AccessRow): boolean {
  return (
    pageAccessOf(ctx, workspaceId, {
      space: { defaultAccess: row.spaceDefaultAccess },
      memberAccess: row.memberAccess,
      inheritSpaceAccess: row.inheritSpaceAccess,
      grantAccess: row.grantAccess,
    }) !== "none"
  );
}
