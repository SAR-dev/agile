import { and, eq, inArray, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { meetings } from "@/db/schema/meetings";
import { workspaces } from "@/db/schema/workspaces";
import type { Ctx } from "@/lib/permissions/can";
import { loadSources } from "@/lib/todos/sources";
import type { PlanSourceRef, WorkPlanSourceType } from "./types";

/** Source reference key, matching how titles are looked up in one batch. */
export const sourceKey = (type: WorkPlanSourceType, id: string) => `${type}:${id}`;

async function meetingSources(workspaceId: string, ids: string[]): Promise<PlanSourceRef[]> {
  if (ids.length === 0) return [];
  const rows = await db
    .select({ id: meetings.id, title: meetings.title, slug: workspaces.slug })
    .from(meetings)
    .innerJoin(workspaces, eq(workspaces.id, meetings.workspaceId))
    .where(and(inArray(meetings.id, ids), eq(meetings.workspaceId, workspaceId), isNull(meetings.archivedAt)));
  return rows.map((row) => ({ id: row.id, target: row.title, href: `/w/${row.slug}/meetings/${row.id}` }));
}

/**
 * Resolves plan sources to titles and links for one viewer. Tickets, pages and
 * comments go through the same access-aware loaders as todo sources; meetings
 * are scoped to the workspace. A source that is gone or unreadable is simply
 * absent from the map, and its item renders as unavailable.
 */
export async function loadPlanSources(
  ctx: Ctx,
  workspaceId: string,
  refs: { sourceType: WorkPlanSourceType; sourceId: string; plainText?: string | null }[],
): Promise<Map<string, PlanSourceRef>> {
  const out = new Map<string, PlanSourceRef>();
  // Plain-text items resolve to themselves: no lookup, no link.
  for (const ref of refs) {
    if (ref.sourceType === "text" && ref.plainText)
      out.set(sourceKey("text", ref.sourceId), { id: ref.sourceId, target: ref.plainText, href: "" });
  }
  for (const type of ["ticket", "page", "comment", "page_comment"] as const) {
    const ids = refs.filter((ref) => ref.sourceType === type).map((ref) => ref.sourceId);
    if (ids.length === 0) continue;
    for (const source of await loadSources(ctx, workspaceId, type, ids)) out.set(sourceKey(type, source.id), source);
  }
  const meetingIds = refs.filter((ref) => ref.sourceType === "meeting").map((ref) => ref.sourceId);
  for (const source of await meetingSources(workspaceId, meetingIds)) out.set(sourceKey("meeting", source.id), source);
  return out;
}
