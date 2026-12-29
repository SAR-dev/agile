import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { CapacityMeter } from "@/components/board/capacity-meter";
import { CumulativeFlowChart, VelocityChart } from "@/components/board/lazy-charts";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { StatusCategory } from "@/components/ui/lozenge";
import { StatusLozenge } from "@/components/ui/lozenge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatDate } from "@/lib/format/date";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import { getCumulativeFlow } from "@/lib/reports/cumulative-flow";
import { getRecentVelocityAverage, getVelocity } from "@/lib/reports/velocity";
import { listForProject } from "@/lib/sprints/queries";
import * as workspaceService from "@/lib/workspaces/service";
import { CreateSprintButton, SprintRowActions } from "./sprints-client";

type Props = { params: Promise<{ ws: string; key: string }> };

const STATE_STATUS: Record<"planned" | "active" | "completed", StatusCategory> = {
  active: "doing",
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
  const [sprints, velocity, flow, velocityAverage] = await Promise.all([
    listForProject(ctx, workspace.id, project.key),
    getVelocity(ctx, workspace.id, project.key),
    getCumulativeFlow(ctx, workspace.id, project.key, 30),
    getRecentVelocityAverage(ctx, workspace.id, project.key, 3),
  ]);
  // Capacity hint compares the sprint being worked (or planned next) against recent velocity.
  const capacitySprint = sprints.find((sprint) => sprint.state === "active") ?? sprints.find((sprint) => sprint.state === "planned");
  const [t, nav, locale] = await Promise.all([getTranslations("sprints"), getTranslations("nav"), getLocale()]);

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, nav("sprints")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader
          title={nav("sprints")}
          meta={t("sprintCount", { count: sprints.length })}
          actions={<CreateSprintButton workspaceId={workspace.id} projectKey={project.key} />}
        />
        {sprints.length === 0 ? (
          <EmptyState title={t("noSprints")} action={<CreateSprintButton workspaceId={workspace.id} projectKey={project.key} />} />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("columnSprint")}</TableHead>
                <TableHead>{t("columnState")}</TableHead>
                <TableHead>{t("columnDates")}</TableHead>
                <TableHead>{t("columnGoal")}</TableHead>
                <TableHead>{t("columnTickets")}</TableHead>
                <TableHead>{t("columnCommitted")}</TableHead>
                <TableHead>{t("columnCompleted")}</TableHead>
                <TableHead>{t("columnOpen")}</TableHead>
                <TableHead>
                  <span className="sr-only">{t("columnAction")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sprints.map((sprint) => {
                const isReport = sprint.state === "completed";
                const href = isReport ? `/w/${ws}/p/${project.key}/sprints/${sprint.id}` : `/w/${ws}/p/${project.key}/backlog`;
                const label = isReport ? t("report") : sprint.state === "active" ? nav("board") : t("plan");
                return (
                  <TableRow key={sprint.id}>
                    <TableCell>
                      <Link href={href} className="font-medium hover:text-primary hover:underline">
                        {sprint.name}
                      </Link>
                    </TableCell>
                    <TableCell>
                      <StatusLozenge category={STATE_STATUS[sprint.state]} />
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDate(sprint.startDate, locale)} – {formatDate(sprint.endDate, locale)}
                    </TableCell>
                    <TableCell className="max-w-xs truncate text-xs text-muted-foreground">{sprint.goal ?? "—"}</TableCell>
                    <TableCell className="font-mono text-xs">{sprint.ticketCount}</TableCell>
                    <TableCell className="font-mono text-xs">{sprint.pointsCommitted}</TableCell>
                    <TableCell className="font-mono text-xs">{sprint.pointsCompleted}</TableCell>
                    <TableCell className="font-mono text-xs">{sprint.openCount}</TableCell>
                    <TableCell>
                      <div className="flex items-center justify-end gap-1">
                        <Button asChild variant="link" size="sm">
                          <Link href={href}>{label}</Link>
                        </Button>
                        {!isReport ? (
                          <Button asChild variant="link" size="sm">
                            <Link href={`/w/${ws}/p/${project.key}/sprints/${sprint.id}`}>{t("report")}</Link>
                          </Button>
                        ) : null}
                        <SprintRowActions
                          workspaceId={workspace.id}
                          projectKey={project.key}
                          sprint={{
                            id: sprint.id,
                            name: sprint.name,
                            state: sprint.state,
                            startDate: sprint.startDate,
                            endDate: sprint.endDate,
                            goal: sprint.goal,
                          }}
                        />
                      </div>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}

        {capacitySprint ? (
          <div className="max-w-md">
            <CapacityMeter committed={capacitySprint.pointsCommitted} velocity={velocityAverage} />
          </div>
        ) : null}

        <section className="rounded-lg border border-border bg-card p-4">
          <h2 className="text-base font-semibold">{t("velocityTitle")}</h2>
          {velocity.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">{t("velocityEmpty")}</p>
          ) : (
            <VelocityChart
              className="mt-3"
              data={velocity.slice(-12).map((point) => ({ name: point.name, points: point.points, tickets: point.tickets }))}
            />
          )}
        </section>

        <section className="rounded-lg border border-border bg-card p-4">
          <h2 className="text-base font-semibold">{t("flowTitle")}</h2>
          {flow.every((point) => point.todo + point.doing + point.done === 0) ? (
            <p className="mt-2 text-sm text-muted-foreground">{t("flowEmpty")}</p>
          ) : (
            <CumulativeFlowChart className="mt-3" data={flow.map((point) => ({ ...point, day: formatDate(point.day, locale) }))} />
          )}
        </section>
      </div>
    </>
  );
}
