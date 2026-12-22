import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ProjectIcon } from "@/components/projects/project-icon";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { formatDate } from "@/lib/format/date";
import { epicOptions, findEpicOption, listEpics } from "@/lib/issues/epic-options";
import { buildPageFilters } from "@/lib/issues/page-filters";
import { countIssues, listIssues } from "@/lib/issues/read-model";
import { listSavedFilters } from "@/lib/issues/saved-filters";
import { parseBoardViewParams } from "@/lib/issues/saved-view-params";
import type { IssueSummary } from "@/lib/issues/types";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import { firstParam, searchParamsToRecord } from "@/lib/search-params";
import { listForProject } from "@/lib/sprints/queries";
import * as workspaceService from "@/lib/workspaces/service";
import { BacklogActions } from "./backlog-actions-client";
import { BacklogContent, type IssueView } from "./backlog-client";

type Props = {
  params: Promise<{ ws: string; key: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

const ISSUE_KEY = /^[A-Z][A-Z0-9]{1,9}-\d+$/;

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

/** Normalize a service row into the plain shape the client backlog renders. */
function toView(issue: IssueSummary, sprintId: string | null, labels: { untitled: string; unassigned: string }): IssueView {
  const r = row(issue);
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
    type: issue.type,
    typeName: issue.typeName,
    typeColor: issue.typeColor,
    typeParentRule: issue.typeParentRule,
    status: issue.status,
    statusName: issue.statusName,
    category: issue.category,
    priority: priority === "highest" || priority === "high" || priority === "low" ? priority : "medium",
    assignee: assigneeId ? { id: assigneeId, name: str(a.name, str(r.assigneeName, labels.unassigned)) } : null,
    points: count(r.estimate ?? r.points),
    labels: labelNames,
    sprintId,
    rank: typeof r.rank === "string" ? r.rank : null,
    updatedAt: issue.updatedAt,
    blocked: r.blocked === true || count(r.blockedBy ?? r.blockedByCount) > 0,
  };
}

export const instant = false;

export default async function BacklogPage({ params, searchParams }: Props) {
  const { ws, key } = await params;
  const query = await searchParams;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  // Same source as the Sprints table, so dates and state never disagree between the two views.
  // Summaries expose the sprint name, not its id, so load each section by filter.
  const sprintRows = (await listForProject(ctx, workspace.id, project.key)).filter((sprint) => sprint.state !== "completed");

  // Persisted filters (A9): same URL params + server filter model as board/issues.
  const rawParams = searchParamsToRecord(query);
  const view = parseBoardViewParams(
    rawParams,
    sprintRows.some((sprint) => sprint.state === "active"),
  );
  const boardLabels = await projectService.listLabels(ctx, workspace.id, project.key).catch(() => []);
  const builderParams = { ...rawParams };
  delete builderParams.label;
  delete builderParams.epic;
  delete builderParams.group;
  delete builderParams.scope;
  delete builderParams.mine;
  const { filters } = await buildPageFilters(ctx, workspace.id, project.key, builderParams);
  if (view.labels.length > 0) {
    const found = boardLabels.find((label) => label.name === view.labels[0]);
    filters.labelIds = [found?.id ?? "00000000-0000-4000-8000-000000000000"];
  }
  if (view.mine) filters.assigneeId = ctx.userId;
  const epics = await listEpics(ctx, workspace.id, project.key);
  const epicChoices = epicOptions(project.key, epics);
  const epic = findEpicOption(epicChoices, epics, view.epics[0]);
  if (epic) filters.ancestorId = epic.id;

  const [unscheduledRows, ...sprintIssueRows] = await Promise.all([
    listIssues(ctx, workspace.id, project.key, { ...filters, sprintId: null, limit: 200 }),
    ...sprintRows.map((sprint) => listIssues(ctx, workspace.id, project.key, { ...filters, sprintId: sprint.id, limit: 200 })),
  ]);
  const [backlogTotal, ...sprintTotals] = await Promise.all([
    countIssues(ctx, workspace.id, project.key, { ...filters, sprintId: null }),
    ...sprintRows.map((sprint) => countIssues(ctx, workspace.id, project.key, { ...filters, sprintId: sprint.id })),
  ]);
  const [savedViews, members] = await Promise.all([
    listSavedFilters(ctx, workspace.id, project.id).catch(() => []),
    workspaceService.listMembers(ctx, ws).catch(() => []),
  ]);
  const sectionTotals: Record<string, number> = {
    backlog: backlogTotal,
    ...Object.fromEntries(sprintRows.map((sprint, index) => [sprint.id, sprintTotals[index] ?? 0])),
  };
  const [t, nav, tc, ti, locale] = await Promise.all([
    getTranslations("backlog"),
    getTranslations("nav"),
    getTranslations("common"),
    getTranslations("issues"),
    getLocale(),
  ]);
  const labels = { untitled: tc("untitled"), unassigned: ti("unassigned") };
  const sprints = sprintRows.map((sprint) => ({
    id: sprint.id,
    name: sprint.name,
    startsOn: formatDate(sprint.startDate, locale),
    endsOn: formatDate(sprint.endDate, locale),
    goal: sprint.goal ?? "",
    state: sprint.state === "active" ? ("active" as const) : ("planned" as const),
  }));
  const issues = [
    ...unscheduledRows.map((issue) => toView(issue, null, labels)),
    ...sprintIssueRows.flatMap((rows, index) => rows.map((issue) => toView(issue, sprintRows[index]?.id ?? null, labels))),
  ];
  // The sprint the header's incomplete count applies to: the active one, else the first planned.
  const currentIndex = Math.max(
    0,
    sprintRows.findIndex((sprint) => sprint.state === "active"),
  );

  const selectedParam = firstParam(query.selected);
  // Format-only validation: the sheet fetches and authorizes the issue itself.
  const initialSelectedKey = selectedParam && ISSUE_KEY.test(selectedParam) ? selectedParam : null;
  // Counted without the page's filters: completing a sprint moves every unfinished issue.
  const currentSprint = sprintRows[currentIndex];
  const incomplete = currentSprint ? await countIssues(ctx, workspace.id, project.key, { sprintId: currentSprint.id, openOnly: true }) : 0;

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, nav("backlog")]} />
      <div className="flex flex-col gap-5 p-5">
        <PageHeader
          icon={<ProjectIcon projectId={project.id} projectKey={project.key} iconKey={project.iconKey} className="size-6" />}
          title={nav("backlog")}
          meta={t("meta", {
            issues: unscheduledRows.length,
            points: unscheduledRows.reduce((sum, issue) => sum + (issue.points ?? 0), 0),
          })}
          actions={
            <BacklogActions
              workspaceId={workspace.id}
              projectKey={project.key}
              sprints={sprintRows.map((sprint) => ({ id: sprint.id, name: sprint.name, state: sprint.state }))}
              incompleteCount={incomplete}
            />
          }
        />
        <BacklogContent
          workspaceId={workspace.id}
          projectId={project.id}
          projectKey={project.key}
          sprints={sprints}
          issues={issues}
          sectionTotals={sectionTotals}
          workspaceSlug={ws}
          initialSelectedKey={initialSelectedKey}
          initialFilters={{
            q: view.q,
            assigneeId: view.assigneeIds[0] ?? "",
            label: view.labels[0] ?? "",
            type: view.types[0] ?? "",
            epic: epic?.value ?? "",
            mine: view.mine,
            blocked: view.blocked,
          }}
          people={members.map((member) => ({ id: member.id, name: member.name }))}
          labelOptions={boardLabels.map((label) => ({ id: label.id, name: label.name }))}
          epicOptions={epicChoices.map(({ value, label }) => ({ value, label }))}
          savedViews={savedViews.map((saved) => ({
            id: saved.id,
            name: saved.label,
            mine: saved.mine,
            params: saved.params,
          }))}
        />
      </div>
    </>
  );
}
