import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { z } from "zod";
import { LeaveCard } from "@/components/meetings/leave-card";
import { MeetingsViewSwitch } from "@/components/meetings/meetings-view-switch";
import { PlaceDayGrid } from "@/components/meetings/place-day-grid";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { getUserTimeZone } from "@/lib/auth/user";
import { isValidISODate, shiftISODate } from "@/lib/calendar/model";
import { formatDate, todayISO } from "@/lib/format/date";
import { loadPeopleDay } from "@/lib/people/availability";
import { listLeave } from "@/lib/people/leave";
import { can } from "@/lib/permissions/can";
import { getCtx } from "@/lib/permissions/ctx";
import * as workspaceService from "@/lib/workspaces/service";

type Props = {
  params: Promise<{ ws: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export const instant = false;

/** More columns than this are too narrow to read. */
const MAX_PEOPLE = 8;

/** Compare members' days side by side (`?date=&who=&who=`), and record your own leave. */
export default async function MeetingPeoplePage({ params, searchParams }: Props) {
  const { ws } = await params;
  const query = await searchParams;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const [t, nav, locale, timeZone, members] = await Promise.all([
    getTranslations("meetings"),
    getTranslations("nav"),
    getLocale(),
    getUserTimeZone(ctx.userId),
    workspaceService.listMembers(ctx, ws),
  ]);
  const today = todayISO(timeZone);
  const date = typeof query.date === "string" && isValidISODate(query.date) ? query.date : today;
  const requested = [query.who ?? []].flat().filter((id) => z.uuid().safeParse(id).success);
  const who = (requested.length > 0 ? requested : [ctx.userId]).slice(0, MAX_PEOPLE);
  const [columns, myLeave] = await Promise.all([
    loadPeopleDay(ctx, workspace.id, who, date, timeZone),
    listLeave(ctx, workspace.id, { userIds: [ctx.userId], from: today }),
  ]);
  const base = `/w/${workspace.slug}/meetings`;
  const dayHref = (day: string) => `${base}/people?${new URLSearchParams([["date", day], ...who.map((id) => ["who", id])])}`;

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("meetings"), t("viewPeople")]} />
      <PageHeader title={nav("meetings")} actions={<MeetingsViewSwitch ws={workspace.slug} active="people" filters={{}} />} />
      <PageBody>
        {/* A plain GET form: the comparison lives in the URL. The key resets the inputs when it changes. */}
        <form key={`${date} ${who.join()}`} method="get" className="grid gap-2" data-slot="people-search">
          <fieldset className="flex max-h-32 flex-wrap gap-x-4 gap-y-1 overflow-y-auto">
            <legend className="mb-1 text-sm font-medium">{t("people.compare", { max: MAX_PEOPLE })}</legend>
            {members
              .filter((member) => !member.deactivatedAt)
              .map((member) => (
                <label key={member.id} className="flex items-center gap-1.5 text-sm">
                  <input type="checkbox" name="who" value={member.id} defaultChecked={who.includes(member.id)} className="accent-primary" />
                  {member.name}
                </label>
              ))}
          </fieldset>
          <div className="flex flex-wrap items-end gap-2">
            <div className="grid gap-1.5">
              <Label htmlFor="people-date">{t("date")}</Label>
              <Input id="people-date" name="date" type="date" required defaultValue={date} className="w-40" />
            </div>
            <Button type="submit">{t("people.show")}</Button>
          </div>
        </form>
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="secondary" size="sm">
            <Link href={dayHref(shiftISODate(date, -1))}>{t("previousDay")}</Link>
          </Button>
          <span className="text-sm font-semibold">{formatDate(date, locale, "UTC")}</span>
          <Button asChild variant="secondary" size="sm">
            <Link href={dayHref(shiftISODate(date, 1))}>{t("nextDay")}</Link>
          </Button>
        </div>
        <PlaceDayGrid
          columns={columns.map((column) => ({
            id: column.id,
            name: column.onLeave ? t("people.onLeaveNamed", { name: column.name }) : column.name,
            blocks: column.blocks,
            allDay: column.allDay,
          }))}
          meetingsHref={base}
        />
        {can(ctx, "meeting:edit", { workspaceId: workspace.id }) ? <LeaveCard workspaceId={workspace.id} entries={myLeave} /> : null}
      </PageBody>
    </>
  );
}
