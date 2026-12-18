import { rememberProject } from "@/lib/navigation/last-visited";
import { getCtx } from "@/lib/permissions/ctx";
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
  if (ctx) {
    const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => null);
    const project = workspace ? await projectService.getScoped(ctx, workspace.id, key).catch(() => null) : null;
    if (workspace && project) await rememberProject(ctx.userId, workspace.id, project.id);
  }
  return children;
}
