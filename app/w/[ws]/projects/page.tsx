import { notFound, redirect } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import { formatDate } from "@/lib/mock/api";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import * as workspaceService from "@/lib/workspaces/service";
import { ProjectsClient } from "./projects-client";

export const instant = false;

export default async function ProjectsPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");

  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());

  const [projects, members] = await Promise.all([
    projectService.listForWorkspace(ctx, workspace.id),
    workspaceService.listMembers(ctx, ws),
  ]);

  const rows = projects.map((project) => ({
    id: project.id,
    key: project.key,
    name: project.name,
    archived: Boolean(project.archivedAt),
    starred: false,
    lead: { id: project.leadId ?? "", name: members.find((member) => member.id === project.leadId)?.name ?? "Unassigned" },
    sprint: null,
    openIssues: 0,
    lastUpdated: formatDate(project.createdAt.toISOString()),
  }));
  const leads = members.map((member) => ({ id: member.id, name: member.name }));

  return (
    <AppFrame
      workspace={{ slug: workspace.slug, name: workspace.name, initials: workspace.name.slice(0, 2).toUpperCase(), role: workspace.role }}
      section="projects"
      breadcrumb={[workspace.name, "Projects"]}
    >
      <ProjectsClient rows={rows} leads={leads} role={workspace.role} base={`/w/${workspace.slug}`} workspaceId={workspace.id} />
    </AppFrame>
  );
}
