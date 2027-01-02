import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { TicketTimeline } from "@/components/projects/timeline/ticket-timeline";
import { TimelineFilters } from "@/components/projects/timeline/timeline-filters";
import { buildTicketTimeline } from "@/components/projects/timeline/timeline-model";
import {
  hasTimelineFilters,
  TIMELINE_CATEGORIES,
  type TimelineCategory,
  type TimelineFilterState,
} from "@/components/projects/timeline/timeline-params";
import { PageBody } from "@/components/shell/page-header";
import { ProjectPageHeader } from "@/components/shell/project-page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { Button } from "@/components/ui/button";
import { getUserTimeZone } from "@/lib/auth/user";
import { todayISO } from "@/lib/format/date";
import { getCtx } from "@/lib/permissions/ctx";
import { collectCalendarTickets } from "@/lib/projects/calendar-query";
import * as projectService from "@/lib/projects/service";
import { listForProject } from "@/lib/sprints/queries";
import { countTickets } from "@/lib/tickets/read-model";
import * as workspaceService from "@/lib/workspaces/service";
import { listTypes } from "@/lib/workspaces/ticket-types";

type Props = {
  params: Promise<{ ws: string; key: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export const instant = false;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const single = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

function parseCategory(raw: string | string[] | undefined): TimelineCategory {
  const value = single(raw);
  return value && (TIMELINE_CATEGORIES as readonly string[]).includes(value) ? (value as TimelineCategory) : "all";
}

/**
 * Project calendar: a read-only timeline of the project's dated tickets. Every filter lives in the
 * URL and runs in SQL; editing dates stays on the Roadmap.
 */
export default async function CalendarPage({ params, searchParams }: Props) {
  const { ws, key } = await params;
  const query = await searchParams;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  const [t, nav] = await Promise.all([getTranslations("calendarView"), getTranslations("nav")]);

  const timeZone = await getUserTimeZone(ctx.userId);
  const today = todayISO(timeZone);

  const assignee = single(query.assignee);
  const sprint = single(query.sprint);
  const state: TimelineFilterState = {
    category: parseCategory(query.category),
    overdue: single(query.overdue) === "1",
    assignee: assignee && UUID_RE.test(assignee) ? assignee : "",
    type: single(query.type) ?? "",
    sprint: sprint && UUID_RE.test(sprint) ? sprint : "",
  };

  const scopeFilters = {
    assigneeId: state.assignee || undefined,
    type: state.type || undefined,
    sprintId: state.sprint || undefined,
  };
  const [collected, overdueCount, members, types, sprints] = await Promise.all([
    collectCalendarTickets(ctx, workspace.id, project.key, {
      ...scopeFilters,
      dated: true,
      category: state.category === "all" ? undefined : state.category,
      ...(state.overdue ? { dueBefore: today, openOnly: true } : {}),
    }),
    // Overdue is a project-wide signal, so it ignores the status pills and the overdue toggle itself.
    countTickets(ctx, workspace.id, project.key, { ...scopeFilters, dueBefore: today, openOnly: true }),
    workspaceService.listMembers(ctx, ws),
    listTypes(ctx, workspace.id).catch(() => []),
    listForProject(ctx, workspace.id, project.key).catch(() => []),
  ]);

  const timeline = buildTicketTimeline(
    collected.items.map((ticket) => ({
      id: ticket.id,
      key: ticket.key,
      title: ticket.title,
      category: ticket.category,
      statusName: ticket.statusName,
      startDate: ticket.startDate ?? null,
      dueDate: ticket.dueDate ?? null,
    })),
    today,
  );

  const basePath = `/w/${workspace.slug}/p/${project.key}/calendar`;

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, nav("calendar")]} />
      <ProjectPageHeader section="calendar" nav={nav} workspaceSlug={ws} projectKey={project.key} wide />
      <PageBody wide>
        <div>
          <p className="max-w-2xl text-sm text-muted-foreground">{t("hint")}</p>
          <div className="mt-3 flex flex-col gap-3">
            <TimelineFilters
              basePath={basePath}
              state={state}
              overdueCount={overdueCount}
              options={{
                assignees: members.filter((member) => !member.deactivatedAt).map((member) => ({ value: member.id, label: member.name })),
                types: types.map((entry) => ({ value: entry.key, label: entry.name })),
                sprints: sprints.map((entry) => ({ value: entry.id, label: entry.name })),
              }}
            />
            <TicketTimeline
              ws={workspace.slug}
              workspaceId={workspace.id}
              timeline={timeline}
              truncated={collected.truncated}
              emptyAction={
                hasTimelineFilters(state) ? (
                  <Button asChild variant="secondary" size="sm">
                    <Link href={basePath}>{t("clearFilters")}</Link>
                  </Button>
                ) : undefined
              }
            />
          </div>
        </div>
      </PageBody>
    </>
  );
}
