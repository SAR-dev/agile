import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ReportContent } from "@/components/reports/report-content";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { getCtx } from "@/lib/permissions/ctx";
import { parseReportQuery, type ReportSearchParams } from "@/lib/reports/report-query";
import * as workspaceService from "@/lib/workspaces/service";

export const instant = false;

export default async function ReportsPage({
  params,
  searchParams,
}: {
  params: Promise<{ ws: string }>;
  searchParams: Promise<ReportSearchParams>;
}) {
  const { ws } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const query = parseReportQuery(await searchParams);
  const [t, nav] = await Promise.all([getTranslations("reports"), getTranslations("nav")]);

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("reports")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={t("title")} meta={t("meta")} />
        <ReportContent ctx={ctx} workspaceId={workspace.id} workspaceSlug={ws} query={query} />
      </div>
    </>
  );
}
