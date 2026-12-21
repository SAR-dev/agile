"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { MeetingsFilterState } from "@/lib/meetings/calendar-model";
import { MEETING_KINDS, type MeetingKind } from "@/lib/meetings/types";
import { cn } from "@/lib/utils";

type Props = {
  /** Projects the viewer can see: the tag filter's options. */
  projects: { key: string; name: string }[];
  filters: MeetingsFilterState;
  onChange: (next: MeetingsFilterState) => void;
  newHref: string;
  canCreate: boolean;
  /** Spaces the viewer can create pages in: "New meeting" needs one for the agenda page. */
  hasEditableSpace: boolean;
};

const pill = "rounded-full px-2.5 py-1 text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40";
const pillOn = "bg-primary-subtle font-medium text-primary-strong";

/** Search, kind select, archived pill, project select and New meeting for the meetings calendar. */
export function MeetingsCalendarFilters({ projects, filters, onChange, newHref, canCreate, hasEditableSpace }: Props) {
  const t = useTranslations("meetings");
  const [query, setQuery] = React.useState(filters.q ?? "");
  // Back/forward and "Clear filters" change the URL under the input.
  React.useEffect(() => setQuery(filters.q ?? ""), [filters.q]);

  // A search typed but not submitted still applies when another filter changes.
  const change = (patch: Partial<MeetingsFilterState>) => onChange({ ...filters, q: query.trim() || undefined, ...patch });

  return (
    <div className="flex flex-wrap items-center gap-2" data-slot="meetings-calendar-filters">
      <form
        className="w-full sm:w-56"
        onSubmit={(event) => {
          event.preventDefault();
          change({});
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
      <select
        aria-label={t("filterKind")}
        value={filters.kind ?? ""}
        onChange={(event) => change({ kind: (event.target.value || undefined) as MeetingKind | undefined })}
        className="h-8 rounded-lg border border-border bg-card px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        <option value="">{t("allKinds")}</option>
        {MEETING_KINDS.map((entry) => (
          <option key={entry} value={entry}>
            {t(`kind.${entry}`)}
          </option>
        ))}
      </select>
      <select
        aria-label={t("filterProject")}
        value={filters.project ?? ""}
        onChange={(event) => change({ project: event.target.value || undefined })}
        className="h-8 rounded-lg border border-border bg-card px-2 text-xs outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        <option value="">{t("allProjects")}</option>
        {projects.map((project) => (
          <option key={project.key} value={project.key}>
            {project.name} ({project.key})
          </option>
        ))}
      </select>
      <button
        type="button"
        aria-pressed={Boolean(filters.archived)}
        onClick={() => change({ archived: !filters.archived })}
        className={cn(pill, filters.archived ? pillOn : "text-muted-foreground")}
      >
        {t("showArchived")}
      </button>
      <span className="flex-1" />
      {canCreate && !hasEditableSpace ? <span className="text-xs text-muted-foreground">{t("noEditableSpace")}</span> : null}
      {canCreate ? (
        hasEditableSpace ? (
          <Button asChild size="sm">
            <Link href={newHref}>{t("new")}</Link>
          </Button>
        ) : (
          <Button type="button" size="sm" disabled>
            {t("new")}
          </Button>
        )
      ) : null}
    </div>
  );
}
