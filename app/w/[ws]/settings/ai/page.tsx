import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AiSettingsForm } from "@/components/settings/ai-settings-form";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { ReadOnlyNotice } from "@/components/system/info-box";
import * as aiSettings from "@/lib/ai/settings-service";
import { getCtx } from "@/lib/permissions/ctx";
import * as workspaceService from "@/lib/workspaces/service";

export const instant = false;

export default async function AiSettingsPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const [t, nav, settings] = await Promise.all([getTranslations("ai"), getTranslations("nav"), aiSettings.getSettings(workspace.id)]);
  const isOwner = workspace.role === "owner";

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("settings"), nav("ai")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("ai")} meta={t("subtitle")} />
        {!isOwner ? <ReadOnlyNotice reasonKey="readOnlyReasonAi" /> : null}
        <section className="rounded-lg border border-border bg-card p-4">
          <AiSettingsForm slug={workspace.slug} initial={settings} canManage={isOwner} />
        </section>
      </div>
    </>
  );
}
