import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { DayPlanClient } from "@/components/day-plan/day-plan-client";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { dayPlanNoticeSeen } from "@/lib/day-plan/notice";
import { dailyReport, rangeReport } from "@/lib/day-plan/reports";
import { calendarDaySchema } from "@/lib/day-plan/schemas";
import { todayFor } from "@/lib/day-plan/service";
import { peopleUsingDayPlan } from "@/lib/day-plan/team";
import { addDays } from "@/lib/day-plan/time";
import { getCtx } from "@/lib/permissions/ctx";
import * as workspaceService from "@/lib/workspaces/service";

export const instant = false;

/**
 * Day plan: the daily work plan. `?day=YYYY-MM-DD` opens another day (the client
 * keeps it in the URL); without it the person's today in their timezone.
 */
export default async function DayPlanPage({
  params,
  searchParams,
}: {
  params: Promise<{ ws: string }>;
  searchParams: Promise<{ day?: string | string[] }>;
}) {
  const [{ ws }, { day }] = await Promise.all([params, searchParams]);
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const today = await todayFor(ctx);
  const requested = calendarDaySchema.safeParse(day);
  const selected = requested.success ? requested.data : today;
  const [t, nav, report, noticeSeen, users, range] = await Promise.all([
    getTranslations("dayPlan"),
    getTranslations("nav"),
    dailyReport(ctx, workspace.id, { day: selected }),
    dayPlanNoticeSeen(ctx),
    peopleUsingDayPlan(workspace.id),
    // The range report opens on the selected day and the six before it.
    rangeReport(ctx, workspace.id, { from: addDays(selected, -6), to: selected }),
  ]);
  // You can always report on yourself, also before your first item.
  const people = users.some((person) => person.userId === ctx.userId)
    ? users
    : [{ userId: ctx.userId, name: range.person.name, title: null }, ...users];

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("dayPlan")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={t("title")} meta={t("meta")} />
        <DayPlanClient
          key={`${workspace.id}:${report.userId}`}
          workspaceId={workspace.id}
          workspaceSlug={workspace.slug}
          initial={report}
          today={today}
          noticeSeen={noticeSeen}
          people={people}
          initialRange={range}
        />
      </div>
    </>
  );
}
