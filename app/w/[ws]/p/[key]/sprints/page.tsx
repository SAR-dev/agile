import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { CapacityMeter } from "@/components/board/capacity-meter";
import { CumulativeFlowChart, VelocityChart } from "@/components/board/lazy-charts";
import { PageBody } from "@/components/shell/page-header";
import { ProjectPageHeader } from "@/components/shell/project-page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { EmptyState } from "@/components/ui/empty-state";
import type { StatusCategory } from "@/components/ui/lozenge";
import { StatusLozenge } from "@/components/ui/lozenge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
      <ProjectPageHeader
        section="sprints"
        nav={nav}
        workspaceSlug={ws}
        projectKey={project.key}
        wide
        meta={t("sprintCount", { count: sprints.length })}
        actions={<CreateSprintButton workspaceId={workspace.id} projectKey={project.key} />}
      />
      <PageBody wide>
        {sprints.length === 0 ? (
          <EmptyState title={t("noSprints")} action={<CreateSprintButton workspaceId={workspace.id} projectKey={project.key} />} />
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("columnSprint")}</TableHead>
                <TableHead>{t("columnState")}</TableHead>
                <TableHead>{t("columnDates")}</TableHead>
                <TableHead>{t("columnTickets")}</TableHead>
                <TableHead>{t("columnPoints")}</TableHead>
                <TableHead>
                  <span className="sr-only">{t("columnAction")}</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sprints.map((sprint) => {
                const href =
                  sprint.state === "completed" ? `/w/${ws}/p/${project.key}/sprints/${sprint.id}` : `/w/${ws}/p/${project.key}/backlog`;
                return (
                  <TableRow key={sprint.id} className="h-12">
                    <TableCell className="max-w-sm">
                      <Link href={href} className="font-medium hover:text-primary hover:underline">
                        {sprint.name}
                      </Link>
                      {sprint.goal ? (
                        <p className="truncate text-xs text-muted-foreground" title={sprint.goal}>
                          {sprint.goal}
                        </p>
                      ) : null}
                    </TableCell>
                    <TableCell>
                      <StatusLozenge category={STATE_STATUS[sprint.state]} />
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {formatDate(sprint.startDate, locale)} – {formatDate(sprint.endDate, locale)}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {t("ticketSummary", { total: sprint.ticketCount, open: sprint.openCount })}
                    </TableCell>
                    <TableCell className="text-xs text-muted-foreground">
                      {t("pointSummary", { done: sprint.pointsCompleted, total: sprint.pointsCommitted })}
                    </TableCell>
                    <TableCell>
                      <SprintRowActions
                        workspaceId={workspace.id}
                        workspaceSlug={ws}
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
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}

        <Tabs defaultValue="velocity" className="rounded-lg border border-border bg-card p-4">
          <TabsList>
            <TabsTrigger value="velocity">{t("velocityTitle")}</TabsTrigger>
            <TabsTrigger value="flow">{t("flowTitle")}</TabsTrigger>
          </TabsList>
          <TabsContent value="velocity" className="flex flex-col gap-3">
            {capacitySprint ? (
              <div className="mt-2">
                <CapacityMeter committed={capacitySprint.pointsCommitted} velocity={velocityAverage} />
              </div>
            ) : null}
            {velocity.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("velocityEmpty")}</p>
            ) : (
              <VelocityChart
                data={velocity.slice(-12).map((point) => ({ name: point.name, points: point.points, tickets: point.tickets }))}
              />
            )}
          </TabsContent>
          <TabsContent value="flow">
            {flow.every((point) => point.todo + point.doing + point.done === 0) ? (
              <p className="text-sm text-muted-foreground">{t("flowEmpty")}</p>
            ) : (
              <CumulativeFlowChart data={flow.map((point) => ({ ...point, day: formatDate(point.day, locale) }))} />
            )}
          </TabsContent>
        </Tabs>
      </PageBody>
    </>
  );
}
