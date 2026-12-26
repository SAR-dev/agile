import { and, eq } from "drizzle-orm";
import { db } from "@/db/index";
import { ticketPriority } from "@/db/schema/enums";
import { tickets } from "@/db/schema/tickets";
import { formatDate } from "@/lib/format/date";
import type { Ctx } from "@/lib/permissions/can";
import { listComponents } from "@/lib/projects/components";
import { listFields } from "@/lib/projects/fields";
import { listReleases } from "@/lib/projects/releases";
import * as projectService from "@/lib/projects/service";
import { coerceFieldValue, isStructuredQuery, parseSearchQuery } from "@/lib/search/query";
import { listForProject } from "@/lib/sprints/queries";
import { formatTicketKey } from "@/lib/utils";
import { listStatuses } from "@/lib/workspaces/statuses";
import { listTypes } from "@/lib/workspaces/ticket-types";
import { isFilterDate, isFilterId } from "./filter-model";
import { parseTicketSort } from "./pagination";
import type { TicketFilters, TicketSummary } from "./types";

/** The key of a parent filter's ticket, or null when it is not an ticket of this project. */
export async function findParentKey(ctx: Ctx, workspaceId: string, projectKey: string, id: string): Promise<string | null> {
  if (!isFilterId(id)) return null;
  const project = await projectService.getScoped(ctx, workspaceId, projectKey);
  const [row] = await db
    .select({ number: tickets.number })
    .from(tickets)
    .where(and(eq(tickets.id, id), eq(tickets.projectId, project.id)))
    .limit(1);
  return row ? formatTicketKey(project.key, row.number) : null;
}

/** Keeps `value` only when it is one of `rows`; the list is loaded only when there is a value to check. */
async function known(value: string | undefined, rows: () => Promise<string[]>): Promise<string | undefined> {
  return value && (await rows()).includes(value) ? value : undefined;
}

/**
 * URL params → structured filters for the tickets list (shared by the page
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
  /** `jql`: read `key:value` tokens in `q` as filters (Tickets list only; Board and Backlog search text). */
  options: { jql?: boolean } = {},
): Promise<{ filters: TicketFilters; filterParams: Record<string, string> }> {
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
  const priorities = filterParams.priorities?.split(",").filter((value) => (ticketPriority.enumValues as string[]).includes(value)) ?? [];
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
  const filters: TicketFilters = {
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
    sort: parseTicketSort(filterParams.sort),
  };
  return { filters, filterParams };
}

/** Plain row shape the tickets client renders; shared by the page and load-more action. */
export function toTicketListRow(ticket: TicketSummary, locale: string) {
  return {
    id: ticket.id,
    key: ticket.key,
    projectKey: ticket.projectKey,
    number: ticket.number,
    title: ticket.title,
    type: ticket.type,
    typeName: ticket.typeName,
    typeColor: ticket.typeColor,
    typeParentRule: ticket.typeParentRule,
    status: ticket.status,
    statusName: ticket.statusName,
    category: ticket.category,
    priority: ticket.priority,
    assignee: ticket.assignee,
    reporter: ticket.reporter,
    points: ticket.points,
    labels: ticket.labels.map(({ id, name, color }) => ({ id, name, color })),
    epicTitle: ticket.epicTitle,
    sprintName: ticket.sprintName,
    releaseId: ticket.releaseId,
    releaseName: ticket.releaseName,
    componentId: ticket.componentId,
    componentName: ticket.componentName,
    updatedAt: formatDate(ticket.updatedAt, locale),
    dueDate: ticket.dueDate,
    childDone: ticket.childDone,
    childTotal: ticket.childTotal,
    checklistDone: ticket.checklistDone,
    checklistTotal: ticket.checklistTotal,
    blocked: ticket.blocked,
  };
}
