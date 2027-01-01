import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { MeetingDetailClient } from "@/components/meetings/meeting-detail-client";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { getUserTimeZone } from "@/lib/auth/user";
import { NotFoundError } from "@/lib/errors";
import { todayISO } from "@/lib/format/date";
import { canArchiveMeeting } from "@/lib/meetings/access";
import { getAgendaSuggestions, getMeeting } from "@/lib/meetings/service";
import { can } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import { listSpaces } from "@/lib/wiki/spaces";
import * as workspaceService from "@/lib/workspaces/service";

type Props = { params: Promise<{ ws: string; meetingId: string }> };

export const instant = false;

/** One meeting: agenda page link, attendees, outcomes and action items. */
export default async function MeetingPage({ params }: Props) {
  const { ws, meetingId } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const [nav] = await Promise.all([getTranslations("nav")]);

  const meeting = await getMeeting(ctx, workspace.id, meetingId).catch((error: unknown) => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  const canEdit = can(ctx, "meeting:edit", { workspaceId: workspace.id });
  const [spaces, members, projects] = await Promise.all([
    listSpaces(ctx, workspace.id),
    workspaceService.listMembers(ctx, ws),
    // Offered when an untagged meeting converts an action item: only projects the viewer can create tickets in.
    projectService.listForWorkspace(ctx, workspace.id),
  ]);
  const timeZone = await getUserTimeZone(ctx.userId);
  const suggestions = await getAgendaSuggestions(ctx, workspace.id, meeting.id, { today: todayISO(timeZone), timeZone });
  const editableSpaces = spaces
    .filter((space) => space.access === "edit" || space.access === "admin")
    .map((space) => ({ key: space.key, name: space.name }));
  const ticketProjects = projects
    .filter((project) => !project.archivedAt && can(ctx, "ticket:create", { workspaceId: workspace.id, projectId: project.id }))
    .map((project) => ({ key: project.key, name: project.name }));

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("meetings"), meeting.title]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("meetings")} meta={meeting.projectKey ?? undefined} />
        <MeetingDetailClient
          ws={workspace.slug}
          workspaceId={workspace.id}
          meeting={meeting}
          canEdit={canEdit}
          canArchive={canArchiveMeeting(ctx, workspace.id, { createdBy: meeting.createdBy.id })}
          members={members.filter((member) => !member.deactivatedAt).map((member) => ({ id: member.id, name: member.name }))}
          spaces={editableSpaces}
          projects={ticketProjects}
          timeZone={timeZone}
          suggestions={suggestions}
        />
      </div>
    </>
  );
}
