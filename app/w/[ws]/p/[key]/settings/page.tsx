import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { getCtx } from "@/lib/permissions/ctx";
import { listComponents } from "@/lib/projects/components";
import { listAllFields } from "@/lib/projects/fields";
import { listReleases } from "@/lib/projects/releases";
import * as projectService from "@/lib/projects/service";
import * as workspaceService from "@/lib/workspaces/service";
import { ComponentsClient } from "./components-client";
import { ProjectFieldsClient } from "./fields-client";
import { ProjectSettingsContent } from "./project-settings-client";
import { ReleasesClient } from "./releases-client";

type Props = { params: Promise<{ ws: string; key: string }> };

export const instant = false;

export default async function ProjectSettingsPage({ params }: Props) {
  const { ws, key } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  const [labels, members, nav, fields, releases, components] = await Promise.all([
    projectService.listLabels(ctx, workspace.id, key),
    workspaceService.listMembers(ctx, ws),
    getTranslations("nav"),
    listAllFields(ctx, workspace.id, key),
    listReleases(ctx, workspace.id, key),
    listComponents(ctx, workspace.id, key),
  ]);

  const view = {
    key: project.key,
    name: project.name,
    description: project.description ?? "",
    lead: { id: project.leadId ?? "" },
    labels: labels.map((label) => ({ id: label.id, name: label.name })),
  };

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, nav("settings")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("projectSettings")} meta={project.key} />
        <ProjectSettingsContent
          project={view}
          people={members.map((member) => ({ id: member.id, name: member.name, email: member.email }))}
          canArchive={workspace.role === "owner"}
          workspaceId={workspace.id}
        />
        <ProjectFieldsClient workspaceId={workspace.id} projectKey={project.key} initial={fields} canManage={workspace.role === "owner"} />
        <ReleasesClient workspaceId={workspace.id} projectKey={project.key} initial={releases} canManage={workspace.role === "owner"} />
        <ComponentsClient
          workspaceId={workspace.id}
          projectKey={project.key}
          initial={components}
          people={members.map((member) => ({ id: member.id, name: member.name }))}
          canManage={workspace.role === "owner"}
        />
      </div>
    </>
  );
}
