import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { PageBody } from "@/components/shell/page-header";
import { ProjectPageHeader } from "@/components/shell/project-page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { canUseAiChat } from "@/lib/ai/availability";
import { listRecurringRules } from "@/lib/automations/service";
import { formatDate } from "@/lib/format/date";
import { getUploadLimits } from "@/lib/images/policy";
import { can, isProjectLead } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import { listAccessRequests } from "@/lib/projects/access-requests";
import { listComponents } from "@/lib/projects/components";
import { listLinkableSpaces, listProjectSpaces } from "@/lib/projects/docs";
import { listAllFields } from "@/lib/projects/fields";
import { listMemberChanges, listProjectMembers } from "@/lib/projects/members";
import { listReleases } from "@/lib/projects/releases";
import * as projectService from "@/lib/projects/service";
import { listTicketTemplates } from "@/lib/tickets/templates";
import * as workspaceService from "@/lib/workspaces/service";
import { listStatuses } from "@/lib/workspaces/statuses";
import { listTypes } from "@/lib/workspaces/ticket-types";
import { listWorkflows } from "@/lib/workspaces/workflows";
import { ArchiveProjectSection } from "./archive-project-section";
import { ChatNameSection } from "./chat-name-section";
import { ComponentsClient } from "./components-client";
import { ProjectFieldsClient } from "./fields-client";
import { ProjectIconSection } from "./icon-section-client";
import { ProjectMembersClient } from "./members-client";
import { ProjectSettingsContent } from "./project-settings-client";
import { ProjectSpacesClient } from "./project-spaces-client";
import { ProjectWorkflowSection } from "./project-workflow-section";
import { ReleasesClient } from "./releases-client";
import { TicketTemplatesClient } from "./ticket-templates-client";

type Props = { params: Promise<{ ws: string; key: string }> };

export const instant = false;

export default async function ProjectSettingsPage({ params }: Props) {
  const { ws, key } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScopedIncludingArchived(ctx, workspace.id, key).catch(() => notFound());
  // Project lead and workspace owners only; checked before any settings data is loaded.
  const canManageProject = workspace.role === "owner" || isProjectLead(ctx, workspace.id, project.id);
  if (!canManageProject) notFound();
  const nav = await getTranslations("nav");
  if (project.archivedAt) {
    return (
      <>
        <ShellBreadcrumb items={[workspace.name, project.key, nav("settings")]} />
        <ProjectPageHeader section="project-settings" nav={nav} workspaceSlug={ws} projectKey={project.key} canManageProject />
        <PageBody>
          <ArchiveProjectSection
            workspaceId={workspace.id}
            projectKey={project.key}
            projectName={project.name}
            canArchive={canManageProject}
            archived
          />
        </PageBody>
      </>
    );
  }
  const [labels, members, fields, releases, components, projectMembers, memberChanges, locale, ticketTemplates, workspaceTypes] =
    await Promise.all([
      projectService.listLabels(ctx, workspace.id, key),
      workspaceService.listMembers(ctx, ws),
      listAllFields(ctx, workspace.id, key),
      listReleases(ctx, workspace.id, key),
      listComponents(ctx, workspace.id, key),
      listProjectMembers(ctx, workspace.id, key).catch(() => []),
      listMemberChanges(ctx, workspace.id, key).catch(() => []),
      getLocale(),
      listTicketTemplates(ctx, workspace.id, key).catch(() => []),
      listTypes(ctx, workspace.id).catch(() => []),
    ]);
  const workspaceProjects = await projectService.listForWorkspace(ctx, workspace.id).catch(() => []);
  const [linkedSpaces, unlinkedSpaces] = await Promise.all([
    listProjectSpaces(ctx, workspace.id, project.id),
    listLinkableSpaces(ctx, workspace.id),
  ]);
  const recurringRules = workspace.role === "owner" ? await listRecurringRules(ctx, workspace.id, key).catch(() => []) : [];

  const statuses = await listStatuses(ctx, workspace.id);
  const workflows = await listWorkflows(ctx, workspace.id);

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
      <ProjectPageHeader section="project-settings" nav={nav} workspaceSlug={ws} projectKey={project.key} canManageProject />
      <PageBody>
        <ProjectSettingsContent
          project={view}
          people={members.map((member) => ({
            id: member.id,
            name: member.name,
            email: member.email,
            deactivated: member.deactivatedAt !== null,
          }))}
          canArchive={canManageProject}
          canManage={canManageProject}
          canManageLabels={can(ctx, "label:manage", { workspaceId: workspace.id, projectId: project.id })}
          workspaceId={workspace.id}
        />
        <ProjectWorkflowSection
          workspaceId={workspace.id}
          workspaceSlug={workspace.slug}
          projectId={project.id}
          workflows={workflows.map((workflow) => ({ id: workflow.id, name: workflow.name }))}
          types={workspaceTypes.map((type) => ({ id: type.id, name: type.name }))}
          statuses={statuses.map((status) => ({ id: status.id, name: status.name }))}
          assignments={workflows.flatMap((workflow) =>
            workflow.assignments
              .filter((item) => item.projectId === project.id)
              .map((item) => ({ typeId: item.typeId, workflowId: workflow.id })),
          )}
          canManage={workspace.role === "owner"}
        />
        <ProjectIconSection
          workspaceId={workspace.id}
          project={{ projectId: project.id, projectKey: project.key, iconKey: project.iconKey }}
          canManage={canManageProject}
          maxBytes={(await getUploadLimits("project_icon")).maxFileSizeBytes}
        />
        {canManageProject && (await canUseAiChat(ctx, workspace.id)) ? (
          <ChatNameSection workspaceId={workspace.id} projectKey={project.key} initial={project.chatName ?? ""} />
        ) : null}
        <ProjectMembersClient
          workspaceId={workspace.id}
          projectKey={project.key}
          people={members.map((member) => ({ id: member.id, name: member.name, email: member.email, role: member.role }))}
          initial={projectMembers}
          restricted={project.restricted}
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
        <TicketTemplatesClient
          workspaceId={workspace.id}
          projectKey={project.key}
          initial={ticketTemplates}
          recurring={recurringRules}
          canManageRecurring={workspace.role === "owner"}
          types={workspaceTypes.map((type) => ({ id: type.id, key: type.key, name: type.name }))}
          fields={fields.filter((field) => !field.archived)}
          people={members.map((member) => ({ id: member.id, name: member.name, deactivated: member.deactivatedAt !== null }))}
          canManage={canManageProject}
        />
      </PageBody>
    </>
  );
}
