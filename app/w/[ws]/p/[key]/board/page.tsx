import { Target } from "lucide-react";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { SprintActions } from "@/components/board/sprint-actions";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { Progress } from "@/components/ui/progress";
import { formatDate } from "@/lib/format/date";
import { countIssues, getByKey, listIssues } from "@/lib/issues/read-model";
import type { IssueDetail, IssueSummary } from "@/lib/issues/types";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import { getActiveSprint, listForProject } from "@/lib/sprints/queries";
import { daysUntil } from "@/lib/time";
import * as workspaceService from "@/lib/workspaces/service";
import { listStatuses } from "@/lib/workspaces/statuses";
import { BoardContent, type IssueView } from "./board-client";

type Props = {
  params: Promise<{ ws: string; key: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

const ISSUE_KEY = /^[A-Z][A-Z0-9]{1,9}-\d+$/;

function first(value: string | string[] | undefined): string | null {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}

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
function toView(issue: IssueSummary, labels: { untitled: string; unassigned: string }): IssueView {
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
    epicTitle: str(r.epicTitle) || str(row(r.epic).title) || str(r.epic),
    blocked: r.blocked === true || count(r.blockedBy ?? r.blockedByCount) > 0,
    rank: str(r.rank) || null,
  };
}

export const instant = false;

export default async function BoardPage({ params, searchParams }: Props) {
  const { ws, key } = await params;
  const query = await searchParams;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  const [issueRows, sprint, sprintRows, workspaceStatuses, totalIssues] = await Promise.all([
    listIssues(ctx, workspace.id, project.key),
    getActiveSprint(ctx, workspace.id, project.key),
    listForProject(ctx, workspace.id, project.key),
    listStatuses(ctx, workspace.id),
    countIssues(ctx, workspace.id, project.key),
  ]);
  const openSprints = sprintRows.filter((row) => row.state !== "completed");
  const [t, nav, ti, tc, locale] = await Promise.all([
    getTranslations("boardPage"),
    getTranslations("nav"),
    getTranslations("issues"),
    getTranslations("common"),
    getLocale(),
  ]);
  const issues = issueRows.map((issue) => toView(issue, { untitled: tc("untitled"), unassigned: ti("unassigned") }));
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

  const selectedParam = first(query.selected);
  const selectedKey = selectedParam && ISSUE_KEY.test(selectedParam) ? selectedParam : null;
  const selectedDetail: IssueDetail | null = selectedKey ? await getByKey(ctx, workspace.id, selectedKey).catch(() => null) : null;

  const goalPercent = sprint && sprint.totalPoints > 0 ? Math.round((sprint.completedPoints / sprint.totalPoints) * 100) : 0;

  const people = [
    ...new Map(issues.flatMap((issue) => (issue.assignee ? [issue.assignee] : [])).map((person) => [person.id, person])).values(),
  ];
  const labels = [...new Set(issues.flatMap((issue) => issue.labels))].map((name) => ({ id: name, name }));

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, nav("board")]} />
      <div className="flex flex-col gap-5 p-5">
        <PageHeader
          title={sprint?.name ?? t("keyBoard", { key: project.key })}
          meta={
            sprint && meta ? (
              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>{meta.range}</span>
                <span>· {meta.points}</span>
                {meta.goal ? (
                  <span className="max-w-sm truncate" title={meta.goal}>
                    {meta.goal}
                  </span>
                ) : null}
              </span>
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
        {sprint && (sprint.goal || sprint.totalPoints > 0) ? (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card p-3">
            <Target className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <span className="min-w-0 max-w-md truncate text-sm font-medium" title={sprint.goal ?? undefined}>
              {sprint.goal ?? t("sprintProgress")}
            </span>
            <Progress
              className="min-w-40 flex-1"
              value={sprint.completedPoints}
              max={Math.max(sprint.totalPoints, 1)}
              aria-label={t("goalProgressLabel")}
            />
            <span className="text-xs text-muted-foreground">
              {t("goalProgressValue", { done: sprint.completedPoints, total: sprint.totalPoints, percent: goalPercent })}
            </span>
          </div>
        ) : null}
        <BoardContent
          workspaceId={workspace.id}
          projectKey={project.key}
          issues={issues}
          statuses={workspaceStatuses}
          people={people}
          labels={labels}
          currentUserId={ctx.userId}
          totalIssues={totalIssues}
          selectedKey={selectedKey}
          selectedDetail={selectedDetail}
          initialEpic={first(query.epic)}
        />
      </div>
    </>
  );
}
