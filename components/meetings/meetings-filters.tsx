"use client";

import { useTranslations } from "next-intl";
import { ActiveFilterChips, FilterField, FilterSheet, type FilterValues } from "@/components/ui/filter-sheet";
import { Toggle } from "@/components/ui/toggle-group";
import type { MeetingsFilterState } from "@/lib/meetings/calendar-model";
import { MEETING_KINDS, type MeetingKind } from "@/lib/meetings/types";

const CHIP = "h-7 px-2.5 text-xs";

/** Kind, project, place and archived as one filter sheet, shared by the meeting list and the calendar. */
export function MeetingsFilters({
  filters,
  projects,
  places = [],
  onChange,
}: {
  filters: MeetingsFilterState;
  projects: { key: string; name: string }[];
  places?: { id: string; name: string }[];
  onChange: (next: MeetingsFilterState) => void;
}) {
  const t = useTranslations("meetings");
  const tf = useTranslations("filters");
  const projectName = projects.find((project) => project.key === filters.project)?.name;
  const placeName = places.find((place) => place.id === filters.place)?.name;
  const active = [
    ...(filters.kind ? [{ key: "kind", label: tf("chipKind", { name: t(`kind.${filters.kind}`) }) }] : []),
    ...(filters.project ? [{ key: "project", label: tf("chipProject", { name: projectName ?? filters.project }) }] : []),
    ...(filters.place ? [{ key: "place", label: t("chipPlace", { name: placeName ?? "" }) }] : []),
    ...(filters.archived ? [{ key: "archived", label: tf("chipArchived") }] : []),
  ];
  const initial: FilterValues = {
    kind: filters.kind ?? "",
    project: filters.project ?? "",
    place: filters.place ?? "",
    archived: filters.archived ? "1" : "",
  };
  const clearAll = () => onChange({ ...filters, kind: undefined, project: undefined, place: undefined, archived: undefined });
  const remove = (key: string) => {
    if (key === "kind") onChange({ ...filters, kind: undefined });
    else if (key === "project") onChange({ ...filters, project: undefined });
    else if (key === "place") onChange({ ...filters, place: undefined });
    else if (key === "archived") onChange({ ...filters, archived: undefined });
  };

  return (
    <div className="flex flex-col gap-2">
      <FilterSheet
        active={active}
        initial={initial}
        onApply={(draft) =>
          onChange({
            ...filters,
            kind: (draft.kind as MeetingKind) || undefined,
            project: draft.project || undefined,
            place: draft.place || undefined,
            archived: draft.archived === "1" ? true : undefined,
          })
        }
      >
        {(draft, set) => (
          <>
            <FilterField id="meetings-filter-kind" label={t("kind.label")}>
              <select
                id="meetings-filter-kind"
                value={draft.kind ?? ""}
                onChange={(event) => set("kind", event.target.value)}
                className="h-8 rounded-lg border border-border bg-card px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                <option value="">{t("kind.label")}</option>
                {MEETING_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {t(`kind.${kind}`)}
                  </option>
                ))}
              </select>
            </FilterField>
            <FilterField id="meetings-filter-project" label={t("filterProject")}>
              <select
                id="meetings-filter-project"
                value={draft.project ?? ""}
                onChange={(event) => set("project", event.target.value)}
                className="h-8 rounded-lg border border-border bg-card px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                <option value="">{t("allProjects")}</option>
                {projects.map((project) => (
                  <option key={project.key} value={project.key}>
                    {project.name} ({project.key})
                  </option>
                ))}
              </select>
            </FilterField>
            {places.length > 0 ? (
              <FilterField id="meetings-filter-place" label={t("place")}>
                <select
                  id="meetings-filter-place"
                  value={draft.place ?? ""}
                  onChange={(event) => set("place", event.target.value)}
                  className="h-8 rounded-lg border border-border bg-card px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  <option value="">{t("allPlaces")}</option>
                  {places.map((place) => (
                    <option key={place.id} value={place.id}>
                      {place.name}
                    </option>
                  ))}
                </select>
              </FilterField>
            ) : null}
            <Toggle pressed={draft.archived === "1"} onPressedChange={(archived) => set("archived", archived ? "1" : "")} className={CHIP}>
              {t("showArchived")}
            </Toggle>
          </>
        )}
      </FilterSheet>
      <ActiveFilterChips active={active} onRemove={remove} onClear={clearAll} />
    </div>
  );
}
