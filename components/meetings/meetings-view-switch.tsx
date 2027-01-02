"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { type MeetingsFilterState, meetingsCalendarHref, meetingsListHref } from "@/lib/meetings/calendar-model";
import { cn } from "@/lib/utils";

/** `List | Calendar | Places | People` switch for the meetings page header; the search, kind, project and archived filters travel with the switch. */
export function MeetingsViewSwitch({
  ws,
  active,
  filters,
}: {
  ws: string;
  active: "list" | "calendar" | "places" | "people";
  filters: MeetingsFilterState;
}) {
  const t = useTranslations("meetings");
  const items = [
    { key: "list", label: t("viewList"), href: meetingsListHref(ws, filters) },
    { key: "calendar", label: t("viewCalendar"), href: meetingsCalendarHref(ws, filters) },
    { key: "places", label: t("viewPlaces"), href: `/w/${ws}/meetings/places` },
    { key: "people", label: t("viewPeople"), href: `/w/${ws}/meetings/people` },
  ] as const;
  return (
    <nav aria-label={t("viewSwitchLabel")} className="flex gap-1" data-slot="meetings-view-switch">
      {items.map((item) => (
        <Link
          key={item.key}
          href={item.href}
          aria-current={active === item.key ? "page" : undefined}
          className={cn(
            "rounded-full px-2.5 py-1 text-xs text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40",
            active === item.key && "bg-primary-subtle font-medium text-primary-strong",
          )}
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}
