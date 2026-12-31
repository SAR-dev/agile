import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { TeamView } from "@/components/day-plan/team-view";
import { PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { calendarDaySchema } from "@/lib/day-plan/schemas";
import { todayFor } from "@/lib/day-plan/service";
import { teamDay } from "@/lib/day-plan/team";
import { getCtx } from "@/lib/permissions/ctx";
import * as workspaceService from "@/lib/workspaces/service";

export const instant = false;

/** Team view: who is working on what, on a 24-hour line per person. `?day=` opens another day. */
export default async function TeamNowPage({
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
  const [t, nav, team] = await Promise.all([
    getTranslations("dayPlan"),
    getTranslations("nav"),
    teamDay(ctx, workspace.id, { day: selected }),
  ]);

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("team")]} />
      <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-5 p-5">
        <PageHeader title={t("teamTitle")} meta={t("teamMeta")} />
        <TeamView workspaceId={workspace.id} initial={team} today={today} currentUserId={ctx.userId} />
      </div>
    </>
  );
}
