import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { db } from "@/db/index";
import { issueFieldValues as IFV } from "@/db/schema/issues";
import { projects as P, projectFields as PF } from "@/db/schema/projects";
import { listIssuesPage } from "@/lib/issues/read-model";
import type { IssueSummary } from "@/lib/issues/types";
import type { Ctx } from "@/lib/permissions/can";
import { evaluableFromSummary } from "./engine";
import { matchesConditions } from "./evaluate";
import { type ConditionEntry, conditionLeaves } from "./tree";

/** Issues one scheduled run acts on. */
export const SCHEDULE_ISSUE_CAP = 100;

/** Custom field values by field key, for the given issues. */
async function customValues(issueIds: string[]): Promise<Map<string, Record<string, unknown>>> {
  const byIssue = new Map<string, Record<string, unknown>>();
  if (issueIds.length === 0) return byIssue;
  const rows = await db
    .select({ issueId: IFV.issueId, key: PF.key, value: IFV.value })
    .from(IFV)
    .innerJoin(PF, eq(PF.id, IFV.fieldId))
    .where(inArray(IFV.issueId, issueIds));
  for (const row of rows) byIssue.set(row.issueId, { ...byIssue.get(row.issueId), [row.key]: row.value });
  return byIssue;
}

/**
 * The issues a scheduled rule selects, as far as its actor can see them.
 * Least recently updated first, so issues left over by the cap come up once the
 * ones acted on have changed. Triage items and archived projects are left out.
 */
export async function selectScheduledIssues(
  actorCtx: Ctx,
  workspaceId: string,
  projectId: string | null,
  conditions: ConditionEntry[],
): Promise<{ keys: string[]; leftOut: number }> {
  const [project] = projectId
    ? await db
        .select({ key: P.key })
        .from(P)
        .where(and(eq(P.id, projectId), eq(P.workspaceId, workspaceId)))
        .limit(1)
    : [];
  if (projectId && !project) return { keys: [], leftOut: 0 };
  const archived = await db
    .select({ key: P.key })
    .from(P)
    .where(and(eq(P.workspaceId, workspaceId), isNotNull(P.archivedAt)));
  const skip = new Set(archived.map((row) => row.key));
  const needsCustom = conditionLeaves(conditions).some((condition) => condition.field.startsWith("custom:"));

  const matched: IssueSummary[] = [];
  let cursor: string | undefined;
  do {
    const page = await listIssuesPage(actorCtx, workspaceId, project?.key, {
      limit: 100,
      sort: "created-asc",
      ...(cursor ? { cursor } : {}),
    });
    const custom = needsCustom ? await customValues(page.items.map((issue) => issue.id)) : new Map();
    for (const issue of page.items) {
      if (skip.has(issue.projectKey)) continue;
      const evaluable = { ...evaluableFromSummary(issue), custom: custom.get(issue.id) ?? {} };
      if (matchesConditions(evaluable, conditions)) matched.push(issue);
    }
    cursor = page.nextCursor ?? undefined;
  } while (cursor);

  matched.sort((a, b) => String(a.updatedAt).localeCompare(String(b.updatedAt)));
  return {
    keys: matched.slice(0, SCHEDULE_ISSUE_CAP).map((issue) => issue.key),
    leftOut: Math.max(0, matched.length - SCHEDULE_ISSUE_CAP),
  };
}
