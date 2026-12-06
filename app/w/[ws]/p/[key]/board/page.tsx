import { notFound, redirect } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import { PageHeader } from "@/components/shell/page-header";
import { getByKey, type IssueDetail, type IssueSummary, listIssues } from "@/lib/issues/service";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import * as workspaceService from "@/lib/workspaces/service";
import { BoardContent, type IssueView } from "./board-client";
import { CompleteSprintButton } from "./board-overlays-client";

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

// Phase 8: sprint metadata is still mocked. Issues are grouped by status only,
// so this header is decorative until the sprints service replaces it.
const MOCK_ACTIVE_SPRINT = {
  name: "Demo Sprint 1",
  startsOn: "Dec 7",
  endsOn: "Dec 21",
  daysLeft: 14,
  goal: "Get the demo ready",
};

export const instant = false;

export default async function BoardPage({ params, searchParams }: Props) {
  const { ws, key } = await params;
  const query = await searchParams;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  const issues = (await listIssues(ctx, workspace.id, project.key)).map(toView);

  const selectedParam = first(query.selected);
  const selectedKey = selectedParam && ISSUE_KEY.test(selectedParam) ? selectedParam : null;
  const selectedDetail: IssueDetail | null = selectedKey ? await getByKey(ctx, workspace.id, selectedKey).catch(() => null) : null;

  const people = [
    ...new Map(issues.flatMap((issue) => (issue.assignee ? [issue.assignee] : [])).map((person) => [person.id, person])).values(),
  ];
  const labels = [...new Set(issues.flatMap((issue) => issue.labels))].map((name) => ({ id: name, name }));

  return (
    <AppFrame
      workspace={{ slug: workspace.slug, name: workspace.name, initials: workspace.name.slice(0, 2).toUpperCase(), role: workspace.role }}
      section="board"
      breadcrumb={[workspace.name, project.key, "Board"]}
      projectKey={project.key}
    >
      <div className="flex flex-col gap-4 p-5">
        <PageHeader
          title={MOCK_ACTIVE_SPRINT.name}
          meta={
            <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <span>
                {MOCK_ACTIVE_SPRINT.startsOn} – {MOCK_ACTIVE_SPRINT.endsOn}
              </span>
              <span>· {MOCK_ACTIVE_SPRINT.daysLeft} days left</span>
              <span className="max-w-sm truncate" title={MOCK_ACTIVE_SPRINT.goal}>
                {MOCK_ACTIVE_SPRINT.goal}
              </span>
            </span>
          }
          actions={<CompleteSprintButton sprintName={MOCK_ACTIVE_SPRINT.name} incompleteCount={0} />}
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
    </AppFrame>
  );
}
