import { notFound } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import { PageHeader } from "@/components/shell/page-header";
import { mockApi, parseIssueKey } from "@/lib/mock/api";
import { formatIssueKey } from "@/lib/utils";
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
  const workspace = await mockApi.workspace(ws);
  if (!workspace) notFound();
  const project = await mockApi.project(workspace.id, key);
  if (!project) notFound();

  const issues = await mockApi.issues(workspace.id, project.key);
  const currentUser = await mockApi.currentUser();
  const selectedParam = first(query.selected);
  const parsedSelected = selectedParam ? parseIssueKey(selectedParam) : null;
  const selectedIssue = parsedSelected
    ? issues.find((issue) => issue.projectKey === parsedSelected.projectKey && issue.number === parsedSelected.number)
    : undefined;
  const selectedKey = selectedIssue ? formatIssueKey(selectedIssue.projectKey, selectedIssue.number) : null;

  return (
    <AppFrame workspace={workspace} section="issues" breadcrumb={[workspace.name, project.key, "Issues"]} projectKey={project.key}>
      <div className="flex flex-col gap-4 p-5">
        <PageHeader title="Issues" meta={`${issues.length} issues in ${project.key}`} />
        <IssuesContent
          projectKey={project.key}
          issues={issues}
          sprints={project.sprints}
          labels={project.labels}
          currentUser={currentUser}
          selectedKey={selectedKey}
        />
      </div>
    </AppFrame>
  );
}
