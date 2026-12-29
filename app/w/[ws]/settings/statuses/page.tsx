import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { ReadOnlyNotice } from "@/components/system/info-box";
import { getCtx } from "@/lib/permissions/ctx";
import * as workspaceService from "@/lib/workspaces/service";
import { listStatuses } from "@/lib/workspaces/statuses";
import { StatusesClient } from "./statuses-client";

export const instant = false;

export default async function StatusesSettingsPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const [t, nav] = await Promise.all([getTranslations("workspace"), getTranslations("nav")]);
  const statuses = await listStatuses(ctx, workspace.id, { includeArchived: true });

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("settings"), nav("statuses")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("statuses")} meta={t("statusesHint")} />
        {workspace.role === "member" ? <ReadOnlyNotice reasonKey="readOnlyReasonStatuses" /> : null}
        <StatusesClient slug={workspace.slug} initial={statuses} canManage={workspace.role === "owner"} />
      </div>
    </>
  );
}
