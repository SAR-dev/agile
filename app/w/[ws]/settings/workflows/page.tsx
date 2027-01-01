import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { ReadOnlyNotice } from "@/components/system/info-box";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import * as workspaceService from "@/lib/workspaces/service";
import { listStatuses } from "@/lib/workspaces/statuses";
import { listTypes } from "@/lib/workspaces/ticket-types";
import { listWorkflows } from "@/lib/workspaces/workflows";
import { WorkflowsClient } from "./workflows-client";

export const instant = false;

export default async function WorkflowsSettingsPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const [t, nav] = await Promise.all([getTranslations("workflows"), getTranslations("nav")]);
  // Statuses first: listing them seeds a new workspace's defaults, which the workflows include.
  const statuses = await listStatuses(ctx, workspace.id);
  const [workflows, projects, types, members] = await Promise.all([
    listWorkflows(ctx, workspace.id),
    projectService.listForWorkspace(ctx, workspace.id),
    listTypes(ctx, workspace.id),
    workspaceService.listMembers(ctx, ws),
  ]);

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("settings"), nav("workflows")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("workflows")} meta={t("hint")} />
        {workspace.role !== "owner" ? <ReadOnlyNotice reasonKey="readOnlyReasonWorkflows" /> : null}
        <WorkflowsClient
          workspaceId={workspace.id}
          workspaceSlug={workspace.slug}
          workflows={workflows}
          statuses={statuses.map((status) => ({ id: status.id, name: status.name }))}
          projects={projects.map((project) => ({ id: project.id, key: project.key, name: project.name }))}
          types={types.map((type) => ({ id: type.id, name: type.name }))}
          people={members.filter((member) => member.deactivatedAt === null).map((member) => ({ id: member.id, name: member.name }))}
          canManage={workspace.role === "owner"}
        />
      </div>
    </>
  );
}
