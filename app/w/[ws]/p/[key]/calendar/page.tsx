import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { type CalendarCategoryFilter, CalendarClient } from "@/components/projects/calendar/calendar-client";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { getUserTimeZone } from "@/lib/auth/user";
import { todayISO } from "@/lib/format/date";
import { countIssues, listIssues } from "@/lib/issues/read-model";
import { listMeetingsInRange } from "@/lib/meetings/service";
import { getCtx } from "@/lib/permissions/ctx";
import {
  type CalendarSpanIssue,
  calendarViewFromParam,
  entriesByDay,
  expandCalendarDays,
  isValidISODate,
} from "@/lib/projects/calendar-model";
import { collectCalendarIssues } from "@/lib/projects/calendar-query";
import * as projectService from "@/lib/projects/service";
import { monthGrid, toISODate, weekGrid } from "@/lib/schedule";
import { listForProject } from "@/lib/sprints/queries";
import { listTypes } from "@/lib/workspaces/issue-types";
import * as workspaceService from "@/lib/workspaces/service";

type Props = {
  params: Promise<{ ws: string; key: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export const instant = false;

const MONTH_RE = /^(\d{4})-(\d{2})$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CATEGORIES: readonly CalendarCategoryFilter[] = ["all", "todo", "doing", "done"];
/** The tray shows this many undated issues; the rest are counted, not loaded. */
const TRAY_LIMIT = 50;

const single = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);

/** Parse `?month=YYYY-MM`; anything invalid falls back to the viewer's current month. */
function parseMonth(raw: string | string[] | undefined, fallbackIso: string): Date {
  const value = single(raw);
  const match = value ? MONTH_RE.exec(value) : null;
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    if (year >= 1900 && year <= 2999 && month >= 1 && month <= 12) {
      return new Date(Date.UTC(year, month - 1, 1));
    }
  }
  const [year, month] = fallbackIso.slice(0, 7).split("-").map(Number);
  return new Date(Date.UTC(year, (month ?? 1) - 1, 1));
}

function parseCategory(raw: string | string[] | undefined): CalendarCategoryFilter {
  const value = single(raw);
  return value && (CATEGORIES as readonly string[]).includes(value) ? (value as CalendarCategoryFilter) : "all";
}

/**
 * Project calendar: dated issues and meetings over a month, week or agenda view.
 * Issues are queried by the visible date window (never the first N rows of the
 * project), filtered by assignee/type/sprint, and rendered as spans.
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
  const view = calendarViewFromParam(single(query.view));
  // `day` must be a real date: `?day=2026-99-99` used to reach `weekGrid` as an Invalid Date and crash the page.
  const requestedDay = isValidISODate(single(query.day)) ? (single(query.day) as string) : null;
  // The week view is anchored by `day`; keep `month` in step so switching views lands on the same period.
  const month =
    view === "week" && requestedDay
      ? new Date(Date.UTC(Number(requestedDay.slice(0, 4)), Number(requestedDay.slice(5, 7)) - 1, 1))
      : parseMonth(query.month, today);
  const monthStart = toISODate(month);
  const day = requestedDay ?? (monthStart.slice(0, 7) === today.slice(0, 7) ? today : monthStart);
  const category = parseCategory(query.category);
  const showMeetings = single(query.meetings) !== "0";
  const assignee = single(query.assignee);
  const type = single(query.type);
  const sprint = single(query.sprint);

  const grid = view === "week" ? weekGrid(new Date(`${day}T00:00:00Z`)) : monthGrid(month);
  const flatGrid = grid.flat();
  const bounds = { from: toISODate(flatGrid[0] as Date), to: toISODate(flatGrid[flatGrid.length - 1] as Date) };

  const scopeFilters = {
    assigneeId: assignee && UUID_RE.test(assignee) ? assignee : undefined,
    type: type || undefined,
    sprintId: sprint && UUID_RE.test(sprint) ? sprint : undefined,
  };
  // Status category is applied in SQL with the other filters (not in JS after the row cap),
  // and only to issues: meetings have no status, so they stay visible when it is set.
  const issueFilters = { ...scopeFilters, overlappingDates: bounds, category: category === "all" ? undefined : category };
  const [collected, overdueCount, meetingRows, members, types, sprints, unscheduled, unscheduledTotal] = await Promise.all([
    collectCalendarIssues(ctx, workspace.id, project.key, issueFilters),
    // Overdue is a project-wide signal, so it ignores the visible window (a future month used to show none).
    countIssues(ctx, workspace.id, project.key, { ...scopeFilters, dueBefore: today, openOnly: true }),
    showMeetings ? listMeetingsInRange(ctx, workspace.id, project.key, bounds.from, bounds.to) : Promise.resolve([]),
    workspaceService.listMembers(ctx, ws),
    listTypes(ctx, workspace.id).catch(() => []),
    listForProject(ctx, workspace.id, project.key).catch(() => []),
    // The tray: open issues with no dates, ready to be dragged onto a day.
    listIssues(ctx, workspace.id, project.key, { ...scopeFilters, undated: true, openOnly: true, limit: TRAY_LIMIT }),
    countIssues(ctx, workspace.id, project.key, { ...scopeFilters, undated: true, openOnly: true }),
  ]);
  const issues = collected.items;

  const issueEntries: CalendarSpanIssue[] = issues.flatMap((issue) => {
    const start = issue.startDate ?? issue.dueDate;
    if (!start) return [];
    return [
      {
        id: issue.key,
        label: issue.title,
        projectKey: issue.projectKey,
        number: issue.number,
        category: issue.category,
        statusName: issue.statusName,
        startDate: start,
        endDate: issue.dueDate ?? undefined,
        priority: issue.priority,
        blocked: issue.blocked,
        assignee: issue.assignee ? { id: issue.assignee.id, name: issue.assignee.name, avatarUrl: issue.assignee.avatarUrl } : null,
        overdue: Boolean(issue.dueDate && issue.dueDate < today && issue.category !== "done"),
        hasStartDate: Boolean(issue.startDate),
        hasDueDate: Boolean(issue.dueDate),
      },
    ];
  });
  const meetingEntries: CalendarSpanIssue[] = meetingRows.map((meeting) => ({
    id: `meeting:${meeting.id}`,
    label: meeting.title,
    kind: "meeting" as const,
    category: "doing" as const,
    timeLabel: meeting.startsAt
      ? new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(meeting.startsAt)
      : undefined,
    startDate: meeting.meetingDate,
    endDate: meeting.meetingDate,
  }));
  const allEntries = [...issueEntries, ...meetingEntries];

  const monthDays = expandCalendarDays(allEntries, bounds);
  const weekMap = entriesByDay(allEntries, bounds);
  const windowDays = flatGrid.map((date) => ({ date: toISODate(date), entries: weekMap.get(toISODate(date)) ?? [] }));

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, project.key, nav("calendar")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={nav("calendar")} meta={project.key} />
        <div>
          <p className="max-w-2xl text-sm text-muted-foreground">{t("hint")}</p>
          <div className="mt-3">
            <CalendarClient
              ws={workspace.slug}
              workspaceId={workspace.id}
              projectKey={project.key}
              today={today}
              month={month}
              day={day}
              view={view}
              days={monthDays}
              windowDays={windowDays}
              category={category}
              showMeetings={showMeetings}
              overdueCount={overdueCount}
              truncated={collected.truncated}
              unscheduledTotal={unscheduledTotal}
              filters={{ assignee: assignee ?? "", type: type ?? "", sprint: sprint ?? "" }}
              options={{
                assignees: members.filter((member) => !member.deactivatedAt).map((member) => ({ value: member.id, label: member.name })),
                types: types.map((entry) => ({ value: entry.key, label: entry.name })),
                sprints: sprints.map((entry) => ({ value: entry.id, label: entry.name })),
              }}
              unscheduled={unscheduled.map((issue) => ({
                id: issue.key,
                label: issue.title,
                projectKey: issue.projectKey,
                number: issue.number,
                category: issue.category,
                statusName: issue.statusName,
                priority: issue.priority,
                assignee: issue.assignee ? { id: issue.assignee.id, name: issue.assignee.name, avatarUrl: issue.assignee.avatarUrl } : null,
              }))}
            />
          </div>
        </div>
      </div>
    </>
  );
}
