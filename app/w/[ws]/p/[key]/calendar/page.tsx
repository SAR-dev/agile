import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { type CalendarCategoryFilter, CalendarClient } from "@/components/projects/calendar/calendar-client";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { getUserTimeZone } from "@/lib/auth/user";
import { todayISO } from "@/lib/format/date";
import { listIssues } from "@/lib/issues/read-model";
import { listMeetingsInRange } from "@/lib/meetings/service";
import { getCtx } from "@/lib/permissions/ctx";
import { type CalendarSpanIssue, expandCalendarDays, filterCalendarDays } from "@/lib/projects/calendar-model";
import * as projectService from "@/lib/projects/service";
import { monthGrid, toISODate } from "@/lib/schedule";
import * as workspaceService from "@/lib/workspaces/service";

type Props = {
  params: Promise<{ ws: string; key: string }>;
  searchParams: Promise<{ month?: string | string[]; category?: string | string[]; meetings?: string | string[] }>;
};

export const instant = false;

const MONTH_RE = /^(\d{4})-(\d{2})$/;
const CATEGORIES: readonly CalendarCategoryFilter[] = ["all", "todo", "doing", "done"];

/** Parse `?month=YYYY-MM`; anything invalid falls back to the viewer's current month. */
function parseMonth(raw: string | string[] | undefined, fallbackIso: string): Date {
  const value = Array.isArray(raw) ? raw[0] : raw;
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
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value && (CATEGORIES as readonly string[]).includes(value) ? (value as CalendarCategoryFilter) : "all";
}

/** Project calendar: dated issues by start/due date over a month grid. */
export default async function CalendarPage({ params, searchParams }: Props) {
  const { ws, key } = await params;
  const { month: monthParam, category: categoryParam, meetings: meetingsParam } = await searchParams;
  const showMeetings = (Array.isArray(meetingsParam) ? meetingsParam[0] : meetingsParam) !== "0";
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const project = await projectService.getScoped(ctx, workspace.id, key).catch(() => notFound());
  const [t, nav] = await Promise.all([getTranslations("calendarView"), getTranslations("nav")]);

  const timeZone = await getUserTimeZone(ctx.userId);
  const month = parseMonth(monthParam, todayISO(timeZone));
  const category = parseCategory(categoryParam);
  const issues = await listIssues(ctx, workspace.id, project.key, { limit: 200 });

  const grid = monthGrid(month);
  const bounds = { from: toISODate(grid[0]?.[0] as Date), to: toISODate(grid[5]?.[6] as Date) };
  const meetingRows = showMeetings ? await listMeetingsInRange(ctx, workspace.id, project.key, bounds.from, bounds.to) : [];
  const spanIssues: CalendarSpanIssue[] = issues.flatMap((issue) => {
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
      },
    ];
  });

  const issueDays = filterCalendarDays(expandCalendarDays(spanIssues, bounds), category === "all" ? null : category);
  const byDate = new Map(issueDays.map((d) => [d.date, [...(d.entries ?? [])]]));
  if (showMeetings) {
    const meetingDays = expandCalendarDays(
      meetingRows.map((meeting) => ({
        id: `meeting:${meeting.id}`,
        label: meeting.title,
        kind: "meeting" as const,
        category: "doing" as const,
        timeLabel: meeting.startsAt
          ? new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(meeting.startsAt)
          : undefined,
        startDate: meeting.meetingDate,
        endDate: meeting.meetingDate,
      })),
      bounds,
    );
    for (const day of meetingDays) {
      const list = byDate.get(day.date) ?? [];
      list.push(...(day.entries ?? []));
      byDate.set(day.date, list);
    }
  }
  const days = [...byDate.entries()].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)).map(([date, entries]) => ({ date, entries }));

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
              projectKey={project.key}
              month={month}
              days={days}
              category={category}
              showMeetings={showMeetings}
            />
          </div>
        </div>
      </div>
    </>
  );
}
