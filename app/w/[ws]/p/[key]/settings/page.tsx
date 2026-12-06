import { notFound, redirect } from "next/navigation";
import { AppFrame } from "@/components/shell/app-frame";
import { PageHeader } from "@/components/shell/page-header";
import type { Project } from "@/lib/mock/types";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import * as workspaceService from "@/lib/workspaces/service";
import { ProjectSettingsContent } from "./project-settings-client";

type Props = { params: Promise<{ ws: string; key: string }> };

export const instant = false;

export default async function ProjectSettingsPage({ params }: Props) {
  const { ws, key } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  const [labels, members] = await Promise.all([projectService.listLabels(ctx, workspace.id, key), workspaceService.listMembers(ctx, ws)]);

  const view: Project = {
    id: project.id,
    workspaceId: workspace.id,
    key: project.key,
    name: project.name,
    description: project.description ?? "",
    lead: {
      id: project.leadId ?? "",
      name: members.find((member) => member.id === project.leadId)?.name ?? "Unassigned",
      email: members.find((member) => member.id === project.leadId)?.email ?? "",
    },
    openIssues: 0,
    lastUpdated: project.updatedAt.toISOString(),
    archived: Boolean(project.archivedAt),
    starred: false,
    labels: labels.map((label) => ({ id: label.id, name: label.name, tone: "neutral" as const })),
    sprints: [],
  };

  return (
    <AppFrame
      workspace={{ slug: workspace.slug, name: workspace.name, initials: workspace.name.slice(0, 2).toUpperCase(), role: workspace.role }}
      section="project-settings"
      breadcrumb={[workspace.name, project.key, "Settings"]}
      projectKey={project.key}
    >
      <div className="flex flex-col gap-4 p-5">
        <PageHeader title="Project settings" meta={project.key} />
        <ProjectSettingsContent
          project={view}
          people={members.map((member) => ({ id: member.id, name: member.name, email: member.email }))}
          canArchive={workspace.role === "owner"}
          workspaceId={workspace.id}
        />
      </div>
    </AppFrame>
  );
}
