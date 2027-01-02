import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { MeetingsClient } from "@/components/meetings/meetings-client";
import { MeetingsViewSwitch } from "@/components/meetings/meetings-view-switch";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { getUserTimeZone } from "@/lib/auth/user";
import { todayISO } from "@/lib/format/date";
import { meetingKindSchema } from "@/lib/meetings/schemas";
import { listMeetings } from "@/lib/meetings/service";
import { can } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import { listPlaces } from "@/lib/places/service";
import * as projectService from "@/lib/projects/service";
import { listSpaces } from "@/lib/wiki/spaces";
import * as workspaceService from "@/lib/workspaces/service";

type Props = {
  params: Promise<{ ws: string }>;
  searchParams: Promise<{
    archived?: string | string[];
    q?: string | string[];
    kind?: string | string[];
    project?: string | string[];
    place?: string | string[];
  }>;
};

export const instant = false;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Workspace meetings: records with wiki agenda pages, outcomes and action items; an optional project tag filters the list. */
export default async function MeetingsPage({ params, searchParams }: Props) {
  const { ws } = await params;
  const query = await searchParams;
  const showArchived = first(query.archived) === "1";
  const search = first(query.q)?.trim() ?? "";
  const kind = meetingKindSchema.options.find((entry) => entry === first(query.kind));
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const [nav, projects, places] = await Promise.all([
    getTranslations("nav"),
    projectService.listForWorkspace(ctx, workspace.id),
    listPlaces(ctx, workspace.id, { includeArchived: true }),
  ]);
  const placeId = places.find((place) => place.id === first(query.place))?.id;
  // Only a project the viewer can see is a valid filter; anything else falls back to all meetings.
  const projectKey = projects.find((project) => project.key === first(query.project))?.key;

  const timeZone = await getUserTimeZone(ctx.userId);
  const todayIso = todayISO(timeZone);
  // Search, kind and project filters are applied in the database so both scopes and paging stay consistent.
  const filters = { query: search || undefined, kind, projectKey, placeId, includeArchived: showArchived };
  const [upcoming, past, spaces] = await Promise.all([
    listMeetings(ctx, workspace.id, { scope: "upcoming", today: todayIso, ...filters }),
    listMeetings(ctx, workspace.id, { scope: "past", today: todayIso, ...filters }),
    listSpaces(ctx, workspace.id),
  ]);
  const editableSpaces = spaces
    .filter((space) => space.access === "edit" || space.access === "admin")
    .map((space) => ({ key: space.key, name: space.name }));
  const canCreate = can(ctx, "meeting:edit", { workspaceId: workspace.id });

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("meetings")]} />
      <PageHeader
        title={nav("meetings")}
        meta={projectKey}
        actions={
          <MeetingsViewSwitch
            ws={workspace.slug}
            active="list"
            filters={{ q: search, kind, project: projectKey, place: placeId, archived: showArchived }}
          />
        }
      />
      <PageBody>
        <MeetingsClient
          ws={workspace.slug}
          workspaceId={workspace.id}
          projects={projects.map((project) => ({ key: project.key, name: project.name }))}
          projectKey={projectKey}
          places={places.map((place) => ({ id: place.id, name: place.name }))}
          placeId={placeId}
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
      </PageBody>
    </>
  );
}
