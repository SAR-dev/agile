import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db/index";
import { pagePermissions, pages, spaceMembers, spaces } from "@/db/schema/wiki";
import type { Ctx } from "@/lib/permissions/can";
import { accessColumns, accessJoins, canRead } from "./page-visibility";

/** Stands in for an ancestor the viewer may not open, keeping the depth of the path. */
const HIDDEN_SEGMENT = "…";

/**
 * Walk up to 8 ancestor levels so a list can show a page's tree path
 * (`Engineering / Roadmap`) without a recursive query. `hits` must already be
 * filtered for access; ancestors are checked here.
 */
export async function buildPagePaths(
  ctx: Ctx,
  workspaceId: string,
  hits: { id: string; title: string; parentId: string | null }[],
): Promise<Map<string, string>> {
  const known = new Map<string, { title: string; parentId: string | null }>();
  for (const hit of hits) known.set(hit.id, { title: hit.title, parentId: hit.parentId });
  let frontier = [...new Set(hits.map((hit) => hit.parentId).filter((id): id is string => id !== null && !known.has(id)))];
  const joins = accessJoins(ctx);
  for (let depth = 0; depth < 8 && frontier.length > 0; depth += 1) {
    const rows = await db
      .select({ ...accessColumns, parentId: pages.parentId })
      .from(pages)
      .innerJoin(spaces, and(eq(spaces.id, pages.spaceId), eq(spaces.workspaceId, workspaceId)))
      .leftJoin(spaceMembers, joins.spaceMembersJoin)
      .leftJoin(pagePermissions, joins.pagePermissionsJoin)
      .where(inArray(pages.id, frontier));
    frontier = [];
    for (const row of rows) {
      if (known.has(row.id)) continue;
      const title = canRead(ctx, workspaceId, row) ? row.title : HIDDEN_SEGMENT;
      known.set(row.id, { title, parentId: row.parentId });
      if (row.parentId && !known.has(row.parentId)) frontier.push(row.parentId);
    }
  }
  const paths = new Map<string, string>();
  for (const hit of hits) {
    const parts: string[] = [];
    let cursor: string | null = hit.parentId;
    for (let guard = 0; cursor !== null && guard < 16; guard += 1) {
      const row = known.get(cursor);
      if (!row) break;
      parts.unshift(row.title);
      cursor = row.parentId;
    }
    paths.set(hit.id, parts.join(" / "));
  }
  return paths;
}
