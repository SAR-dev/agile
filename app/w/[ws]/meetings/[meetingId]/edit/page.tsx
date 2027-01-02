import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { MeetingAttachments } from "@/components/meetings/meeting-attachments";
import { MeetingEditClient } from "@/components/meetings/meeting-edit-client";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { NotFoundError } from "@/lib/errors";
import { canArchiveMeeting } from "@/lib/meetings/access";
import { getMeeting } from "@/lib/meetings/service";
import { can } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import { listPlaces } from "@/lib/places/service";
import * as projectService from "@/lib/projects/service";
import * as workspaceService from "@/lib/workspaces/service";

type Props = { params: Promise<{ ws: string; meetingId: string }> };

export const instant = false;

/** Edit one meeting: the shared form and its files. Archived meetings and viewers go back to the read page. */
export default async function EditMeetingPage({ params }: Props) {
  const { ws, meetingId } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const [nav, t] = await Promise.all([getTranslations("nav"), getTranslations("meetings")]);

  const meeting = await getMeeting(ctx, workspace.id, meetingId).catch((error: unknown) => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  // The actions enforce the same rules; this only keeps people off a form that could not save.
  const canEdit = can(ctx, "meeting:edit", { workspaceId: workspace.id });
  if (!canEdit || meeting.archivedAt) redirect(`/w/${workspace.slug}/meetings/${meeting.id}`);

  const [members, projects, places] = await Promise.all([
    workspaceService.listMembers(ctx, ws),
    projectService.listForWorkspace(ctx, workspace.id),
    listPlaces(ctx, workspace.id, { includeArchived: true }),
  ]);

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("meetings"), meeting.title, t("editMeeting")]} />
      <PageHeader title={t("editMeeting")} meta={meeting.title} />
      <PageBody>
        <MeetingEditClient
          ws={workspace.slug}
          workspaceId={workspace.id}
          projects={projects.map((project) => ({ key: project.key, name: project.name }))}
          meeting={meeting}
          // An archived place stays selectable only for the meeting already in it.
          places={places.filter((place) => !place.archived || place.id === meeting.place?.id)}
          bookingLocked={meeting.place !== null && !canArchiveMeeting(ctx, workspace.id, { createdBy: meeting.createdBy.id })}
          members={members.filter((member) => !member.deactivatedAt).map((member) => ({ id: member.id, name: member.name }))}
        />
        {/* Files save as they are added, independent of the form's Save, so the card sits outside the form. */}
        <MeetingAttachments meetingId={meeting.id} attachments={meeting.attachments} editable />
      </PageBody>
    </>
  );
}
