import { notFound, redirect } from "next/navigation";
import { SprintActions } from "@/components/board/sprint-actions";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { getByKey, type IssueDetail, type IssueSummary, listIssues } from "@/lib/issues/service";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import { type ActiveSprintView, getActiveSprint, listForProject } from "@/lib/sprints/service";
import * as workspaceService from "@/lib/workspaces/service";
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
function toView(issue: IssueSummary): IssueView {
  const r = row(issue);
  const a = row(r.assignee);
  const keyMatch = /^([A-Z][A-Z0-9]{1,9})-(\d+)$/.exec(str(r.key));
  const assigneeId = str(a.id) || str(r.assigneeId);
  const type = str(r.type);
  const status = str(r.status);
  const priority = str(r.priority);
  const rawLabels = Array.isArray(r.labels) ? r.labels : Array.isArray(r.labelNames) ? r.labelNames : [];
  const labels = rawLabels.map((label) => (typeof label === "string" ? label : str(row(label).name))).filter(Boolean);
  return {
    id: str(r.id),
    projectKey: str(r.projectKey) || keyMatch?.[1] || "",
    number: count(r.number) || Number(keyMatch?.[2] ?? 0),
    title: str(r.title, "Untitled"),
    type: type === "story" || type === "bug" || type === "epic" ? type : "task",
    status: status === "in_progress" || status === "done" ? status : "todo",
    priority: priority === "highest" || priority === "high" || priority === "low" ? priority : "medium",
    assignee: assigneeId ? { id: assigneeId, name: str(a.name, str(r.assigneeName, "Unassigned")) } : null,
    points: count(r.estimate ?? r.points),
    labels,
    epicTitle: str(r.epicTitle) || str(row(r.epic).title) || str(r.epic),
    blocked: r.blocked === true || count(r.blockedBy ?? r.blockedByCount) > 0,
  };
}

// The header reads the project's active sprint; start and complete are wired
// through SprintActions (Phase 8).
const dateFmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" });

function formatDay(value: string | null): string | null {
  if (!value) return null;
  const parsed = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? null : dateFmt.format(parsed);
}

function daysLeft(endDate: string | null): number | null {
  if (!endDate) return null;
  const end = Date.parse(`${endDate}T00:00:00Z`);
  if (Number.isNaN(end)) return null;
  const today = Date.now();
  return Math.max(0, Math.ceil((end - today) / 86_400_000));
}

function sprintMeta(sprint: ActiveSprintView) {
  const start = formatDay(sprint.startDate);
  const end = formatDay(sprint.endDate);
  const left = daysLeft(sprint.endDate);
  const parts: string[] = [];
  if (start && end) parts.push(`${start} – ${end}`);
  else if (end) parts.push(`Ends ${end}`);
  if (left !== null) parts.push(`${left} days left`);
  parts.push(`${sprint.completedPoints}/${sprint.totalPoints} pts`);
  return { range: parts.slice(0, -1).join(" · "), points: parts.at(-1) ?? "", goal: sprint.goal };
}

export const instant = false;

export default async function BoardPage({ params, searchParams }: Props) {
  const { ws, key } = await params;
  const query = await searchParams;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  const [issueRows, sprint, sprintRows] = await Promise.all([
    listIssues(ctx, workspace.id, project.key),
    getActiveSprint(ctx, workspace.id, project.key),
    listForProject(ctx, workspace.id, project.key),
  ]);
  const openSprints = sprintRows.filter((row) => row.state !== "completed");
  const issues = issueRows.map(toView);
  const meta = sprint ? sprintMeta(sprint) : null;

  const selectedParam = first(query.selected);
  const selectedKey = selectedParam && ISSUE_KEY.test(selectedParam) ? selectedParam : null;
  const selectedDetail: IssueDetail | null = selectedKey ? await getByKey(ctx, workspace.id, selectedKey).catch(() => null) : null;

  const people = [
    ...new Map(issues.flatMap((issue) => (issue.assignee ? [issue.assignee] : [])).map((person) => [person.id, person])).values(),
  ];
  const labels = [...new Set(issues.flatMap((issue) => issue.labels))].map((name) => ({ id: name, name }));

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, "Board"]} />
      <div className="flex flex-col gap-5 p-5">
        <PageHeader
          title={sprint?.name ?? `${project.key} board`}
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
              <span>No active sprint — plan one from the Sprints page.</span>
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
        <BoardContent
          workspaceId={workspace.id}
          projectKey={project.key}
          issues={issues}
          people={people}
          labels={labels}
          currentUserId={ctx.userId}
          selectedKey={selectedKey}
          selectedDetail={selectedDetail}
          initialEpic={first(query.epic)}
        />
      </div>
    </>
  );
}
