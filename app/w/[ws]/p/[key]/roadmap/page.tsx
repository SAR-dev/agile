import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { GanttTimeline } from "@/components/projects/gantt/gantt-timeline";
import { parseRoadmapFilters } from "@/components/projects/gantt/roadmap-filters";
import { PageBody } from "@/components/shell/page-header";
import { ProjectPageHeader } from "@/components/shell/project-page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { ResultCount } from "@/components/ui/result-count";
import { getUserTimeZone } from "@/lib/auth/user";
import { todayISO } from "@/lib/format/date";
import { can } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import { listReleases } from "@/lib/projects/releases";
import * as projectService from "@/lib/projects/service";
import { listRoadmapTickets } from "@/lib/roadmap/read-model";
import { searchParamsToRecord } from "@/lib/search-params";
import { listForProject } from "@/lib/sprints/queries";
import { listBlocksBetween } from "@/lib/tickets/reschedule";
import * as workspaceService from "@/lib/workspaces/service";
import { listStatuses } from "@/lib/workspaces/statuses";
import { listTypes } from "@/lib/workspaces/ticket-types";

type Props = {
  params: Promise<{ ws: string; key: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export const instant = false;

/** Full-height timeline: ticket tree, sprint and release lanes, and drag to reschedule. */
export default async function RoadmapPage({ params, searchParams }: Props) {
  const { ws, key } = await params;
  const query = new URLSearchParams(searchParamsToRecord(await searchParams));
  const selected = query.get("selected");
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  const nav = await getTranslations("nav");
  const [releases, sprints, { tickets, total }, statuses, types] = await Promise.all([
    listReleases(ctx, workspace.id, project.key),
    listForProject(ctx, workspace.id, project.key),
    listRoadmapTickets(ctx, workspace.id, project.key),
    listStatuses(ctx, workspace.id),
    listTypes(ctx, workspace.id),
  ]);
  const links = await listBlocksBetween(
    ctx,
    workspace.id,
    tickets.map((ticket) => ticket.id),
  );
  const todayIso = todayISO(await getUserTimeZone(ctx.userId));
  const canEdit = can(ctx, "ticket:edit", { workspaceId: workspace.id, projectId: project.id });

  const canCreate = can(ctx, "ticket:create", { workspaceId: workspace.id, projectId: project.id });

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, nav("roadmap")]} />
      <div className="flex h-[calc(100dvh-44px-var(--banner-height))] min-h-[480px] w-full flex-col">
        <ProjectPageHeader section="roadmap" nav={nav} workspaceSlug={ws} projectKey={project.key} wide />
        <PageBody wide className="min-h-0 flex-1 gap-3">
          <GanttTimeline
            workspaceId={workspace.id}
            workspaceSlug={workspace.slug}
            projectKey={project.key}
            canEdit={canEdit}
            canCreate={canCreate}
            statuses={statuses.map((status) => ({ key: status.key, name: status.name }))}
            types={types.map((type) => ({ key: type.key, name: type.name, parentRule: type.parentRule }))}
            initialFilters={parseRoadmapFilters(query)}
            // Format only: the sheet fetches and authorizes the ticket itself.
            initialSelectedKey={selected && /^[A-Z][A-Z0-9]{1,9}-\d+$/.test(selected) ? selected : null}
            todayIso={todayIso}
            tickets={tickets}
            releases={releases
              .filter((release) => release.state !== "archived")
              .map((release) => ({
                id: release.id,
                name: release.name,
                state: release.state,
                startDate: release.startDate,
                releaseDate: release.releaseDate,
              }))}
            sprints={sprints.map((sprint) => ({
              id: sprint.id,
              name: sprint.name,
              state: sprint.state,
              startDate: sprint.startDate,
              endDate: sprint.endDate,
            }))}
            links={links}
          />
          {total > tickets.length ? <ResultCount shown={tickets.length} total={total} /> : null}
        </PageBody>
      </div>
    </>
  );
}
