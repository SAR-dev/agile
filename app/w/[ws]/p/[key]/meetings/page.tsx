import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { MeetingsClient } from "@/components/meetings/meetings-client";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { getUserTimeZone } from "@/lib/auth/user";
import { todayISO } from "@/lib/format/date";
import { meetingKindSchema } from "@/lib/meetings/schemas";
import { listMeetings } from "@/lib/meetings/service";
import { can } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import * as projectService from "@/lib/projects/service";
import { listSpaces } from "@/lib/wiki/spaces";
import * as workspaceService from "@/lib/workspaces/service";

type Props = {
  params: Promise<{ ws: string; key: string }>;
  searchParams: Promise<{ archived?: string | string[]; q?: string | string[]; kind?: string | string[] }>;
};

export const instant = false;

/** Project meetings: records with wiki agenda pages, outcomes and action items. */
export default async function MeetingsPage({ params, searchParams }: Props) {
  const { ws, key } = await params;
  const query = await searchParams;
  const showArchived = (Array.isArray(query.archived) ? query.archived[0] : query.archived) === "1";
  const search = (Array.isArray(query.q) ? query.q[0] : query.q)?.trim() ?? "";
  const kindParam = Array.isArray(query.kind) ? query.kind[0] : query.kind;
  const kind = meetingKindSchema.options.find((entry) => entry === kindParam);
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  const [nav] = await Promise.all([getTranslations("nav")]);

  const timeZone = await getUserTimeZone(ctx.userId);
  const todayIso = todayISO(timeZone);
  // Search and kind filter are applied in the database so both scopes and paging stay consistent.
  const filters = { query: search || undefined, kind, includeArchived: showArchived };
  const [upcoming, past, spaces] = await Promise.all([
    listMeetings(ctx, workspace.id, project.key, { scope: "upcoming", today: todayIso, ...filters }),
    listMeetings(ctx, workspace.id, project.key, { scope: "past", today: todayIso, ...filters }),
    listSpaces(ctx, workspace.id),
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
          canCreate={canCreate}
          showArchived={showArchived}
          today={todayIso}
          timeZone={timeZone}
          search={search}
          kind={kind}
        />
      </div>
    </>
  );
}
