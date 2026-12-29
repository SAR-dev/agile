import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { ReadOnlyNotice } from "@/components/system/info-box";
import { listRuleFormOptions } from "@/lib/automations/options";
import { listAutomationRuns } from "@/lib/automations/runs";
import { listRules } from "@/lib/automations/service";
import { getCtx } from "@/lib/permissions/ctx";
import * as workspaceService from "@/lib/workspaces/service";
import { listStatuses } from "@/lib/workspaces/statuses";
import { listTypes } from "@/lib/workspaces/ticket-types";
import { AutomationsClient } from "./automations-client";

export const instant = false;

export default async function AutomationsSettingsPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const [t, nav] = await Promise.all([getTranslations("workspace"), getTranslations("nav")]);
  const isOwner = workspace.role === "owner";
  const [rules, statuses, types, runs, options] = await Promise.all([
    isOwner ? listRules(ctx, workspace.id) : Promise.resolve([]),
    listStatuses(ctx, workspace.id).catch(() => []),
    listTypes(ctx, workspace.id).catch(() => []),
    isOwner ? listAutomationRuns(ctx, workspace.id).catch(() => []) : Promise.resolve([]),
    isOwner
      ? listRuleFormOptions(ctx, workspace.id)
      : Promise.resolve({
          projects: [],
          members: [],
          sprints: [],
          releases: [],
          components: [],
          templates: [],
          labels: [],
          chatChannels: [],
          customFields: [],
        }),
  ]);

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("settings"), nav("automations")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("automations")} meta={t("automationsHint")} />
        {workspace.role === "member" ? <ReadOnlyNotice reasonKey="readOnlyReasonAutomations" /> : null}
        <AutomationsClient
          slug={workspace.slug}
          initial={rules}
          canManage={isOwner}
          formData={{
            statuses: statuses.map((status) => ({ key: status.key, name: status.name })),
            types: types.map((type) => ({ key: type.key, name: type.name })),
            options,
          }}
          runs={runs}
        />
      </div>
    </>
  );
}
