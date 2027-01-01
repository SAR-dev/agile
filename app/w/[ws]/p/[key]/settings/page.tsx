import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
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
import { GeneralSettingsClient } from "./general-settings-client";
import { ProjectIconSection } from "./icon-section-client";
import { ProjectLabelsClient } from "./labels-settings-client";
import { ProjectMembersClient } from "./members-client";
import { ProjectSettingsTabs } from "./project-settings-tabs";
import { ProjectSpacesClient } from "./project-spaces-client";
import { ProjectWorkflowSection } from "./project-workflow-section";
import { ReleasesClient } from "./releases-client";
import { TicketTemplatesClient } from "./ticket-templates-client";
import { WorkflowSettingsClient } from "./workflow-settings-client";

type Props = {
  params: Promise<{ ws: string; key: string }>;
  searchParams: Promise<{ tab?: string | string[] }>;
};

const TABS = ["general", "members", "workflow", "fields", "labels", "releases", "templates", "docs", "danger"] as const;
type SettingsTab = (typeof TABS)[number];

export const instant = false;

export default async function ProjectSettingsPage({ params, searchParams }: Props) {
  const { ws, key } = await params;
  const { tab: tabParam } = await searchParams;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScopedIncludingArchived(ctx, workspace.id, key).catch(() => notFound());
  // Project lead and workspace owners only; checked before any settings data is loaded.
  const canManageProject = workspace.role === "owner" || isProjectLead(ctx, workspace.id, project.id);
  if (!canManageProject) notFound();
  const nav = await getTranslations("nav");
  const t = await getTranslations("projectSettings");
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

  const requested = typeof tabParam === "string" ? tabParam : undefined;
  const active: SettingsTab = TABS.includes(requested as SettingsTab) ? (requested as SettingsTab) : "general";
  const tabs = [
    { id: "general", label: nav("general") },
    { id: "members", label: t("tabMembers") },
    { id: "workflow", label: t("tabWorkflow") },
    { id: "fields", label: t("tabFields") },
    { id: "labels", label: t("labels") },
    { id: "releases", label: t("tabReleases") },
    { id: "templates", label: t("tabTemplates") },
    { id: "docs", label: t("tabDocs") },
    { id: "danger", label: t("dangerZone") },
  ];

  const people = () =>
    workspaceService.listMembers(ctx, ws).then((members) =>
      members.map((member) => ({
        id: member.id,
        name: member.name,
        email: member.email,
        deactivated: member.deactivatedAt !== null,
        role: member.role,
      })),
    );

  let content: ReactNode = null;
  if (active === "general") {
    const members = await people();
    content = (
      <>
        <GeneralSettingsClient
          workspaceId={workspace.id}
          projectKey={project.key}
          initial={{ name: project.name, description: project.description ?? "", leadId: project.leadId ?? "" }}
          people={members.map((member) => ({ id: member.id, name: member.name }))}
          canManage={canManageProject}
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
      </>
    );
  } else if (active === "members") {
    const [members, projectMembers, memberChanges, locale, workspaceProjects] = await Promise.all([
      people(),
      listProjectMembers(ctx, workspace.id, key).catch(() => []),
      listMemberChanges(ctx, workspace.id, key).catch(() => []),
      getLocale(),
      projectService.listForWorkspace(ctx, workspace.id).catch(() => []),
    ]);
    content = (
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
    );
  } else if (active === "workflow") {
    const [workflows, workspaceTypes, statuses, members] = await Promise.all([
      listWorkflows(ctx, workspace.id),
      listTypes(ctx, workspace.id).catch(() => []),
      listStatuses(ctx, workspace.id),
      people(),
    ]);
    content = (
      <>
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
        <WorkflowSettingsClient
          workspaceId={workspace.id}
          projectKey={project.key}
          initial={{
            cycleEnabled: project.cycleEnabled,
            cycleWeeks: project.cycleWeeks,
            triageEnabled: project.triageEnabled,
            triageRequirePriority: project.triageRequirePriority,
            triageAssigneeIds: project.triageAssigneeIds,
          }}
          people={members}
          canManage={canManageProject}
        />
      </>
    );
  } else if (active === "fields") {
    const fields = await listAllFields(ctx, workspace.id, key);
    content = <ProjectFieldsClient workspaceId={workspace.id} projectKey={project.key} initial={fields} canManage={canManageProject} />;
  } else if (active === "labels") {
    const [labels, components, members] = await Promise.all([
      projectService.listLabels(ctx, workspace.id, key),
      listComponents(ctx, workspace.id, key),
      people(),
    ]);
    content = (
      <>
        <ProjectLabelsClient
          workspaceId={workspace.id}
          projectKey={project.key}
          labels={labels.map((label) => ({ id: label.id, name: label.name, color: label.color }))}
          canManageLabels={can(ctx, "label:manage", { workspaceId: workspace.id, projectId: project.id })}
        />
        <ComponentsClient
          workspaceId={workspace.id}
          projectKey={project.key}
          initial={components}
          people={members.map((member) => ({ id: member.id, name: member.name }))}
          canManage={canManageProject}
        />
      </>
    );
  } else if (active === "releases") {
    const releases = await listReleases(ctx, workspace.id, key);
    content = <ReleasesClient workspaceId={workspace.id} projectKey={project.key} initial={releases} canManage={canManageProject} />;
  } else if (active === "templates") {
    const [ticketTemplates, workspaceTypes, fields, members] = await Promise.all([
      listTicketTemplates(ctx, workspace.id, key).catch(() => []),
      listTypes(ctx, workspace.id).catch(() => []),
      listAllFields(ctx, workspace.id, key),
      people(),
    ]);
    const recurringRules = workspace.role === "owner" ? await listRecurringRules(ctx, workspace.id, key).catch(() => []) : [];
    content = (
      <TicketTemplatesClient
        workspaceId={workspace.id}
        projectKey={project.key}
        initial={ticketTemplates}
        recurring={recurringRules}
        canManageRecurring={workspace.role === "owner"}
        types={workspaceTypes.map((type) => ({ id: type.id, key: type.key, name: type.name }))}
        fields={fields.filter((field) => !field.archived)}
        people={members}
        canManage={canManageProject}
      />
    );
  } else if (active === "docs") {
    const [linkedSpaces, unlinkedSpaces] = await Promise.all([
      listProjectSpaces(ctx, workspace.id, project.id),
      listLinkableSpaces(ctx, workspace.id),
    ]);
    content = (
      <ProjectSpacesClient
        workspaceId={workspace.id}
        projectKey={project.key}
        initialLinked={linkedSpaces}
        available={unlinkedSpaces}
        canManage={canManageProject}
      />
    );
  } else {
    content = (
      <ArchiveProjectSection workspaceId={workspace.id} projectKey={project.key} projectName={project.name} canArchive={canManageProject} />
    );
  }

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, nav("settings")]} />
      <ProjectPageHeader section="project-settings" nav={nav} workspaceSlug={ws} projectKey={project.key} canManageProject />
      <PageBody>
        <ProjectSettingsTabs workspaceSlug={workspace.slug} projectKey={project.key} active={active} tabs={tabs}>
          {content}
        </ProjectSettingsTabs>
      </PageBody>
    </>
  );
}
