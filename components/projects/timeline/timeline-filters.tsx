"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ActiveFilterChips, FilterField, FilterSheet, type FilterValues } from "@/components/ui/filter-sheet";
import { Toggle } from "@/components/ui/toggle-group";
import { hasTimelineFilters, TIMELINE_CATEGORIES, type TimelineCategory, type TimelineFilterState, timelineHref } from "./timeline-params";

type Option = { value: string; label: string };

type Props = {
  basePath: string;
  state: TimelineFilterState;
  /** Open tickets past their due date in this project, ignoring the other filters. */
  overdueCount: number;
  options: { assignees: Option[]; types: Option[]; sprints: Option[] };
};

const CHIP = "h-7 px-2.5 text-xs";
const SELECT = "h-8 rounded-lg border border-border bg-card px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40";

/** Timeline filters behind one sheet. Every choice is a URL, so the page stays shareable and the server does the filtering. */
export function TimelineFilters({ basePath, state, overdueCount, options }: Props) {
  const t = useTranslations("calendarView");
  const te = useTranslations("enums");
  const tf = useTranslations("filters");
  const router = useRouter();

  const categoryLabel = (value: TimelineCategory) =>
    value === "all"
      ? t("filterAll")
      : te(value === "doing" ? "ticketStatus.in_progress" : (`ticketStatus.${value}` as "ticketStatus.todo"));
  const optionName = (entries: Option[], value: string) => entries.find((entry) => entry.value === value)?.label ?? value;

  const active = [
    ...(state.category !== "all" ? [{ key: "category", label: tf("chipCategory", { name: categoryLabel(state.category) }) }] : []),
    ...(state.overdue ? [{ key: "overdue", label: tf("chipOverdue") }] : []),
    ...(state.assignee ? [{ key: "assignee", label: tf("chipAssignee", { name: optionName(options.assignees, state.assignee) }) }] : []),
    ...(state.type ? [{ key: "type", label: tf("chipType", { name: optionName(options.types, state.type) }) }] : []),
    ...(state.sprint ? [{ key: "sprint", label: tf("chipSprint", { name: optionName(options.sprints, state.sprint) }) }] : []),
  ];
  const initial: FilterValues = {
    category: state.category === "all" ? "" : state.category,
    overdue: state.overdue ? "1" : "",
    assignee: state.assignee,
    type: state.type,
    sprint: state.sprint,
  };
  const go = (next: TimelineFilterState) => router.push(timelineHref(basePath, next));
  const remove = (key: string) => {
    if (key === "category") go({ ...state, category: "all" });
    else if (key === "overdue") go({ ...state, overdue: false });
    else if (key === "assignee") go({ ...state, assignee: "" });
    else if (key === "type") go({ ...state, type: "" });
    else if (key === "sprint") go({ ...state, sprint: "" });
  };

  return (
    <div className="flex flex-col items-start gap-2" data-slot="timeline-filters">
      <FilterSheet
        active={active}
        initial={initial}
        onApply={(draft) =>
          go({
            category: (draft.category as TimelineCategory) || "all",
            overdue: draft.overdue === "1",
            assignee: draft.assignee ?? "",
            type: draft.type ?? "",
            sprint: draft.sprint ?? "",
          })
        }
      >
        {(draft, set) => (
          <>
            <FilterField id="timeline-category" label={t("filterLabel")}>
              <select
                id="timeline-category"
                value={draft.category ?? ""}
                onChange={(event) => set("category", event.target.value)}
                className={SELECT}
              >
                {TIMELINE_CATEGORIES.map((value) => (
                  <option key={value} value={value === "all" ? "" : value}>
                    {categoryLabel(value)}
                  </option>
                ))}
              </select>
            </FilterField>
            <FilterField id="timeline-assignee" label={t("filterAssignee")}>
              <select
                id="timeline-assignee"
                value={draft.assignee ?? ""}
                onChange={(event) => set("assignee", event.target.value)}
                className={SELECT}
              >
                <option value="">{t("filterAssignee")}</option>
                {options.assignees.map((entry) => (
                  <option key={entry.value} value={entry.value}>
                    {entry.label}
                  </option>
                ))}
              </select>
            </FilterField>
            <FilterField id="timeline-type" label={t("filterType")}>
              <select id="timeline-type" value={draft.type ?? ""} onChange={(event) => set("type", event.target.value)} className={SELECT}>
                <option value="">{t("filterType")}</option>
                {options.types.map((entry) => (
                  <option key={entry.value} value={entry.value}>
                    {entry.label}
                  </option>
                ))}
              </select>
            </FilterField>
            <FilterField id="timeline-sprint" label={t("filterSprint")}>
              <select
                id="timeline-sprint"
                value={draft.sprint ?? ""}
                onChange={(event) => set("sprint", event.target.value)}
                className={SELECT}
              >
                <option value="">{t("filterSprint")}</option>
                {options.sprints.map((entry) => (
                  <option key={entry.value} value={entry.value}>
                    {entry.label}
                  </option>
                ))}
              </select>
            </FilterField>
            {overdueCount > 0 || state.overdue ? (
              <Toggle pressed={draft.overdue === "1"} onPressedChange={(next) => set("overdue", next ? "1" : "")} className={CHIP}>
                {t("overdue", { count: overdueCount })}
              </Toggle>
            ) : null}
          </>
        )}
      </FilterSheet>
      {hasTimelineFilters(state) ? <ActiveFilterChips active={active} onRemove={remove} onClear={() => router.push(basePath)} /> : null}
    </div>
  );
}
