import { Target } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { SprintActions } from "@/components/board/sprint-actions";
import { AccessRequestClient } from "@/components/projects/access-request-client";
import { ProjectIcon } from "@/components/projects/project-icon";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { Progress } from "@/components/ui/progress";
import type { CardGitStatus } from "@/lib/devlinks/card-status";
import { listCardGitStatus } from "@/lib/devlinks/service";
import { formatDate } from "@/lib/format/date";
import { can } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import { myPendingAccessRequest, projectForAccessRequest } from "@/lib/projects/access-requests";
import * as projectService from "@/lib/projects/service";
import { firstParam, searchParamsKeepRepeated, searchParamsToRecord } from "@/lib/search-params";
import { getActiveSprint, listForProject } from "@/lib/sprints/queries";
import { buildPageFilters } from "@/lib/tickets/page-filters";
import { countTickets, listTickets } from "@/lib/tickets/read-model";
import { listSavedFilters } from "@/lib/tickets/saved-filters";
import { parseBoardViewParams } from "@/lib/tickets/saved-view-params";
import type { TicketSummary } from "@/lib/tickets/types";
import { daysUntil } from "@/lib/time";
import { boardColumns } from "@/lib/workspaces/board-columns";
import { projectStatusIds } from "@/lib/workspaces/project-statuses";
import * as workspaceService from "@/lib/workspaces/service";
import { listStatuses } from "@/lib/workspaces/statuses";
import { listTypes } from "@/lib/workspaces/ticket-types";
import { listTransitionRules } from "@/lib/workspaces/transition-list";
import { BoardContent, type TicketView } from "./board-client";

type Props = {
  params: Promise<{ ws: string; key: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

const TICKET_KEY = /^[A-Z][A-Z0-9]{1,9}-\d+$/;

function row(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

function str(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function count(value: unknown): number {
  if (typeof value === "number") return value;
  if (typeof value === "string") return Number(value) || 0;
  return 0;
}

/** Normalize a service row into the plain shape the client board renders. */
function toView(
  ticket: TicketSummary,
  labels: { untitled: string; unassigned: string },
  gitStatus: Map<string, CardGitStatus>,
): TicketView {
  const r = row(ticket);
  const a = row(r.assignee);
  const keyMatch = /^([A-Z][A-Z0-9]{1,9})-(\d+)$/.exec(str(r.key));
  const assigneeId = str(a.id) || str(r.assigneeId);
  const priority = str(r.priority);
  const rawLabels = Array.isArray(r.labels) ? r.labels : Array.isArray(r.labelNames) ? r.labelNames : [];
  const labelNames = rawLabels.map((label) => (typeof label === "string" ? label : str(row(label).name))).filter(Boolean);
  return {
    id: str(r.id),
    projectKey: str(r.projectKey) || keyMatch?.[1] || "",
    number: count(r.number) || Number(keyMatch?.[2] ?? 0),
    title: str(r.title, labels.untitled),
    type: ticket.type,
    typeName: ticket.typeName,
    typeColor: ticket.typeColor,
    typeParentRule: ticket.typeParentRule,
    status: ticket.status,
    statusName: ticket.statusName,
    category: ticket.category,
    priority: priority === "highest" || priority === "high" || priority === "low" ? priority : "medium",
    assignee: assigneeId ? { id: assigneeId, name: str(a.name, str(r.assigneeName, labels.unassigned)) } : null,
    points: count(r.estimate ?? r.points),
    labels: labelNames,
    epicTitle: str(r.epicTitle) || str(row(r.epic).title) || str(r.epic),
    blocked: r.blocked === true || count(r.blockedBy ?? r.blockedByCount) > 0,
    gitStatus: gitStatus.get(ticket.id) ?? null,
    reporterId: ticket.reporter.id,
    checklistDone: ticket.checklistDone,
    checklistTotal: ticket.checklistTotal,
    rank: str(r.rank) || null,
    updatedAt: ticket.updatedAt,
  };
}

export const instant = false;

export default async function BoardPage({ params, searchParams }: Props) {
  const { ws, key } = await params;
  const query = await searchParams;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(async () => {
    // Restricted project the caller cannot open (E10): workspace members get
    // the request-access gate instead of a bare 404; everyone else 404s.
    const requestable = await projectForAccessRequest(ctx, workspace.id, key).catch(() => null);
    if (!requestable) notFound();
    const pending = await myPendingAccessRequest(ctx, workspace.id, key).catch(() => null);
    const navGate = await getTranslations("nav");
    return (
      <>
        <ShellBreadcrumb items={[workspace.name, requestable.key, navGate("board")]} />
        <div className="mx-auto w-full max-w-xl p-5">
          <AccessRequestClient
            workspaceId={workspace.id}
            projectKey={requestable.key}
            projectName={requestable.name}
            homeHref={`/w/${ws}`}
            pending={pending !== null}
          />
        </div>
      </>
    );
  });
  if (!("id" in project)) return project;

  // Sprint scope + persisted filters (A9): URL params drive the same
  // server-side filter model as the tickets list.
  const sprintRows = await listForProject(ctx, workspace.id, project.key);
  const hasActiveSprint = sprintRows.some((row) => row.state === "active");
  const rawParams = searchParamsToRecord(query);
  const view = parseBoardViewParams(searchParamsKeepRepeated(query), hasActiveSprint);
  const boardLabels = await projectService.listLabels(ctx, workspace.id, project.key).catch(() => []);
  const builderParams = { ...rawParams };
  delete builderParams.assignee;
  delete builderParams.type;
  delete builderParams.label;
  delete builderParams.epic;
  delete builderParams.group;
  delete builderParams.scope;
  delete builderParams.mine;
  const { filters } = await buildPageFilters(ctx, workspace.id, project.key, builderParams);
  if (view.labels.length > 0) {
    const found = boardLabels.filter((label) => view.labels.includes(label.name)).map((label) => label.id);
    // Only unknown names: match nothing, as the browser filter does.
    filters.labelIds = found.length > 0 ? found : ["00000000-0000-4000-8000-000000000000"];
  }
  filters.assigneeIds = view.mine ? [...view.assigneeIds, ctx.userId] : view.assigneeIds;
  filters.types = view.types;
  delete filters.sprintId;
  delete filters.sprintState;
  if (view.scope === "backlog") filters.sprintId = null;
  if (view.scope === "active") filters.sprintState = "active";

  const [ticketRows, sprint, workspaceStatuses, totalTickets, savedViews, members, ticketTypes, transitions, workflowStatusIds] =
    await Promise.all([
      listTickets(ctx, workspace.id, project.key, { ...filters, limit: 200 }),
      getActiveSprint(ctx, workspace.id, project.key),
      listStatuses(ctx, workspace.id),
      countTickets(ctx, workspace.id, project.key, filters),
      listSavedFilters(ctx, workspace.id, project.id).catch(() => []),
      workspaceService.listMembers(ctx, ws).catch(() => []),
      listTypes(ctx, workspace.id),
      listTransitionRules(ctx, workspace.id, project.id),
      projectStatusIds(workspace.id, project.id),
    ]);
  const openSprints = sprintRows.filter((row) => row.state !== "completed");
  const [t, nav, ti, tc, locale] = await Promise.all([
    getTranslations("boardPage"),
    getTranslations("nav"),
    getTranslations("tickets"),
    getTranslations("common"),
    getLocale(),
  ]);
  const gitStatus = await listCardGitStatus(
    workspace.id,
    ticketRows.map((ticket) => ticket.id),
  );
  const tickets = ticketRows.map((ticket) => toView(ticket, { untitled: tc("untitled"), unassigned: ti("unassigned") }, gitStatus));
  let meta: { range: string; points: string; goal: string | null } | null = null;
  if (sprint) {
    const start = formatDate(sprint.startDate, locale);
    const end = formatDate(sprint.endDate, locale);
    const rawDays = daysUntil(sprint.endDate);
    const left = rawDays === null ? null : Math.max(0, rawDays);
    const parts: string[] = [];
    if (sprint.startDate && sprint.endDate) parts.push(t("sprintRange", { start, end }));
    else if (sprint.endDate) parts.push(t("ends", { date: end }));
    if (left !== null) parts.push(t("daysLeft", { count: left }));
    parts.push(t("points", { done: sprint.completedPoints, total: sprint.totalPoints }));
    meta = { range: parts.slice(0, -1).join(" · "), points: parts.at(-1) ?? "", goal: sprint.goal };
  }

  const selectedParam = firstParam(query.selected);
  // Format-only validation: the sheet fetches and authorizes the ticket
  // itself, so no server round trip is needed just to derive the key.
  const initialSelectedKey = selectedParam && TICKET_KEY.test(selectedParam) ? selectedParam : null;

  const goalPercent =
    sprint && sprint.totalPoints > 0 ? Math.min(100, Math.max(0, Math.round((sprint.completedPoints / sprint.totalPoints) * 100))) : 0;

  const people = members.map((member) => ({
    id: member.id,
    name: member.name,
    avatarUrl: member.avatarUrl ?? null,
    deactivated: member.deactivatedAt !== null,
  }));
  const labels = boardLabels.map((label) => ({ id: label.id, name: label.name }));
  const scopedSprint = view.scope === "active" ? sprint : null;

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, nav("board")]} />
      <div className="flex flex-col gap-5 p-5">
        <PageHeader
          icon={<ProjectIcon projectId={project.id} projectKey={project.key} iconKey={project.iconKey} className="size-6" />}
          title={scopedSprint?.name ?? t("keyBoard", { key: project.key })}
          meta={
            scopedSprint && meta ? (
              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>{meta.range}</span>
                <span>· {meta.points}</span>
                {meta.goal ? (
                  <span className="max-w-sm truncate" title={meta.goal}>
                    {meta.goal}
                  </span>
                ) : null}
              </span>
            ) : view.scope === "backlog" ? (
              <span>{t("scopeBacklog")}</span>
            ) : view.scope === "all" ? (
              <span>{t("scopeAll")}</span>
            ) : (
              <span>{t("noActiveSprint")}</span>
            )
          }
          actions={
            <SprintActions
              workspaceId={workspace.id}
              projectKey={project.key}
              sprints={openSprints.map((row) => ({ id: row.id, name: row.name, state: row.state }))}
              incompleteCount={sprint?.incompleteCount ?? 0}
            />
          }
        />
        {scopedSprint && (scopedSprint.goal || scopedSprint.totalPoints > 0) ? (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-3">
            <Target className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0 max-w-md truncate text-sm font-medium" title={scopedSprint.goal ?? undefined}>
              {scopedSprint.goal ?? t("sprintProgress")}
            </span>
            <Progress
              className="min-w-40 flex-1"
              value={scopedSprint.completedPoints}
              max={Math.max(scopedSprint.totalPoints, 1)}
              aria-label={t("goalProgressLabel")}
            />
            <span className="text-xs text-muted-foreground">
              {t("goalProgressValue", { done: scopedSprint.completedPoints, total: scopedSprint.totalPoints, percent: goalPercent })}
            </span>
          </div>
        ) : null}
        <BoardContent
          workspaceId={workspace.id}
          workspaceSlug={workspace.slug}
          projectId={project.id}
          projectKey={project.key}
          tickets={tickets}
          statuses={boardColumns(workspaceStatuses, workflowStatusIds, tickets)}
          transitions={transitions}
          people={people}
          labels={labels}
          ticketTypes={ticketTypes.map((type) => ({ key: type.key, name: type.name }))}
          currentUserId={ctx.userId}
          canCreate={can(ctx, "ticket:create", { workspaceId: workspace.id, projectId: project.id })}
          totalTickets={totalTickets}
          initialSelectedKey={initialSelectedKey}
          hasActiveSprint={hasActiveSprint}
          initialFilters={{
            scope: view.scope,
            query: view.q,
            assigneeIds: view.assigneeIds,
            labels: view.labels,
            types: view.types,
            epics: view.epics,
            mine: view.mine,
            blocked: view.blocked,
            groupBy: view.groupBy,
          }}
          savedViews={savedViews.map((viewRow) => ({
            id: viewRow.id,
            name: viewRow.label,
            mine: viewRow.mine,
            params: viewRow.params,
          }))}
        />
      </div>
    </>
  );
}
