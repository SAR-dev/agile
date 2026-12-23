import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { MyDayClient } from "@/components/my-day/my-day-client";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { myDayNoticeSeen } from "@/lib/my-day/notice";
import { dailyReport, rangeReport } from "@/lib/my-day/reports";
import { calendarDaySchema } from "@/lib/my-day/schemas";
import { todayFor } from "@/lib/my-day/service";
import { peopleUsingMyDay } from "@/lib/my-day/team";
import { addDays } from "@/lib/my-day/time";
import { getCtx } from "@/lib/permissions/ctx";
import * as workspaceService from "@/lib/workspaces/service";

export const instant = false;

/**
 * My day: the daily work plan. `?day=YYYY-MM-DD` opens another day (the client
 * keeps it in the URL); without it the person's today in their timezone.
 */
export default async function MyDayPage({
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
    getTranslations("myDay"),
    getTranslations("nav"),
    dailyReport(ctx, workspace.id, { day: selected }),
    myDayNoticeSeen(ctx),
    peopleUsingMyDay(workspace.id),
    // The range report opens on the selected day and the six before it.
    rangeReport(ctx, workspace.id, { from: addDays(selected, -6), to: selected }),
  ]);
  // You can always report on yourself, also before your first item.
  const people = users.some((person) => person.userId === ctx.userId)
    ? users
    : [{ userId: ctx.userId, name: range.person.name, title: null }, ...users];

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("myDay")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={t("title")} meta={t("meta")} />
        <MyDayClient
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
