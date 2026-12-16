"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import type { StatusCategory } from "@/components/ui/lozenge";
import { MonthCalendar, type MonthCalendarDay } from "@/components/ui/month-calendar";
import { cn } from "@/lib/utils";

export type CalendarCategoryFilter = "all" | StatusCategory;

type Props = {
  /** Workspace slug, for issue links (`/w/<ws>/issues/<key>`). */
  ws: string;
  projectKey: string;
  /** Any date inside the shown month (UTC). */
  month: Date;
  days: MonthCalendarDay[];
  category: CalendarCategoryFilter;
  /** Meetings are shown unless the URL says `meetings=0`. */
  showMeetings: boolean;
};

/**
 * Project calendar: month navigation + status-category filter (both reflected
 * in the URL so views are shareable) over the shared `MonthCalendar` grid.
 * Selecting an entry opens the issue page.
 */
export function CalendarClient({ ws, projectKey, month, days, category, showMeetings }: Props) {
  const tc = useTranslations("common");
  const t = useTranslations("calendarView");
  const ts = useTranslations("sharedUi");
  const te = useTranslations("enums");
  const locale = useLocale();
  const router = useRouter();
  const pathname = usePathname();

  const navigate = React.useCallback(
    (nextMonth: Date, nextCategory: CalendarCategoryFilter, nextShowMeetings: boolean) => {
      const params = new URLSearchParams();
      params.set("month", nextMonth.toISOString().slice(0, 7));
      if (nextCategory !== "all") params.set("category", nextCategory);
      if (!nextShowMeetings) params.set("meetings", "0");
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
    },
    [pathname, router],
  );

  const shift = (delta: number) =>
    navigate(new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + delta, 1)), category, showMeetings);
  const goToday = () => {
    const now = new Date();
    navigate(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)), category, showMeetings);
  };

  const labelFor = (value: CalendarCategoryFilter): string =>
    value === "all" ? t("filterAll") : te(value === "doing" ? "issueStatus.in_progress" : (`issueStatus.${value}` as "issueStatus.todo"));

  return (
    <div className="flex flex-col gap-3" data-slot="project-calendar">
      <div className="flex flex-wrap items-center gap-2" data-slot="calendar-toolbar">
        <Button type="button" variant="ghost" size="icon-sm" aria-label={tc("previousMonth")} onClick={() => shift(-1)}>
          <ChevronLeft className="size-4" />
        </Button>
        <span className="min-w-32 text-center text-sm font-semibold" aria-live="polite">
          {new Intl.DateTimeFormat(locale, { month: "long", year: "numeric", timeZone: "UTC" }).format(month)}
        </span>
        <Button type="button" variant="ghost" size="icon-sm" aria-label={tc("nextMonth")} onClick={() => shift(1)}>
          <ChevronRight className="size-4" />
        </Button>
        <Button type="button" variant="secondary" size="sm" onClick={goToday}>
          {ts("calendar.today")}
        </Button>
        <button
          type="button"
          aria-pressed={showMeetings}
          onClick={() => navigate(month, category, !showMeetings)}
          className={cn(
            "rounded-full px-2.5 py-1 text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40",
            showMeetings && "bg-primary-subtle font-medium text-primary-strong",
          )}
        >
          {t("toggleMeetings")}
        </button>
        <span className="flex-1" />
        <fieldset className="m-0 flex flex-wrap gap-1 border-0 p-0">
          <legend className="sr-only">{t("filterLabel")}</legend>
          {(["all", "todo", "doing", "done"] as const).map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={category === value}
              onClick={() => navigate(month, value, showMeetings)}
              className={cn(
                "rounded-full px-2.5 py-1 text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40",
                category === value && "bg-primary-subtle font-medium text-primary-strong",
              )}
            >
              {labelFor(value)}
            </button>
          ))}
        </fieldset>
      </div>
      <MonthCalendar
        month={month}
        days={days}
        hideToolbar
        maxChipsPerDay={2}
        onMonthChange={(next) => navigate(next, category, showMeetings)}
        onSelectEntry={(id) =>
          id.startsWith("meeting:")
            ? router.push(`/w/${ws}/p/${projectKey}/meetings/${id.slice("meeting:".length)}`)
            : router.push(`/w/${ws}/issues/${id}`)
        }
      />
    </div>
  );
}
