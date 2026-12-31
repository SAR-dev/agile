import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { DayPlanClient } from "@/components/day-plan/day-plan-client";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { dayPlanNoticeSeen } from "@/lib/day-plan/notice";
import { dailyReport, rangeReport } from "@/lib/day-plan/reports";
import { calendarDaySchema } from "@/lib/day-plan/schemas";
import { todayFor } from "@/lib/day-plan/service";
import { teamDay } from "@/lib/day-plan/team";
import { addDays } from "@/lib/day-plan/time";
import { parseDayPlanView } from "@/lib/day-plan/view";
import { getCtx } from "@/lib/permissions/ctx";
import * as workspaceService from "@/lib/workspaces/service";

export const instant = false;

/**
 * Day plan: the daily work plan. `?day=YYYY-MM-DD` opens another day (the client
 * keeps it in the URL); without it the person's today in their timezone.
 * `?view=mine|team|reports` picks the tab.
 */
export default async function DayPlanPage({
  params,
  searchParams,
}: {
  params: Promise<{ ws: string }>;
  searchParams: Promise<{ day?: string | string[]; view?: string | string[] }>;
}) {
  const [{ ws }, { day, view }] = await Promise.all([params, searchParams]);
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const today = await todayFor(ctx);
  const requested = calendarDaySchema.safeParse(day);
  const selected = requested.success ? requested.data : today;
  const initialView = parseDayPlanView(view);
  const [t, nav, report, noticeSeen, range, team] = await Promise.all([
    getTranslations("dayPlan"),
    getTranslations("nav"),
    dailyReport(ctx, workspace.id, { day: selected }),
    dayPlanNoticeSeen(ctx),
    // Your own history opens on the selected day and the six before it.
    rangeReport(ctx, workspace.id, { from: addDays(selected, -6), to: selected }),
    // Read up front only when the page opens on it, so My day is no slower.
    initialView === "team" ? teamDay(ctx, workspace.id, { day: selected }) : undefined,
  ]);

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("dayPlan")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={t("title")} meta={t("meta")} />
        <DayPlanClient
          key={`${workspace.id}:${report.userId}:${report.timeZone}`}
          workspaceId={workspace.id}
          workspaceSlug={workspace.slug}
          initial={report}
          today={today}
          noticeSeen={noticeSeen}
          initialRange={range}
          currentUserId={ctx.userId}
          initialView={initialView}
          initialTeam={team}
        />
      </div>
    </>
  );
}
