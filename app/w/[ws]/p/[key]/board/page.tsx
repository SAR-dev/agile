import { notFound } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import { PageHeader } from "@/components/shell/page-header";
import { formatDate, mockApi, parseIssueKey } from "@/lib/mock/api";
import { formatIssueKey } from "@/lib/utils";
import { BoardContent } from "./board-client";
import { CompleteSprintButton } from "./board-overlays-client";

type Props = {
  params: Promise<{ ws: string; key: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

function first(value: string | string[] | undefined): string | null {
  return Array.isArray(value) ? (value[0] ?? null) : (value ?? null);
}

export const instant = false;

export default async function BoardPage({ params, searchParams }: Props) {
  const { ws, key } = await params;
  const query = await searchParams;
  const workspace = await mockApi.workspace(ws);
  if (!workspace) notFound();
  const project = await mockApi.project(workspace.id, key);
  if (!project) notFound();

  const issues = await mockApi.issues(workspace.id, project.key);
  const people = (await mockApi.members(workspace.id)).map((member) => member.person);
  const currentUser = await mockApi.currentUser();
  const sprint = project.sprints.find((item) => item.state === "active") ?? null;

  const selectedParam = first(query.selected);
  const parsedSelected = selectedParam ? parseIssueKey(selectedParam) : null;
  const selectedIssue = parsedSelected
    ? issues.find((issue) => issue.projectKey === parsedSelected.projectKey && issue.number === parsedSelected.number)
    : undefined;
  const selectedKey = selectedIssue ? formatIssueKey(selectedIssue.projectKey, selectedIssue.number) : null;
  const incomplete = sprint ? issues.filter((issue) => issue.sprintId === sprint.id && issue.status !== "done").length : 0;

  return (
    <AppFrame workspace={workspace} section="board" breadcrumb={[workspace.name, project.name, "Board"]} projectKey={project.key}>
      <div className="flex flex-col gap-4 p-5">
        <PageHeader
          title={sprint?.name ?? "Board"}
          meta={
            sprint ? (
              <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span>
                  {formatDate(sprint.startsOn)} – {formatDate(sprint.endsOn)}
                </span>
                <span>· {sprint.daysLeft} days left</span>
                <span className="max-w-sm truncate" title={sprint.goal}>
                  {sprint.goal}
                </span>
              </span>
            ) : (
              "No active sprint"
            )
          }
          actions={<CompleteSprintButton sprintName={sprint?.name ?? "Sprint"} incompleteCount={incomplete} disabled={!sprint} />}
        />
        <BoardContent
          ws={ws}
          projectKey={project.key}
          sprint={sprint}
          issues={issues}
          people={people}
          labels={project.labels}
          currentUser={currentUser}
          selectedKey={selectedKey}
          initialEpic={first(query.epic)}
        />
      </div>
    </AppFrame>
  );
}
