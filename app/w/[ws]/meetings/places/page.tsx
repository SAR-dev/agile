import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { MeetingsViewSwitch } from "@/components/meetings/meetings-view-switch";
import { PlaceDayGrid } from "@/components/meetings/place-day-grid";
import { PlaceSearchForm } from "@/components/meetings/place-search-form";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { ShellBreadcrumb } from "@/components/shell/workspace-shell";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { getUserTimeZone } from "@/lib/auth/user";
import { shiftISODate } from "@/lib/calendar/model";
import { formatDate, todayISO } from "@/lib/format/date";
import { getCtx } from "@/lib/permissions/ctx";
import { findFreePlaces, loadPlaceDay } from "@/lib/places/availability";
import { parsePlaceSearch } from "@/lib/places/search-params";
import * as workspaceService from "@/lib/workspaces/service";

type Props = {
  params: Promise<{ ws: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export const instant = false;

/** One day with a column per place, and a search for the places free at a given time. */
export default async function MeetingPlacesPage({ params, searchParams }: Props) {
  const { ws } = await params;
  const query = await searchParams;
  const ctx = await getCtx();
  if (!ctx) redirect("/login");
  const workspace = await workspaceService.getBySlugScoped(ctx, ws).catch(() => notFound());
  const [t, nav, locale, timeZone] = await Promise.all([
    getTranslations("meetings"),
    getTranslations("nav"),
    getLocale(),
    getUserTimeZone(ctx.userId),
  ]);
  const search = parsePlaceSearch(query, todayISO(timeZone));
  const [columns, free] = await Promise.all([
    loadPlaceDay(ctx, workspace.id, search.date, timeZone),
    search.time
      ? findFreePlaces(ctx, workspace.id, { date: search.date, time: search.time, durationMinutes: search.durationMinutes, timeZone })
      : null,
  ]);
  const base = `/w/${workspace.slug}/meetings`;
  const dayHref = (date: string) => `${base}/places?date=${date}`;

  return (
    <>
      <ShellBreadcrumb items={[workspace.name, nav("meetings"), t("viewPlaces")]} />
      <PageHeader title={nav("meetings")} actions={<MeetingsViewSwitch ws={workspace.slug} active="places" filters={{}} />} />
      <PageBody>
        <PlaceSearchForm search={search} />
        {free ? (
          <section aria-label={t("freePlaces")} className="rounded-lg border border-border bg-card p-3 text-sm">
            <h2 className="font-semibold">{t("freePlaces")}</h2>
            {free.length === 0 ? (
              <p className="mt-1 text-muted-foreground">{t("noFreePlaces")}</p>
            ) : (
              <ul className="mt-1 flex flex-wrap gap-x-4 gap-y-1">
                {free.map((place) => (
                  <li key={place.id}>
                    {place.capacity ? t("placeWithCapacity", { name: place.name, capacity: place.capacity }) : place.name}
                    {place.note ? <span className="text-muted-foreground"> ({place.note})</span> : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <Button asChild variant="secondary" size="sm">
            <Link href={dayHref(shiftISODate(search.date, -1))}>{t("previousDay")}</Link>
          </Button>
          <span className="text-sm font-semibold">{formatDate(search.date, locale, "UTC")}</span>
          <Button asChild variant="secondary" size="sm">
            <Link href={dayHref(shiftISODate(search.date, 1))}>{t("nextDay")}</Link>
          </Button>
        </div>
        {columns.length === 0 ? (
          <EmptyState
            title={t("noPlaces")}
            action={
              <Button asChild variant="secondary">
                <Link href={`/w/${workspace.slug}/settings/places`}>{t("managePlaces")}</Link>
              </Button>
            }
          />
        ) : (
          <PlaceDayGrid columns={columns} meetingsHref={base} />
        )}
      </PageBody>
    </>
  );
}
