import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { MeetingAttachments } from "@/components/meetings/meeting-attachments";
import { MeetingEditClient } from "@/components/meetings/meeting-edit-client";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { NotFoundError } from "@/lib/errors";
import { getMeeting } from "@/lib/meetings/service";
import { can } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import * as workspaceService from "@/lib/workspaces/service";

type Props = { params: Promise<{ ws: string; key: string; meetingId: string }> };

export const instant = false;

/** Edit one meeting: the shared form and its files. Archived meetings and viewers go back to the read page. */
export default async function EditMeetingPage({ params }: Props) {
  const { ws, key, meetingId } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  const [nav, t] = await Promise.all([getTranslations("nav"), getTranslations("meetings")]);

  const meeting = await getMeeting(ctx, workspace.id, meetingId, { projectKey: project.key }).catch((error: unknown) => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  // The actions enforce the same rules; this only keeps people off a form that could not save.
  const canEdit = can(ctx, "issue:edit", { workspaceId: workspace.id, projectId: project.id });
  if (!canEdit || meeting.archivedAt) redirect(`/w/${workspace.slug}/p/${project.key}/meetings/${meeting.id}`);

  const members = await workspaceService.listMembers(ctx, ws);

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, nav("meetings"), meeting.title, t("editMeeting")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={t("editMeeting")} meta={meeting.title} />
        <MeetingEditClient
          ws={workspace.slug}
          workspaceId={workspace.id}
          projectKey={project.key}
          meeting={meeting}
          members={members.filter((member) => !member.deactivatedAt).map((member) => ({ id: member.id, name: member.name }))}
        />
        {/* Files save as they are added, independent of the form's Save, so the card sits outside the form. */}
        <MeetingAttachments meetingId={meeting.id} attachments={meeting.attachments} editable />
      </div>
    </>
  );
}
