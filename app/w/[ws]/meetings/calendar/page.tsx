import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { MeetingsCalendarClient } from "@/components/meetings/meetings-calendar-client";
import { MeetingsViewSwitch } from "@/components/meetings/meetings-view-switch";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { getUserTimeZone } from "@/lib/auth/user";
import { monthKey } from "@/lib/calendar/model";
import { todayISO } from "@/lib/format/date";
import {
  meetingCalendarDays,
  meetingsCalendarWindow,
  meetingWeekDays,
  parseMeetingsCalendarParams,
  weekAgendaDays,
} from "@/lib/meetings/calendar-model";
import { listMeetingsInRange } from "@/lib/meetings/service";
import { can } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import { listPlaces } from "@/lib/places/service";
import * as projectService from "@/lib/projects/service";
import { listSpaces } from "@/lib/wiki/spaces";
import * as workspaceService from "@/lib/workspaces/service";

type Props = {
  params: Promise<{ ws: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export const instant = false;

/**
 * Workspace meetings calendar: a month grid or an Outlook-style week over the meetings whose day falls in the shown period.
 * The period and every filter live in the URL and run in SQL; invalid values fall back to their defaults.
 */
export default async function MeetingsCalendarPage({ params, searchParams }: Props) {
  const { ws } = await params;
  const query = await searchParams;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const [t, nav, locale, projects, spaces, timeZone, places] = await Promise.all([
    getTranslations("meetings"),
    getTranslations("nav"),
    getLocale(),
    projectService.listForWorkspace(ctx, workspace.id),
    listSpaces(ctx, workspace.id),
    getUserTimeZone(ctx.userId),
    listPlaces(ctx, workspace.id, { includeArchived: true }),
  ]);
  const today = todayISO(timeZone);
  const state = parseMeetingsCalendarParams(query, today);
  // Only a project the viewer can see is a valid filter; anything else falls back to all meetings.
  const projectKey = projects.find((project) => project.key === state.project)?.key;

  const placeId = places.find((place) => place.id === state.place)?.id;

  const window = meetingsCalendarWindow(state.month, state.view, state.date);
  const rows = await listMeetingsInRange(ctx, workspace.id, window.from, window.to, {
    projectKey,
    placeId,
    query: state.query || undefined,
    kind: state.kind,
    includeArchived: state.includeArchived,
  });
  const archivedLabel = t("archived");
  // The week view places each meeting by its instant in the viewer's zone; its phone agenda lists those same days.
  const weekDays = state.view === "week" ? meetingWeekDays(rows, state.date, { locale, timeZone, archivedLabel }) : undefined;
  const days = weekDays ? weekAgendaDays(weekDays) : meetingCalendarDays(rows, { locale, timeZone, archivedLabel });
  const hasEditableSpace = spaces.some((space) => space.access === "edit" || space.access === "admin");

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("meetings"), t("viewCalendar")]} />
      <PageHeader
        title={nav("meetings")}
        meta={projectKey}
        actions={
          <MeetingsViewSwitch
            ws={workspace.slug}
            active="calendar"
            filters={{ q: state.query, kind: state.kind, project: projectKey, place: placeId, archived: state.includeArchived }}
          />
        }
      />
      <PageBody>
        <div>
          <p className="max-w-2xl text-sm text-muted-foreground">{t("calendarHint")}</p>
          <div className="mt-3">
            <MeetingsCalendarClient
              ws={workspace.slug}
              today={today}
              month={monthKey(state.month)}
              date={state.date}
              view={state.view}
              days={days}
              weekDays={weekDays}
              timeZone={timeZone}
              projects={projects.map((project) => ({ key: project.key, name: project.name }))}
              projectKey={projectKey}
              places={places.map((place) => ({ id: place.id, name: place.name }))}
              placeId={placeId}
              search={state.query}
              kind={state.kind}
              showArchived={state.includeArchived}
              canCreate={can(ctx, "meeting:edit", { workspaceId: workspace.id })}
              hasEditableSpace={hasEditableSpace}
            />
          </div>
        </div>
      </PageBody>
    </>
  );
}
