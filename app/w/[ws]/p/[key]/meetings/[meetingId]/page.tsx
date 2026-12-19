import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { MeetingDetailClient } from "@/components/meetings/meeting-detail-client";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { getUserTimeZone } from "@/lib/auth/user";
import { NotFoundError } from "@/lib/errors";
import { getMeeting } from "@/lib/meetings/service";
import { can, isProjectLead } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import { listSpaces } from "@/lib/wiki/spaces";
import * as workspaceService from "@/lib/workspaces/service";

type Props = { params: Promise<{ ws: string; key: string; meetingId: string }> };

export const instant = false;

/** One meeting: agenda page link, attendees, outcomes and action items. */
export default async function MeetingPage({ params }: Props) {
  const { ws, key, meetingId } = await params;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  const [nav] = await Promise.all([getTranslations("nav")]);

  const meeting = await getMeeting(ctx, workspace.id, meetingId, { projectKey: project.key }).catch((error: unknown) => {
    if (error instanceof NotFoundError) notFound();
    throw error;
  });
  const canEdit = can(ctx, "issue:edit", { workspaceId: workspace.id, projectId: project.id });
  const [spaces, members] = await Promise.all([listSpaces(ctx, workspace.id), workspaceService.listMembers(ctx, ws)]);
  const editableSpaces = spaces
    .filter((space) => space.access === "edit" || space.access === "admin")
    .map((space) => ({ key: space.key, name: space.name }));

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, nav("meetings"), meeting.title]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("meetings")} meta={project.key} />
        <MeetingDetailClient
          ws={workspace.slug}
          workspaceId={workspace.id}
          meeting={meeting}
          canEdit={canEdit}
          canArchive={meeting.createdBy.id === ctx.userId || isProjectLead(ctx, workspace.id, project.id)}
          members={members.filter((member) => !member.deactivatedAt).map((member) => ({ id: member.id, name: member.name }))}
          spaces={editableSpaces}
          timeZone={await getUserTimeZone(ctx.userId)}
        />
      </div>
    </>
  );
}
