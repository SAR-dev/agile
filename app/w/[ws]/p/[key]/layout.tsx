import { getLocale } from "next-intl/server";
import { ProjectChatLayout } from "@/components/projects/project-chat-layout";
import { ProjectChatPanel } from "@/components/projects/project-chat-panel";
import * as aiSettings from "@/lib/ai/settings-service";
import { findUserById } from "@/lib/auth/user";
import { rememberProject } from "@/lib/navigation/last-visited";
import { can } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import { avatarSrc } from "@/lib/profile/avatar";
import * as projectService from "@/lib/projects/service";
import * as workspaceService from "@/lib/workspaces/service";

/**
 * Project-scoped layout: remembers the project for the next sign-in (D3) and renders the page.
 * It deliberately adds no frame of its own - the shell lives one level up in the workspace layout.
 * Lookups fail soft: a stale or inaccessible project is simply not remembered, and the page's
 * own scoping decides what to show.
 */
export default async function ProjectLayout({
  params,
  children,
}: {
  params: Promise<{ ws: string; key: string }>;
  children: React.ReactNode;
}) {
  const { ws, key } = await params;
  const ctx = await getCtx();
  let workspace: Awaited<ReturnType<typeof workspaceService.getBySlugScoped>> | null = null;
  let project: Awaited<ReturnType<typeof projectService.getScoped>> | null = null;
  if (ctx) {
    workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => null);
    project = workspace ? await projectService.getScoped(ctx, workspace.id, key).catch(() => null) : null;
    if (workspace && project) await rememberProject(ctx.userId, workspace.id, project.id);
  }
  const locale = (await getLocale()) === "ja" ? "ja" : "en";
  if (ctx && workspace && project) {
    // Fails soft like the lookups above: without settings there is just no Ask AI button.
    const aiConfig = await aiSettings.getSettings(workspace.id).catch(() => null);
    const aiEnabled = Boolean(aiConfig?.enabled) && can(ctx, "ai:use", { workspaceId: workspace.id, projectId: project.id });
    const user = await findUserById(ctx.userId);
    return (
      <ProjectChatLayout
        key={project.id}
        workspaceId={workspace.id}
        workspaceSlug={workspace.slug}
        projectKey={project.key}
        assistantName={project.chatName}
        projectId={project.id}
        locale={locale}
        pdfUploads={Boolean(aiConfig?.allowPdfUploads)}
        imageUploads={Boolean(aiConfig?.supportsImages)}
        user={user ? { id: ctx.userId, name: user.name, avatarUrl: avatarSrc(ctx.userId, user.avatarKey) } : undefined}
      >
        {aiEnabled ? <ProjectChatPanel workspaceSlug={workspace.slug} projectKey={project.key} projectName={project.name} /> : null}
        {/* Lets PageBody hold a minimum width on project pages, and scroll once the column is narrower. */}
        <div data-project-pages className="@container w-full min-w-0">
          {children}
        </div>
      </ProjectChatLayout>
    );
  }
  return children;
}
