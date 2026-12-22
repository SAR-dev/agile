import { and, eq, ilike, isNull } from "drizzle-orm";
import { db } from "@/db/index";
import { comments } from "@/db/schema/comments";
import { issues } from "@/db/schema/issues";
import { projects } from "@/db/schema/projects";
import { type Ctx, can } from "@/lib/permissions/can";
import { globalSearch } from "@/lib/search/service";
import { formatIssueKey } from "@/lib/utils";
import type { PlanSourceRef, WorkPlanSourceType } from "./types";

export type SourceSearchHit = PlanSourceRef & { sourceType: WorkPlanSourceType };

const LIMIT = 5;

/**
 * Sources to add to a plan, searched by text: issues and pages through the
 * access-aware global search, issue comments with the same project check.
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

  const commentRows = await db
    .select({
      id: comments.id,
      bodyText: comments.bodyText,
      author: comments.authorId,
      issueId: issues.id,
      number: issues.number,
      title: issues.title,
      projectId: projects.id,
      projectKey: projects.key,
    })
    .from(comments)
    .innerJoin(issues, eq(issues.id, comments.issueId))
    .innerJoin(projects, eq(projects.id, issues.projectId))
    .where(
      and(eq(projects.workspaceId, workspaceId), isNull(comments.deletedAt), isNull(issues.deletedAt), ilike(comments.bodyText, `%${q}%`)),
    )
    .limit(LIMIT);
  for (const row of commentRows) {
    if (!can(ctx, "issue:view", { workspaceId, projectId: row.projectId })) continue;
    const key = formatIssueKey(row.projectKey, row.number);
    const snippet = (row.bodyText ?? "").slice(0, 80);
    hits.push({
      sourceType: "comment",
      id: row.id,
      target: `${key} · ${snippet}`,
      href: `/w/${workspaceSlug}/issues/${key}?comment=${row.id}#comment-${row.id}`,
    });
  }
  return hits;
}
