import { and, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { issuePriority } from "@/db/schema/enums";
import { issues } from "@/db/schema/issues";
import { formatDate } from "@/lib/format/date";
import type { Ctx } from "@/lib/permissions/can";
import { listComponents } from "@/lib/projects/components";
import { listFields } from "@/lib/projects/fields";
import { listReleases } from "@/lib/projects/releases";
import * as projectService from "@/lib/projects/service";
import { coerceFieldValue, isStructuredQuery, parseSearchQuery } from "@/lib/search/query";
import { listForProject } from "@/lib/sprints/queries";
import { formatIssueKey } from "@/lib/utils";
import { listTypes } from "@/lib/workspaces/issue-types";
import { listStatuses } from "@/lib/workspaces/statuses";
import { isFilterDate, isFilterId } from "./filter-model";
import { parseIssueSort } from "./pagination";
import type { IssueFilters, IssueSummary } from "./types";

/** The key of a parent filter's issue, or null when it is not an issue of this project. */
export async function findParentKey(ctx: Ctx, workspaceId: string, projectKey: string, id: string): Promise<string | null> {
  if (!isFilterId(id)) return null;
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  const [row] = await db
    .select({ number: issues.number })
    .from(issues)
    .where(and(eq(issues.id, id), eq(issues.projectId, project.id)))
    .limit(1);
  return row ? formatIssueKey(project.key, row.number) : null;
}

/** Keeps `value` only when it is one of `rows`; the list is loaded only when there is a value to check. */
async function known(value: string | undefined, rows: () => Promise<string[]>): Promise<string | undefined> {
  return value && (await rows()).includes(value) ? value : undefined;
}

/**
 * URL params → structured filters for the issues list (shared by the page
 * and the load-more action so both always execute identical filters, A2b).
 * `params` is the cleaned param record (no `selected`); `cursor` is never
 * carried in params — it travels separately as an opaque token. Malformed
 * values and ones that no longer exist are ignored, as they get no chip.
 */
export async function buildPageFilters(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  params: Record<string, string>,
  /** `jql`: read `key:value` tokens in `q` as filters (Issues list only; Board and Backlog search text). */
  options: { jql?: boolean } = {},
): Promise<{ filters: IssueFilters; filterParams: Record<string, string> }> {
  const { cursor: _cursor, ...filterParams } = params;
  const projectFields = await listFields(ctx, workspaceId, projectKey).catch(() => []);
  const customEquals = Object.entries(filterParams).flatMap(([name, raw]) => {
    if (!name.startsWith("cf_")) return [];
    const field = projectFields.find((row) => row.id === name.slice(3));
    if (!field) return [];
    const coerced = coerceFieldValue(field.kind, raw);
    return coerced.ok ? [{ fieldId: field.id, value: coerced.value }] : [];
  });
  const category = filterParams.category;
  const assignee = filterParams.assignee;
  const labelParam = filterParams.label?.split(",").filter(isFilterId) ?? [];
  const priorities = filterParams.priorities?.split(",").filter((value) => (issuePriority.enumValues as string[]).includes(value)) ?? [];
  const date = (value: string | undefined) => (value && isFilterDate(value) ? value : undefined);
  const ids = (rows: Promise<{ id: string }[]>) => rows.then((list) => list.map((row) => row.id));
  const [status, type, sprintId, releaseId, componentId, parentKey, labelIds] = await Promise.all([
    known(filterParams.status, async () => (await listStatuses(ctx, workspaceId, { includeArchived: true })).map((row) => row.key)),
    known(filterParams.type, async () => (await listTypes(ctx, workspaceId, { includeArchived: true })).map((row) => row.key)),
    known(filterParams.sprint, () => ids(listForProject(ctx, workspaceId, projectKey))),
    known(filterParams.release, () => ids(listReleases(ctx, workspaceId, projectKey))),
    known(filterParams.component, () => ids(listComponents(ctx, workspaceId, projectKey))),
    filterParams.parent ? findParentKey(ctx, workspaceId, projectKey, filterParams.parent) : null,
    labelParam.length > 0
      ? ids(projectService.listLabels(ctx, workspaceId, projectKey)).then((list) => labelParam.filter((id) => list.includes(id)))
      : [],
  ]);
  const parsed = options.jql && filterParams.q ? parseSearchQuery(filterParams.q) : null;
  const jql = parsed && isStructuredQuery(parsed) ? parsed : null;
  // `me` is pinned to the person asking, because a baseline re-runs its filters for others.
  if (jql?.assignee?.toLowerCase() === "me") jql.meUserId = ctx.userId;
  const filters: IssueFilters = {
    search: (jql ? jql.text : filterParams.q) || undefined,
    jql: jql ?? undefined,
    openOnly: filterParams.open === "1",
    blockedOnly: filterParams.blocked === "1",
    assigneeId: assignee === "me" ? ctx.userId : assignee && isFilterId(assignee) ? assignee : undefined,
    watchingUserId: filterParams.watching === "1" ? ctx.userId : undefined,
    type,
    status,
    category: category === "todo" || category === "doing" || category === "done" ? category : undefined,
    sprintId,
    releaseId,
    componentId,
    parentId: parentKey ? filterParams.parent : undefined,
    labelIds: labelIds.length > 0 ? labelIds : undefined,
    priorities: priorities.length > 0 ? priorities : undefined,
    dueFrom: date(filterParams.dueFrom),
    dueTo: date(filterParams.dueTo),
    dueBefore: date(filterParams.dueBefore),
    noDueDate: filterParams.due === "none",
    customEquals: customEquals.length > 0 ? customEquals : undefined,
    sort: parseIssueSort(filterParams.sort),
  };
  return { filters, filterParams };
}

/** Plain row shape the issues client renders; shared by the page and load-more action. */
export function toIssueListRow(issue: IssueSummary, locale: string) {
  return {
    id: issue.id,
    key: issue.key,
    projectKey: issue.projectKey,
    number: issue.number,
    title: issue.title,
    type: issue.type,
    typeName: issue.typeName,
    typeColor: issue.typeColor,
    typeParentRule: issue.typeParentRule,
    status: issue.status,
    statusName: issue.statusName,
    category: issue.category,
    priority: issue.priority,
    assignee: issue.assignee,
    reporter: issue.reporter,
    points: issue.points,
    labels: issue.labels.map(({ id, name, color }) => ({ id, name, color })),
    epicTitle: issue.epicTitle,
    sprintName: issue.sprintName,
    releaseId: issue.releaseId,
    releaseName: issue.releaseName,
    componentId: issue.componentId,
    componentName: issue.componentName,
    updatedAt: formatDate(issue.updatedAt, locale),
    dueDate: issue.dueDate,
    childDone: issue.childDone,
    childTotal: issue.childTotal,
    checklistDone: issue.checklistDone,
    checklistTotal: issue.checklistTotal,
    blocked: issue.blocked,
  };
}
