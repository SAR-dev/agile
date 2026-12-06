import { notFound, redirect } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import { PageHeader } from "@/components/shell/page-header";
import { getByKey, type IssueDetail, type IssueSummary, listIssues } from "@/lib/issues/service";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import * as workspaceService from "@/lib/workspaces/service";
import { BacklogActions } from "./backlog-actions-client";
import { BacklogContent, type IssueView } from "./backlog-client";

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

/** Normalize a service row into the plain shape the client backlog renders. */
function toView(issue: IssueSummary, sprintId: string | null): IssueView {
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
    sprintId,
    blocked: r.blocked === true || count(r.blockedBy ?? r.blockedByCount) > 0,
  };
}

// Phase 8: sprint metadata is still mocked. The id is the seeded demo sprint so
// drag-to-sprint works in the demo workspace; a sprints service will replace it.
const MOCK_SPRINTS = [
  {
    id: "00000000-0000-4000-8000-000000000050",
    name: "Demo Sprint 1",
    startsOn: "Dec 7",
    endsOn: "Dec 21",
    goal: "Get the demo ready",
    state: "planned" as const,
  },
];

export const instant = false;

export default async function BacklogPage({ params, searchParams }: Props) {
  const { ws, key } = await params;
  const query = await searchParams;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  // Summaries expose the sprint name, not its id, so load each section by filter.
  // Phase 8 replaces the mocked sprint descriptor with a real sprint service.
  const [unscheduledRows, scheduledRows] = await Promise.all([
    listIssues(ctx, workspace.id, project.key, { sprintId: null }),
    listIssues(ctx, workspace.id, project.key, { sprintId: MOCK_SPRINTS[0]?.id ?? "" }),
  ]);
  const issues = [
    ...unscheduledRows.map((issue) => toView(issue, null)),
    ...scheduledRows.map((issue) => toView(issue, MOCK_SPRINTS[0]?.id ?? null)),
  ];

  const selectedParam = first(query.selected);
  const selectedKey = selectedParam && ISSUE_KEY.test(selectedParam) ? selectedParam : null;
  const selectedDetail: IssueDetail | null = selectedKey ? await getByKey(ctx, workspace.id, selectedKey).catch(() => null) : null;
  const incomplete = scheduledRows.filter((issue) => issue.status !== "done").length;

  return (
    <AppFrame
      workspace={{ slug: workspace.slug, name: workspace.name, initials: workspace.name.slice(0, 2).toUpperCase(), role: workspace.role }}
      section="backlog"
      breadcrumb={[workspace.name, project.key, "Backlog"]}
      projectKey={project.key}
    >
      <div className="flex flex-col gap-4 p-5">
        <PageHeader
          title="Backlog"
          meta={`${unscheduledRows.length} unscheduled issues · ${unscheduledRows.reduce((sum, issue) => sum + (issue.points ?? 0), 0)} points`}
          actions={<BacklogActions activeSprintName={MOCK_SPRINTS[0]?.name ?? null} incompleteCount={incomplete} />}
        />
        <BacklogContent
          workspaceId={workspace.id}
          projectKey={project.key}
          sprints={MOCK_SPRINTS}
          issues={issues}
          selectedDetail={selectedDetail}
          initialEpic={first(query.epic)}
        />
      </div>
    </AppFrame>
  );
}
