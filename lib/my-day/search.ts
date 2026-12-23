import { and, desc, eq, ilike, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { comments } from "@/db/schema/comments";
import { issues } from "@/db/schema/issues";
import { projects } from "@/db/schema/projects";
import { pageComments, pages, spaces } from "@/db/schema/wiki";
import { likePattern } from "@/lib/meetings/like";
import type { Ctx } from "@/lib/permissions/can";
import { globalSearch } from "@/lib/search/service";
import { loadSources } from "@/lib/todos/sources";
import type { PlanSourceRef, WorkPlanSourceType } from "./types";

export type SourceSearchHit = PlanSourceRef & { sourceType: WorkPlanSourceType };

const LIMIT = 5;
/** Comments read before the permission filter. */
const CANDIDATES = 50;

/**
 * Sources to add to a plan, searched by text: issues and pages through the
 * access-aware global search, comments filtered by the todo source loaders.
 * Every hit is something the caller can already open.
 */
export async function searchPlanSources(ctx: Ctx, workspaceId: string, workspaceSlug: string, query: string): Promise<SourceSearchHit[]> {
  const q = query.trim();
  if (!q) return [];
  const hits: SourceSearchHit[] = [];

  const search = await globalSearch(ctx, workspaceId, { q });
  for (const hit of search.issues.slice(0, LIMIT)) {
    hits.push({ sourceType: "issue", id: hit.id, target: `${hit.key} · ${hit.title}`, href: `/w/${workspaceSlug}/issues/${hit.key}` });
  }
  for (const hit of search.pages.slice(0, LIMIT)) {
    hits.push({ sourceType: "page", id: hit.id, target: hit.title, href: `/w/${workspaceSlug}/wiki/${hit.spaceKey}/${hit.id}` });
  }

  // Newest matching comments first; the loaders then drop what the caller cannot read, before the limit.
  const pattern = likePattern(q);
  const issueComments = await db
    .select({ id: comments.id, text: comments.bodyText })
    .from(comments)
    .innerJoin(issues, eq(issues.id, comments.issueId))
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(
      and(eq(projects.workspaceId, workspaceId), isNull(comments.deletedAt), isNull(issues.deletedAt), ilike(comments.bodyText, pattern)),
    )
    .orderBy(desc(comments.createdAt))
    .limit(CANDIDATES);
  const wikiComments = await db
    .select({ id: pageComments.id, text: pageComments.bodyText })
    .from(pageComments)
    .innerJoin(pages, eq(pages.id, pageComments.pageId))
    .innerJoin(spaces, eq(spaces.id, pages.spaceId))
    .where(
      and(
        eq(spaces.workspaceId, workspaceId),
        isNull(pageComments.deletedAt),
        isNull(pages.deletedAt),
        ilike(pageComments.bodyText, pattern),
      ),
    )
    .orderBy(desc(pageComments.createdAt))
    .limit(CANDIDATES);

  for (const [sourceType, rows] of [
    ["comment", issueComments],
    ["page_comment", wikiComments],
  ] as const) {
    const readable = new Map(
      (
        await loadSources(
          ctx,
          workspaceId,
          sourceType,
          rows.map((row) => row.id),
        )
      ).map((source) => [source.id, source]),
    );
    const matches = rows.flatMap((row) => {
      const source = readable.get(row.id);
      return source ? [{ sourceType, id: row.id, target: `${source.target} · ${(row.text ?? "").slice(0, 80)}`, href: source.href }] : [];
    });
    hits.push(...matches.slice(0, LIMIT));
  }
  return hits;
}
