import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ProjectChat } from "@/components/projects/project-chat";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import * as aiSettings from "@/lib/ai/settings-service";
import { can } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import * as workspaceService from "@/lib/workspaces/service";

export default async function ProjectChatPage({ params }: { params: Promise<{ ws: string; key: string }> }) {
  const { ws, key } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  const aiConfig = await aiSettings.getSettings(workspace.id);
  const aiEnabled = aiConfig.enabled && can(ctx, "ai:use", { workspaceId: workspace.id, projectId: project.id });
  if (!aiEnabled) notFound();
  const locale = (await getLocale()) === "ja" ? "ja" : "en";
  const t = await getTranslations("projectChat");
  return (
    <div className="mx-auto w-full max-w-3xl p-5">
      <ShellBreadcrumb items={[workspace.name, project.key, t("title")]} />
      <PageHeader title={t("title")} />
      <div className="h-[70vh]">
        <ProjectChat />
      </div>
    </div>
  );
}
