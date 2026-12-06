import { ExternalLink, ListFilter } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { EpicRow } from "@/components/board/epic-row";
import { AppFrame } from "@/components/shell/app-frame";
import { PageHeader } from "@/components/shell/page-header";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { IssueKey } from "@/components/ui/issue-meta";
import { mockApi } from "@/lib/mock/api";
import type { Issue } from "@/lib/mock/types";
import { formatIssueKey } from "@/lib/utils";
import { CreateEpicButton } from "./epics-client";

type Props = { params: Promise<{ ws: string; key: string }> };

export const instant = false;

export default async function EpicsPage({ params }: Props) {
  const { ws, key } = await params;
  const workspace = await mockApi.workspace(ws);
  if (!workspace) notFound();
  const project = await mockApi.project(workspace.id, key);
  if (!project) notFound();
  const issues = await mockApi.issues(workspace.id, project.key);

  const byEpic = new Map<string, Issue[]>();
  for (const issue of issues) {
    if (!issue.epic) continue;
    const bucket = byEpic.get(issue.epic) ?? [];
    bucket.push(issue);
    byEpic.set(issue.epic, bucket);
  }
  const epics = [...byEpic.entries()].map(([title, children], index) => ({
    title,
    children,
    number: 100 + index,
    points: children.reduce((sum, issue) => sum + issue.points, 0),
    donePoints: children.filter((issue) => issue.status === "done").reduce((sum, issue) => sum + issue.points, 0),
  }));

  return (
    <AppFrame workspace={workspace} section="epics" breadcrumb={[workspace.name, project.key, "Epics"]} projectKey={project.key}>
      <div className="flex flex-col gap-4 p-5">
        <PageHeader
          title="Epics"
          meta={
            <span className="flex items-center gap-2">
              {epics.length} epics
              <UserAvatar id={project.lead.id} name={project.lead.name} className="size-5" />
              Lead: {project.lead.name}
            </span>
          }
          actions={<CreateEpicButton />}
        />
        {epics.length === 0 ? (
          <EmptyState title="No epics yet. Add an epic to group related issues." action={<CreateEpicButton />} />
        ) : (
          <div className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card">
            {epics.map((epic) => (
              <div key={epic.title} className="flex flex-col gap-1 p-2">
                <EpicRow
                  projectKey={project.key}
                  number={epic.number}
                  title={epic.title}
                  issueCount={epic.children.length}
                  points={epic.points}
                  completedPoints={epic.donePoints}
                >
                  {epic.children.map((issue) => (
                    <Link
                      key={issue.id}
                      href={`/w/${ws}/issues/${formatIssueKey(issue.projectKey, issue.number)}`}
                      className="flex h-8 items-center gap-2 rounded-md px-1 text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/30"
                    >
                      <IssueKey projectKey={issue.projectKey} number={issue.number} />
                      <span className="min-w-0 flex-1 truncate">{issue.title}</span>
                      <ExternalLink className="size-4 text-muted-foreground" aria-hidden="true" />
                    </Link>
                  ))}
                </EpicRow>
                <div className="flex items-center gap-2 pl-9">
                  <ListFilter className="size-4 text-muted-foreground" aria-hidden="true" />
                  <span className="text-xs text-muted-foreground">Filter by epic</span>
                  <Button asChild variant="link" size="sm">
                    <Link href={`/w/${ws}/p/${project.key}/board?epic=${encodeURIComponent(epic.title)}`}>Board</Link>
                  </Button>
                  <Button asChild variant="link" size="sm">
                    <Link href={`/w/${ws}/p/${project.key}/backlog?epic=${encodeURIComponent(epic.title)}`}>Backlog</Link>
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </AppFrame>
  );
}
