import { eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import { PageHeader } from "@/components/shell/page-header";
import { db } from "@/db/index";
import { sprints } from "@/db/schema/sprints";
import * as issueService from "@/lib/issues/service";
import { formatDate, parseIssueKey } from "@/lib/mock/api";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import { formatIssueKey } from "@/lib/utils";
import * as workspaceService from "@/lib/workspaces/service";
import { IssuesContent } from "./issues-client";

type Props = {
  params: Promise<{ ws: string; key: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

function first(value: string | string[] | undefined): string | null {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}

export const instant = false;

export default async function IssuesPage({ params, searchParams }: Props) {
  const { ws, key } = await params;
  const query = await searchParams;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());

  const [issues, members, labels, sprintRows] = await Promise.all([
    issueService.listIssues(ctx, workspace.id, project.key),
    workspaceService.listMembers(ctx, ws),
    projectService.listLabels(ctx, workspace.id, project.key),
    db
      .select({ id: sprints.id, name: sprints.name, state: sprints.state })
      .from(sprints)
      .where(eq(sprints.projectId, project.id))
      .orderBy(sprints.name),
  ]);

  const rows = issues.map((issue) => ({
    id: issue.id,
    key: issue.key,
    projectKey: issue.projectKey,
    number: issue.number,
    title: issue.title,
    type: issue.type,
    status: issue.status,
    priority: issue.priority,
    assignee: issue.assignee,
    reporter: issue.reporter,
    points: issue.points,
    labels: issue.labels.map(({ id, name }) => ({ id, name })),
    epicTitle: issue.epicTitle,
    sprintName: issue.sprintName,
    updatedAt: formatDate(issue.updatedAt),
    childDone: issue.childDone,
    childTotal: issue.childTotal,
    blocked: issue.blocked,
  }));
  const people = members.map((member) => ({ id: member.id, name: member.name }));
  const sprintOptions = sprintRows.map((sprint) => ({
    id: sprint.id,
    name: sprint.name,
    state: sprint.state === "active" ? ("active" as const) : sprint.state === "completed" ? ("completed" as const) : ("future" as const),
  }));
  const selectedParam = first(query.selected);
  const parsed = selectedParam ? parseIssueKey(selectedParam) : null;
  const selectedDetail = parsed
    ? await issueService.getByKey(ctx, workspace.id, formatIssueKey(parsed.projectKey, parsed.number)).catch(() => null)
    : null;

  return (
    <AppFrame
      workspace={{ slug: workspace.slug, name: workspace.name, initials: workspace.name.slice(0, 2).toUpperCase(), role: workspace.role }}
      section="issues"
      breadcrumb={[workspace.name, project.key, "Issues"]}
      projectKey={project.key}
    >
      <div className="flex flex-col gap-4 p-5">
        <PageHeader title="Issues" meta={`${rows.length} issues in ${project.key}`} />
        <IssuesContent
          workspaceId={workspace.id}
          ws={ws}
          projectKey={project.key}
          rows={rows}
          selectedDetail={selectedDetail}
          people={people}
          sprints={sprintOptions}
          labels={labels.map(({ id, name }) => ({ id, name }))}
        />
      </div>
    </AppFrame>
  );
}
