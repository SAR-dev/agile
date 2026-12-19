import { and, asc, eq, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { pagePermissions, pages, spaceMembers, spaces } from "@/db/schema/wiki";
import { assertCan, type Ctx } from "@/lib/permissions/can";
import { accessColumns, accessJoins, canRead } from "./page-visibility";
import { loadSpace, pageInSpace, spaceResource } from "./shared";

/**
 * The two wiki macros (Phase 3): a table of contents and a child-pages list.
 * Both are derived at render time - the saved document stores only the macro
 * node - so renames, moves and access changes are always reflected, and a
 * restricted child title never leaves the server.
 */

export type ChildPage = { id: string; title: string };

/**
 * Direct children of one page, ordered by rank, ACL-filtered. One workspace-
 * scoped query; the caller must already be able to read the parent.
 */
export async function listChildPages(
  ctx: Ctx,
  workspaceId: string,
  spaceKey: string,
  pageId: string,
): Promise<ChildPage[]> {
  const { s: space, memberAccess } = await loadSpace(ctx, workspaceId, spaceKey);
  assertCan(ctx, "page:view", { workspaceId, space: spaceResource(space, memberAccess) });
  // Rejects an id from another space or workspace before any child is read.
  const parent = await pageInSpace(space.id, pageId);

  const { spaceMembersJoin, pagePermissionsJoin } = accessJoins(ctx);
  const rows = await db
    .select(accessColumns)
    .from(pages)
    .innerJoin(spaces, eq(spaces.id, pages.spaceId))
    .leftJoin(spaceMembers, spaceMembersJoin)
    .leftJoin(pagePermissions, pagePermissionsJoin)
    .where(and(eq(spaces.workspaceId, workspaceId), eq(pages.parentId, parent.id), isNull(pages.deletedAt)))
    .orderBy(asc(pages.rank));
  return rows
    .filter((row) => !row.archivedAt && canRead(ctx, workspaceId, row))
    .map((row) => ({ id: row.id, title: row.title }));
}
