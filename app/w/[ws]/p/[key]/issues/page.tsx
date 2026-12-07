import { eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { db } from "@/db/index";
import { sprints } from "@/db/schema/sprints";
import { formatDate } from "@/lib/format/date";
import { pluralize } from "@/lib/format/plural";
import * as issueService from "@/lib/issues/service";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import { formatIssueKey, parseIssueKey } from "@/lib/utils";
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
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, "Issues"]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title="Issues" meta={`${pluralize(rows.length, "issue")} in ${project.key}`} />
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
    </>
  );
}
