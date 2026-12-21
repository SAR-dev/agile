import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { listRecurringRules } from "@/lib/automations/service";
import { formatDate } from "@/lib/format/date";
import { getUploadLimits } from "@/lib/images/policy";
import { listIssueTemplates } from "@/lib/issues/templates";
import { can, isProjectLead, isSystemAdmin } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import { listAccessRequests } from "@/lib/projects/access-requests";
import { listComponents } from "@/lib/projects/components";
import { listProjectSpaces } from "@/lib/projects/docs";
import { listAllFields } from "@/lib/projects/fields";
import { listMemberChanges, listProjectMembers } from "@/lib/projects/members";
import { normalizeReactionEmojis } from "@/lib/projects/reaction-emojis";
import { listReleases } from "@/lib/projects/releases";
import * as projectService from "@/lib/projects/service";
import { listSpaces } from "@/lib/wiki/spaces";
import { listTypes } from "@/lib/workspaces/issue-types";
import * as workspaceService from "@/lib/workspaces/service";
import { ComponentsClient } from "./components-client";
import { ProjectFieldsClient } from "./fields-client";
import { ProjectIconSection } from "./icon-section-client";
import { IssueTemplatesClient } from "./issue-templates-client";
import { ProjectMembersClient } from "./members-client";
import { ProjectSettingsContent } from "./project-settings-client";
import { ProjectSpacesClient } from "./project-spaces-client";
import { ProjectReactionEmojisClient } from "./reaction-emojis-client";
import { ReleasesClient } from "./releases-client";

type Props = { params: Promise<{ ws: string; key: string }> };

export const instant = false;

export default async function ProjectSettingsPage({ params }: Props) {
  const { ws, key } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  const [labels, members, nav, fields, releases, components, projectMembers, memberChanges, locale, issueTemplates, workspaceTypes] =
    await Promise.all([
      projectService.listLabels(ctx, workspace.id, key),
      workspaceService.listMembers(ctx, ws),
      getTranslations("nav"),
      listAllFields(ctx, workspace.id, key),
      listReleases(ctx, workspace.id, key),
      listComponents(ctx, workspace.id, key),
      listProjectMembers(ctx, workspace.id, key).catch(() => []),
      listMemberChanges(ctx, workspace.id, key).catch(() => []),
      getLocale(),
      listIssueTemplates(ctx, workspace.id, key).catch(() => []),
      listTypes(ctx, workspace.id).catch(() => []),
    ]);
  const workspaceProjects = await projectService.listForWorkspace(ctx, workspace.id).catch(() => []);
  const [linkedSpaces, allSpaces] = await Promise.all([listProjectSpaces(ctx, workspace.id, project.id), listSpaces(ctx, workspace.id)]);
  const linkedIds = new Set(linkedSpaces.map((space) => space.id));
  const unlinkedSpaces = allSpaces
    .filter((space) => space.access !== "none" && !linkedIds.has(space.id))
    .map((space) => ({ id: space.id, key: space.key, name: space.name }));
  const canManageProject = workspace.role === "owner" || isProjectLead(ctx, workspace.id, project.id);
  const recurringRules = workspace.role === "owner" ? await listRecurringRules(ctx, workspace.id, key).catch(() => []) : [];

  const view = {
    key: project.key,
    name: project.name,
    description: project.description ?? "",
    lead: { id: project.leadId ?? "" },
    cycleEnabled: project.cycleEnabled,
    cycleWeeks: project.cycleWeeks,
    triageEnabled: project.triageEnabled,
    triageRequirePriority: project.triageRequirePriority,
    triageAssigneeIds: project.triageAssigneeIds,
    labels: labels.map((label) => ({ id: label.id, name: label.name, color: label.color })),
  };

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, nav("settings")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("projectSettings")} meta={project.key} />
        <ProjectSettingsContent
          project={view}
          people={members.map((member) => ({ id: member.id, name: member.name, email: member.email }))}
          canArchive={canManageProject}
          canManage={canManageProject}
          canManageLabels={can(ctx, "label:manage", { workspaceId: workspace.id, projectId: project.id })}
          workspaceId={workspace.id}
        />
        <ProjectIconSection
          workspaceId={workspace.id}
          project={{ projectId: project.id, projectKey: project.key, iconKey: project.iconKey }}
          canManage={canManageProject}
          maxBytes={(await getUploadLimits("project_icon")).maxFileSizeBytes}
        />
        {isSystemAdmin(ctx) ? (
          <ProjectReactionEmojisClient
            workspaceId={workspace.id}
            projectKey={project.key}
            initialEmojis={normalizeReactionEmojis(project.reactionEmojis)}
          />
        ) : null}
        <ProjectMembersClient
          workspaceId={workspace.id}
          projectKey={project.key}
          people={members.map((member) => ({ id: member.id, name: member.name, email: member.email, role: member.role }))}
          initial={projectMembers}
          primaryLeadId={project.leadId ?? null}
          canManage={canManageProject}
          accessRequests={canManageProject ? await listAccessRequests(ctx, workspace.id, key).catch(() => []) : []}
          projects={workspaceProjects.map((workspaceProject) => ({ key: workspaceProject.key, name: workspaceProject.name }))}
          changes={memberChanges.map((change) => ({
            id: change.id,
            targetName: change.targetName,
            actorName: change.actorName,
            fromRole: change.fromRole,
            toRole: change.toRole,
            date: formatDate(change.createdAt, locale),
          }))}
        />
        <ProjectFieldsClient workspaceId={workspace.id} projectKey={project.key} initial={fields} canManage={canManageProject} />
        <ReleasesClient workspaceId={workspace.id} projectKey={project.key} initial={releases} canManage={canManageProject} />
        <ProjectSpacesClient
          workspaceId={workspace.id}
          projectKey={project.key}
          initialLinked={linkedSpaces}
          available={unlinkedSpaces}
          canManage={canManageProject}
        />
        <ComponentsClient
          workspaceId={workspace.id}
          projectKey={project.key}
          initial={components}
          people={members.map((member) => ({ id: member.id, name: member.name }))}
          canManage={canManageProject}
        />
        <IssueTemplatesClient
          workspaceId={workspace.id}
          projectKey={project.key}
          initial={issueTemplates}
          recurring={recurringRules}
          canManageRecurring={workspace.role === "owner"}
          types={workspaceTypes.map((type) => ({ id: type.id, key: type.key, name: type.name }))}
          fields={fields.filter((field) => !field.archived)}
          people={members.map((member) => ({ id: member.id, name: member.name }))}
          canManage={canManageProject}
        />
      </div>
    </>
  );
}
