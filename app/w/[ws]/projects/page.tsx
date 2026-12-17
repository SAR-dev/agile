import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { formatDate } from "@/lib/format/date";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import { listProjectTemplates } from "@/lib/projects/templates";
import { getActiveSprint } from "@/lib/sprints/queries";
import * as workspaceService from "@/lib/workspaces/service";
import { ProjectsClient } from "./projects-client";

export const instant = false;

export default async function ProjectsPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");

  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());

  const [projects, members, openCounts, nav, ti, locale, templates, starredIds] = await Promise.all([
    projectService.listForWorkspace(ctx, workspace.id),
    workspaceService.listMembers(ctx, ws),
    projectService.openIssueCounts(ctx, workspace.id),
    getTranslations("nav"),
    getTranslations("issues"),
    getLocale(),
    listProjectTemplates(ctx, workspace.id).catch(() => []),
    projectService.starredProjectIds(ctx, workspace.id),
  ]);
  const activeSprints = await Promise.all(projects.map((project) => getActiveSprint(ctx, workspace.id, project.key)));

  const rows = projects.map((project, index) => {
    const active = activeSprints[index] ?? null;
    return {
      id: project.id,
      key: project.key,
      name: project.name,
      iconKey: project.iconKey,
      archived: Boolean(project.archivedAt),
      starred: starredIds.includes(project.id),
      lead: {
        id: project.leadId ?? "",
        name: members.find((member) => member.id === project.leadId)?.name ?? ti("unassigned"),
        avatarUrl: members.find((member) => member.id === project.leadId)?.avatarUrl ?? null,
      },
      sprint: active ? { name: active.name, pointsCompleted: active.completedPoints, pointsCommitted: active.totalPoints } : null,
      openIssues: openCounts.get(project.key) ?? 0,
      lastUpdated: formatDate(project.createdAt.toISOString(), locale),
    };
  });
  // Deactivated users cannot be project leads (assertLead rejects them), so
  // they must not be offered — or defaulted into — the create dialog.
  const leads = members.filter((member) => !member.deactivatedAt).map((member) => ({ id: member.id, name: member.name }));

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("projects")]} />
      <ProjectsClient
        rows={rows}
        leads={leads}
        role={workspace.role}
        base={`/w/${workspace.slug}`}
        workspaceId={workspace.id}
        templates={templates}
      />
    </>
  );
}
