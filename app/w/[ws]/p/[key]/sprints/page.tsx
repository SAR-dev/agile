import Link from "next/link";
import { notFound } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import { PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { StatusKey } from "@/components/ui/lozenge";
import { StatusLozenge } from "@/components/ui/lozenge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate, mockApi } from "@/lib/mock/api";
import type { Sprint } from "@/lib/mock/types";
import { CreateSprintButton } from "./sprints-client";

type Props = { params: Promise<{ ws: string; key: string }> };

const STATE_STATUS: Record<Sprint["state"], StatusKey> = {
  active: "in_progress",
  future: "todo",
  completed: "done",
};

export const instant = false;

export default async function SprintsPage({ params }: Props) {
  const { ws, key } = await params;
  const workspace = await mockApi.workspace(ws);
  if (!workspace) notFound();
  const project = await mockApi.project(workspace.id, key);
  if (!project) notFound();
  const sprints = project.sprints;

  return (
    <AppFrame workspace={workspace} section="sprints" breadcrumb={[workspace.name, project.key, "Sprints"]} projectKey={project.key}>
      <div className="flex flex-col gap-4 p-5">
        <PageHeader title="Sprints" meta={`${sprints.length} sprints`} actions={<CreateSprintButton />} />
        {sprints.length === 0 ? (
          <EmptyState title="No sprints yet. Create one and plan issues in the backlog." action={<CreateSprintButton />} />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Sprint</TableHead>
                <TableHead>State</TableHead>
                <TableHead>Dates</TableHead>
                <TableHead>Goal</TableHead>
                <TableHead>Issues</TableHead>
                <TableHead>Committed</TableHead>
                <TableHead>Completed</TableHead>
                <TableHead>Open</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sprints.map((sprint) => {
                const href =
                  sprint.state === "completed" ? `/w/${ws}/p/${project.key}/sprints/${sprint.id}` : `/w/${ws}/p/${project.key}/backlog`;
                return (
                  <TableRow key={sprint.id}>
                    <TableCell>
                      <Link href={href} className="font-medium hover:text-primary hover:underline">
                        {sprint.name}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <StatusLozenge status={STATE_STATUS[sprint.state]} />
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDate(sprint.startsOn)} – {formatDate(sprint.endsOn)}
                    </TableCell>
                    <TableCell className="max-w-xs truncate text-xs text-muted-foreground">{sprint.goal}</TableCell>
                    <TableCell className="font-mono text-xs">{sprint.issueCount}</TableCell>
                    <TableCell className="font-mono text-xs">{sprint.pointsCommitted}</TableCell>
                    <TableCell className="font-mono text-xs">{sprint.pointsCompleted}</TableCell>
                    <TableCell>
                      <Button asChild variant="link" size="sm">
                        <Link href={href}>{sprint.state === "completed" ? "Report" : "Plan"}</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </div>
    </AppFrame>
  );
}
