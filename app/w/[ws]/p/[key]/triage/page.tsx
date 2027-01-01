import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PageBody } from "@/components/shell/page-header";
import { ProjectPageHeader } from "@/components/shell/project-page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/format/date";
import { can } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import { countTickets } from "@/lib/tickets/read-model";
import { listTriageQueue } from "@/lib/tickets/triage";
import * as workspaceService from "@/lib/workspaces/service";
import { TriageClient } from "./triage-client";

export const instant = false;

export default async function TriagePage({ params }: { params: Promise<{ ws: string; key: string }> }) {
  const { ws, key } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  const [t, ti, nav, locale] = await Promise.all([
    getTranslations("triage"),
    getTranslations("tickets"),
    getTranslations("nav"),
    getLocale(),
  ]);
  const queue = await listTriageQueue(ctx, workspace.id, project.key).catch(() => notFound());
  const snoozedCount = await countTickets(ctx, workspace.id, project.key, { inTriage: true, triageSnoozed: "snoozed" });

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, t("title")]} />
      <ProjectPageHeader
        section="triage"
        nav={nav}
        workspaceSlug={ws}
        projectKey={project.key}
        triage={{ enabled: project.triageEnabled, count: queue.length }}
        meta={t("meta", { count: queue.length })}
        actions={
          <Button asChild variant="secondary" size="sm">
            <Link href={`/w/${ws}/p/${project.key}/tickets`}>{t("openTickets")}</Link>
          </Button>
        }
      />
      <PageBody>
        {!project.triageEnabled ? (
          <Alert variant="info">
            <AlertTitle>{t("title")}</AlertTitle>
            <AlertDescription>{t("offNote")}</AlertDescription>
          </Alert>
        ) : null}
        <TriageClient
          workspaceId={workspace.id}
          workspaceSlug={ws}
          canEdit={can(ctx, "ticket:edit", { workspaceId: workspace.id, projectId: project.id })}
          snoozedCount={snoozedCount}
          items={queue.map((ticket) => ({
            id: ticket.id,
            key: ticket.key,
            projectKey: ticket.projectKey,
            number: ticket.number,
            title: ticket.title,
            typeName: ticket.typeName,
            priority: ticket.priority,
            statusName: ticket.statusName,
            assigneeName: ticket.assignee?.name ?? ti("unassigned"),
            reporterName: ticket.reporter.name,
            canArchive: can(ctx, "ticket:delete", { workspaceId: workspace.id, projectId: project.id, ownerId: ticket.reporter.id }),
            createdLabel: formatDate(ticket.createdAt, locale),
          }))}
        />
      </PageBody>
    </>
  );
}
