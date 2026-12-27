import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ProjectChatFullRoute } from "@/components/projects/project-chat-full";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import * as aiSettings from "@/lib/ai/settings-service";
import { can } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import { listTickets } from "@/lib/tickets/read-model-list";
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
  const [sampleRows, t] = await Promise.all([
    listTickets(ctx, workspace.id, project.key, { openOnly: true, limit: 1 }).catch(() => []),
    getTranslations("projectChat"),
  ]);
  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, t("title")]} />
      <ProjectChatFullRoute sampleTicketKey={sampleRows[0]?.key ?? null} boardHref={`/w/${workspace.slug}/p/${project.key}/board`} />
    </>
  );
}
