import { notFound } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import { PageHeader } from "@/components/shell/page-header";
import { mockApi, parseIssueKey } from "@/lib/mock/api";
import { formatIssueKey } from "@/lib/utils";
import { BacklogActions } from "./backlog-actions-client";
import { BacklogContent } from "./backlog-client";

type Props = {
  params: Promise<{ ws: string; key: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

function first(value: string | string[] | undefined): string | null {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}

export const instant = false;

export default async function BacklogPage({ params, searchParams }: Props) {
  const { ws, key } = await params;
  const query = await searchParams;
  const workspace = await mockApi.workspace(ws);
  if (!workspace) notFound();
  const project = await mockApi.project(workspace.id, key);
  if (!project) notFound();

  const issues = await mockApi.issues(workspace.id, project.key);
  const currentUser = await mockApi.currentUser();
  const activeSprint = project.sprints.find((sprint) => sprint.state === "active") ?? null;
  const incomplete = activeSprint ? issues.filter((issue) => issue.sprintId === activeSprint.id && issue.status !== "done").length : 0;
  const selectedParam = first(query.selected);
  const parsedSelected = selectedParam ? parseIssueKey(selectedParam) : null;
  const selectedIssue = parsedSelected
    ? issues.find((issue) => issue.projectKey === parsedSelected.projectKey && issue.number === parsedSelected.number)
    : undefined;
  const selectedKey = selectedIssue ? formatIssueKey(selectedIssue.projectKey, selectedIssue.number) : null;

  return (
    <AppFrame workspace={workspace} section="backlog" breadcrumb={[workspace.name, project.name, "Backlog"]} projectKey={project.key}>
      <div className="flex flex-col gap-4 p-5">
        <PageHeader
          title="Backlog"
          meta={`${issues.length} issues · ${issues.reduce((sum, issue) => sum + issue.points, 0)} points`}
          actions={<BacklogActions activeSprintName={activeSprint?.name ?? null} incompleteCount={incomplete} />}
        />
        <BacklogContent
          projectKey={project.key}
          sprints={project.sprints}
          issues={issues}
          currentUser={currentUser}
          selectedKey={selectedKey}
          initialEpic={first(query.epic)}
        />
      </div>
    </AppFrame>
  );
}
