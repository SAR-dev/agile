import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ReportContent } from "@/components/reports/report-content";
import { ReportViewTabs } from "@/components/reports/report-view-tabs";
import { PageBody } from "@/components/shell/page-header";
import { ProjectPageHeader } from "@/components/shell/project-page-header";
import { reportViewNavItems } from "@/components/shell/view-nav-items";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { Button } from "@/components/ui/button";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import { parseReportQuery, type ReportSearchParams } from "@/lib/reports/report-query";
import * as workspaceService from "@/lib/workspaces/service";

type Props = {
  params: Promise<{ ws: string; key: string }>;
  searchParams: Promise<ReportSearchParams>;
};

export const instant = false;

/** One project's reports: the workspace report views, scoped by the path. */
export default async function ProjectReportsPage({ params, searchParams }: Props) {
  const { ws, key } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  // getScoped asserts project:view, so a restricted project reads as not found.
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  const query = parseReportQuery(await searchParams, project.key);
  const [t, nav] = await Promise.all([getTranslations("reports"), getTranslations("nav")]);

  // Switching view keeps the applied filters.
  const filters = new URLSearchParams(
    Object.entries(query.initial).filter(([name, value]) => name !== "project" && value !== ""),
  ).toString();
  const tabs = reportViewNavItems({
    t: nav,
    basePath: `/w/${workspace.slug}/p/${project.key}/reports`,
    view: query.view,
    query: filters,
  });

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, nav("reports")]} />
      <ProjectPageHeader
        section="project-reports"
        nav={nav}
        workspaceSlug={ws}
        projectKey={project.key}
        wide
        actions={
          <Button asChild variant="secondary" size="sm">
            <Link href={`/w/${workspace.slug}/reports?view=${query.view}`}>{t("workspaceReports")}</Link>
          </Button>
        }
      />
      <PageBody wide>
        <ReportViewTabs label={t("viewsLabel")} items={tabs} />
        <ReportContent ctx={ctx} workspaceId={workspace.id} workspaceSlug={workspace.slug} query={query} projectKey={project.key} />
      </PageBody>
    </>
  );
}
