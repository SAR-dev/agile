import { notFound } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import { mockApi, parseIssueKey } from "@/lib/mock/api";
import { formatIssueKey } from "@/lib/utils";
import { IssuePageContent } from "./issue-page-client";

type Props = { params: Promise<{ ws: string; "KEY-N": string }> };

export const instant = false;

export default async function IssuePage({ params }: Props) {
  const { ws, "KEY-N": keyParam } = await params;
  const parsed = parseIssueKey(keyParam);
  if (!parsed) notFound();
  const workspace = await mockApi.workspace(ws);
  if (!workspace) notFound();
  const issue = await mockApi.issue(workspace.id, keyParam);
  if (!issue) notFound();

  const project = await mockApi.project(workspace.id, issue.projectKey);
  const people = (await mockApi.members(workspace.id)).map((member) => member.person);
  const currentUser = await mockApi.currentUser();
  const related = (await mockApi.issues(workspace.id, issue.projectKey)).filter((item) => item.id !== issue.id);
  const key = formatIssueKey(issue.projectKey, issue.number);

  return (
    <AppFrame
      workspace={workspace}
      section="issue"
      breadcrumb={[workspace.name, project?.name ?? issue.projectKey, issue.epic ?? "Issue", key]}
      projectKey={issue.projectKey}
    >
      <div className="p-5">
        <IssuePageContent
          ws={ws}
          issue={issue}
          people={people}
          sprints={project?.sprints ?? []}
          labels={project?.labels ?? []}
          related={related}
          currentUser={currentUser}
        />
      </div>
    </AppFrame>
  );
}
