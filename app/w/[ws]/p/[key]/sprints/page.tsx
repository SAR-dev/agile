import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { StatusKey } from "@/components/ui/lozenge";
import { StatusLozenge } from "@/components/ui/lozenge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/format/date";
import { pluralize } from "@/lib/format/plural";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import * as sprintService from "@/lib/sprints/service";
import * as workspaceService from "@/lib/workspaces/service";
import { CreateSprintButton } from "./sprints-client";

type Props = { params: Promise<{ ws: string; key: string }> };

const STATE_STATUS: Record<"planned" | "active" | "completed", StatusKey> = {
  active: "in_progress",
  planned: "todo",
  completed: "done",
};

export const instant = false;

export default async function SprintsPage({ params }: Props) {
  const { ws, key } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  const sprints = await sprintService.listForProject(ctx, workspace.id, project.key);

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, "Sprints"]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title="Sprints" meta={pluralize(sprints.length, "sprint")} actions={<CreateSprintButton />} />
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
                <TableHead>
                  <span className="sr-only">Action</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sprints.map((sprint) => {
                const isReport = sprint.state === "completed";
                const href = isReport ? `/w/${ws}/p/${project.key}/sprints/${sprint.id}` : `/w/${ws}/p/${project.key}/backlog`;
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
                      {formatDate(sprint.startDate)} – {formatDate(sprint.endDate)}
                    </TableCell>
                    <TableCell className="max-w-xs truncate text-xs text-muted-foreground">{sprint.goal ?? "—"}</TableCell>
                    <TableCell className="font-mono text-xs">{sprint.issueCount}</TableCell>
                    <TableCell className="font-mono text-xs">{sprint.pointsCommitted}</TableCell>
                    <TableCell className="font-mono text-xs">{sprint.pointsCompleted}</TableCell>
                    <TableCell className="font-mono text-xs">{sprint.openCount}</TableCell>
                    <TableCell>
                      <Button asChild variant="link" size="sm">
                        <Link href={href}>{isReport ? "Report" : "Plan"}</Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </div>
    </>
  );
}
