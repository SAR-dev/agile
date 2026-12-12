import { formatDate } from "@/lib/format/date";
import type { Ctx } from "@/lib/permissions/can";
import { listFields } from "@/lib/projects/fields";
import { coerceFieldValue } from "@/lib/search/query";
import { parseIssueSort } from "./pagination";
import type { IssueFilters, IssueSummary } from "./types";

/**
 * URL params → structured filters for the issues list (shared by the page
 * and the load-more action so both always execute identical filters, A2b).
 * `params` is the cleaned param record (no `selected`); `cursor` is never
 * carried in params — it travels separately as an opaque token.
 */
export async function buildPageFilters(
  ctx: Ctx,
  workspaceId: string,
  projectKey: string,
  params: Record<string, string>,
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
  const filters: IssueFilters = {
    search: filterParams.q || undefined,
    openOnly: filterParams.open === "1",
    blockedOnly: filterParams.blocked === "1",
    assigneeId: filterParams.assignee === "me" ? ctx.userId : (filterParams.assignee ?? undefined),
    watchingUserId: filterParams.watching === "1" ? ctx.userId : undefined,
    type: filterParams.type || undefined,
    status: filterParams.status || undefined,
    category: category === "todo" || category === "doing" || category === "done" ? category : undefined,
    sprintId: filterParams.sprint || undefined,
    releaseId: filterParams.release || undefined,
    componentId: filterParams.component || undefined,
    parentId: filterParams.parent || undefined,
    labelIds: filterParams.label ? filterParams.label.split(",").filter(Boolean) : undefined,
    priorities: filterParams.priorities ? filterParams.priorities.split(",").filter(Boolean) : undefined,
    dueFrom: filterParams.dueFrom || undefined,
    dueTo: filterParams.dueTo || undefined,
    dueBefore: filterParams.dueBefore || undefined,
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
