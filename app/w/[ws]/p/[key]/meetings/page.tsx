import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { MeetingsClient } from "@/components/meetings/meetings-client";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { getUserTimeZone } from "@/lib/auth/user";
import { todayISO } from "@/lib/format/date";
import { listMeetings } from "@/lib/meetings/service";
import { can } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import { listSpaces } from "@/lib/wiki/spaces";
import * as workspaceService from "@/lib/workspaces/service";

type Props = { params: Promise<{ ws: string; key: string }>; searchParams: Promise<{ archived?: string | string[] }> };

export const instant = false;

/** Project meetings: records with wiki agenda pages, outcomes and action items. */
export default async function MeetingsPage({ params, searchParams }: Props) {
  const { ws, key } = await params;
  const { archived: archivedParam } = await searchParams;
  const showArchived = (Array.isArray(archivedParam) ? archivedParam[0] : archivedParam) === "1";
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  const [nav] = await Promise.all([getTranslations("nav")]);

  const todayIso = todayISO(await getUserTimeZone(ctx.userId));
  const [upcoming, past, spaces, members] = await Promise.all([
    listMeetings(ctx, workspace.id, project.key, { scope: "upcoming", today: todayIso, includeArchived: showArchived }),
    listMeetings(ctx, workspace.id, project.key, { scope: "past", today: todayIso, includeArchived: showArchived }),
    listSpaces(ctx, workspace.id),
    workspaceService.listMembers(ctx, ws),
  ]);
  const editableSpaces = spaces
    .filter((space) => space.access === "edit" || space.access === "admin")
    .map((space) => ({ key: space.key, name: space.name }));
  const canCreate = can(ctx, "issue:create", { workspaceId: workspace.id, projectId: project.id });

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, nav("meetings")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("meetings")} meta={project.key} />
        <MeetingsClient
          ws={workspace.slug}
          workspaceId={workspace.id}
          projectKey={project.key}
          upcoming={upcoming}
          past={past}
          spaces={editableSpaces}
          members={members.filter((member) => !member.deactivatedAt).map((member) => ({ id: member.id, name: member.name }))}
          canCreate={canCreate}
          showArchived={showArchived}
        />
      </div>
    </>
  );
}
