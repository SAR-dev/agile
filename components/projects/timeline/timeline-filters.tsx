"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import { hasTimelineFilters, TIMELINE_CATEGORIES, type TimelineCategory, type TimelineFilterState, timelineHref } from "./timeline-params";

type Option = { value: string; label: string };

type Props = {
  basePath: string;
  state: TimelineFilterState;
  /** Open issues past their due date in this project, ignoring the other filters. */
  overdueCount: number;
  options: { assignees: Option[]; types: Option[]; sprints: Option[] };
};

const PILL =
  "rounded-full px-2.5 py-1 text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40 aria-[current=true]:bg-primary-subtle aria-[current=true]:font-medium aria-[current=true]:text-primary-strong";

/** Timeline filters. Every choice is a URL, so the page stays shareable and the server does the filtering. */
export function TimelineFilters({ basePath, state, overdueCount, options }: Props) {
  const t = useTranslations("calendarView");
  const te = useTranslations("enums");
  const router = useRouter();

  const categoryLabel = (value: TimelineCategory) =>
    value === "all" ? t("filterAll") : te(value === "doing" ? "issueStatus.in_progress" : (`issueStatus.${value}` as "issueStatus.todo"));

  const select = (id: string, label: string, value: string, entries: Option[], patch: (value: string) => Partial<TimelineFilterState>) => (
    <select
      id={id}
      aria-label={label}
      value={value}
      onChange={(event) => router.push(timelineHref(basePath, { ...state, ...patch(event.target.value) }))}
      className="h-7 rounded-md border border-border bg-card px-2 text-xs text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
    >
      <option value="">{label}</option>
      {entries.map((entry) => (
        <option key={entry.value} value={entry.value}>
          {entry.label}
        </option>
      ))}
    </select>
  );

  return (
    <div className="flex flex-wrap items-center gap-2" data-slot="timeline-filters">
      {select("timeline-assignee", t("filterAssignee"), state.assignee, options.assignees, (assignee) => ({ assignee }))}
      {select("timeline-type", t("filterType"), state.type, options.types, (type) => ({ type }))}
      {select("timeline-sprint", t("filterSprint"), state.sprint, options.sprints, (sprint) => ({ sprint }))}
      <fieldset className="m-0 flex flex-wrap gap-1 border-0 p-0">
        <legend className="sr-only">{t("filterLabel")}</legend>
        {TIMELINE_CATEGORIES.map((value) => (
          <Link
            key={value}
            href={timelineHref(basePath, { ...state, category: value })}
            aria-current={state.category === value}
            className={PILL}
          >
            {categoryLabel(value)}
          </Link>
        ))}
      </fieldset>
      {overdueCount > 0 || state.overdue ? (
        <Link
          href={timelineHref(basePath, { ...state, overdue: !state.overdue })}
          aria-current={state.overdue}
          className={cn(
            "rounded-full bg-danger-subtle px-2.5 py-1 text-xs font-medium text-danger-strong outline-none hover:bg-danger-subtle/70 focus-visible:ring-2 focus-visible:ring-ring/40",
            state.overdue && "ring-1 ring-danger-strong/50",
          )}
        >
          {t("overdue", { count: overdueCount })}
        </Link>
      ) : null}
      {hasTimelineFilters(state) ? (
        <Link href={basePath} className="text-xs text-muted-foreground underline-offset-2 hover:underline">
          {t("clearFilters")}
        </Link>
      ) : null}
    </div>
  );
}
