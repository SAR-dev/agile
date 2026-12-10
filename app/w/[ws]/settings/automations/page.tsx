import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { ReadOnlyNotice } from "@/components/system/info-box";
import { listRules } from "@/lib/automations/service";
import { getCtx } from "@/lib/permissions/ctx";
import * as workspaceService from "@/lib/workspaces/service";
import { AutomationsClient } from "./automations-client";

export const instant = false;

export default async function AutomationsSettingsPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const [t, nav] = await Promise.all([getTranslations("workspace"), getTranslations("nav")]);
  const rules = workspace.role === "owner" ? await listRules(ctx, workspace.id) : [];

  return (
    <>
      <ShellBreadcrumb items={[nav("settings"), nav("automations")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("automations")} meta={t("automationsHint")} />
        {workspace.role === "member" ? <ReadOnlyNotice /> : null}
        <AutomationsClient slug={workspace.slug} initial={rules} canManage={workspace.role === "owner"} />
      </div>
    </>
  );
}
