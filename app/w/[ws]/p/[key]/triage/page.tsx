import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { formatDate } from "@/lib/format/date";
import { countIssues } from "@/lib/issues/read-model";
import { listTriageQueue } from "@/lib/issues/triage";
import { can } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import * as workspaceService from "@/lib/workspaces/service";
import { TriageClient } from "./triage-client";

export const instant = false;

export default async function TriagePage({ params }: { params: Promise<{ ws: string; key: string }> }) {
  const { ws, key } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  const [t, ti, locale] = await Promise.all([getTranslations("triage"), getTranslations("issues"), getLocale()]);
  const queue = await listTriageQueue(ctx, workspace.id, project.key).catch(() => notFound());
  const snoozedCount = await countIssues(ctx, workspace.id, project.key, { inTriage: true, triageSnoozed: "snoozed" });

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, t("title")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader
          title={t("title")}
          meta={t("meta", { count: queue.length })}
          actions={
            <Button asChild variant="secondary" size="sm">
              <Link href={`/w/${ws}/p/${project.key}/issues`}>{t("openIssues")}</Link>
            </Button>
          }
        />
        {!project.triageEnabled ? (
          <Alert variant="info">
            <AlertTitle>{t("title")}</AlertTitle>
            <AlertDescription>{t("offNote")}</AlertDescription>
          </Alert>
        ) : null}
        <TriageClient
          workspaceId={workspace.id}
          workspaceSlug={ws}
          canEdit={can(ctx, "issue:edit", { workspaceId: workspace.id, projectId: project.id })}
          snoozedCount={snoozedCount}
          items={queue.map((issue) => ({
            id: issue.id,
            key: issue.key,
            projectKey: issue.projectKey,
            number: issue.number,
            title: issue.title,
            typeName: issue.typeName,
            priority: issue.priority,
            statusName: issue.statusName,
            assigneeName: issue.assignee?.name ?? ti("unassigned"),
            reporterName: issue.reporter.name,
            createdLabel: formatDate(issue.createdAt, locale),
          }))}
        />
      </div>
    </>
  );
}
