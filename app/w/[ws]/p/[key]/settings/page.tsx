import { notFound, redirect } from "next/navigation";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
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

  const view = {
    key: project.key,
    name: project.name,
    description: project.description ?? "",
    lead: { id: project.leadId ?? "" },
    labels: labels.map((label) => ({ id: label.id, name: label.name })),
  };

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, "Settings"]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title="Project settings" meta={project.key} />
        <ProjectSettingsContent
          project={view}
          people={members.map((member) => ({ id: member.id, name: member.name, email: member.email }))}
          canArchive={workspace.role === "owner"}
          workspaceId={workspace.id}
        />
      </div>
    </>
  );
}
