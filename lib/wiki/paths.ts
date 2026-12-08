import { inArray } from "drizzle-orm";
import { db } from "@/db/index";
import { pages as PG } from "@/db/schema/wiki";

/**
 * Walk up to 8 ancestor levels so a list can show a page's tree path
 * (`Engineering / Roadmap`) without a recursive query.
 */
export async function buildPagePaths(hits: { id: string; title: string; parentId: string | null }[]): Promise<Map<string, string>> {
  const known = new Map<string, { title: string; parentId: string | null }>();
  for (const hit of hits) known.set(hit.id, { title: hit.title, parentId: hit.parentId });
  let frontier = [...new Set(hits.map((hit) => hit.parentId).filter((id): id is string => id !== null && !known.has(id)))];
  for (let depth = 0; depth < 8 && frontier.length > 0; depth += 1) {
    const rows = await db.select({ id: PG.id, title: PG.title, parentId: PG.parentId }).from(PG).where(inArray(PG.id, frontier));
    frontier = [];
    for (const row of rows) {
      if (known.has(row.id)) continue;
      known.set(row.id, { title: row.title, parentId: row.parentId });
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
