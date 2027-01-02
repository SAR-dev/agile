"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { MeetingsFilterState } from "@/lib/meetings/calendar-model";
import { MeetingsFilters } from "./meetings-filters";

type Props = {
  /** Projects the viewer can see: the project filter's options. */
  projects: { key: string; name: string }[];
  places?: { id: string; name: string }[];
  members?: { id: string; name: string }[];
  viewerId?: string;
  filters: MeetingsFilterState;
  onChange: (next: MeetingsFilterState) => void;
  newHref: string;
  canCreate: boolean;
  /** Spaces the viewer can create pages in: "New meeting" needs one for the agenda page. */
  hasEditableSpace: boolean;
};

/** Search plus the shared filters (kind, project, archived) for the meetings calendar. */
export function MeetingsCalendarFilters({
  projects,
  places,
  members = [],
  viewerId,
  filters,
  onChange,
  newHref,
  canCreate,
  hasEditableSpace,
}: Props) {
  const t = useTranslations("meetings");
  const [query, setQuery] = React.useState(filters.q ?? "");
  // Back/forward and "Clear filters" change the URL under the input.
  React.useEffect(() => setQuery(filters.q ?? ""), [filters.q]);

  // A search typed but not submitted still applies when another filter changes.
  const withQuery = (next: MeetingsFilterState): MeetingsFilterState => ({ ...next, q: query.trim() || undefined });

  return (
    <div className="flex flex-wrap items-center gap-2" data-slot="meetings-calendar-filters">
      <form
        className="w-full sm:w-56"
        onSubmit={(event) => {
          event.preventDefault();
          onChange(withQuery(filters));
        }}
      >
        <Input
          type="search"
          value={query}
          placeholder={t("searchPlaceholder")}
          aria-label={t("searchPlaceholder")}
          onChange={(event) => setQuery(event.target.value)}
        />
      </form>
      {members.length > 0 ? (
        <>
          <select
            aria-label={t("people.calendarOf")}
            value={filters.member ?? ""}
            onChange={(event) => onChange(withQuery({ ...filters, member: event.target.value || undefined }))}
            className="h-8 rounded-lg border border-border bg-card px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            <option value="">{t("people.everyone")}</option>
            {members.map((member) => (
              <option key={member.id} value={member.id}>
                {member.name}
              </option>
            ))}
          </select>
          {viewerId ? (
            <Button
              type="button"
              size="sm"
              variant={filters.member === viewerId ? "subtle" : "secondary"}
              aria-pressed={filters.member === viewerId}
              onClick={() => onChange(withQuery({ ...filters, member: filters.member === viewerId ? undefined : viewerId }))}
            >
              {t("people.myCalendar")}
            </Button>
          ) : null}
        </>
      ) : null}
      <MeetingsFilters filters={filters} projects={projects} places={places} onChange={(next) => onChange(withQuery(next))} />
      <span className="flex-1" />
      {canCreate && !hasEditableSpace ? <span className="text-xs text-muted-foreground">{t("noEditableSpace")}</span> : null}
      {canCreate ? (
        hasEditableSpace ? (
          <Button asChild>
            <Link href={newHref}>{t("new")}</Link>
          </Button>
        ) : (
          <Button type="button" disabled>
            {t("new")}
          </Button>
        )
      ) : null}
    </div>
  );
}
