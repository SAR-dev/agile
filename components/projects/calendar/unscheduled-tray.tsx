"use client";

import { useTranslations } from "next-intl";
import { IssueKey } from "@/components/ui/issue-meta";
import { CALENDAR_TRAY_DRAG_TYPE } from "@/lib/projects/calendar-model";

type TrayEntry = { id: string; label: string; projectKey?: string; number?: number };

/**
 * The unscheduled tray: open issues without dates. Drag one onto a week day to
 * give it a due date; the drop target lives in WeekCalendar.
 */
export function UnscheduledTray({ entries, total }: { entries: TrayEntry[]; total: number }) {
  const t = useTranslations("calendarView");
  return (
    <section
      aria-label={t("unscheduled")}
      className="flex flex-wrap items-center gap-1.5 rounded-lg border border-dashed border-border-strong p-2"
      data-slot="unscheduled-tray"
    >
      <span className="text-xs font-semibold text-muted-foreground">
        {t("unscheduled")} · {total}
      </span>
      {entries.map((entry) => (
        <button
          key={entry.id}
          type="button"
          draggable
          onDragStart={(event) => {
            event.dataTransfer.setData(CALENDAR_TRAY_DRAG_TYPE, entry.id);
            event.dataTransfer.effectAllowed = "move";
          }}
          className="flex cursor-grab items-center gap-1 rounded-full border border-border bg-card px-2 py-0.5 text-xs active:cursor-grabbing"
        >
          {entry.projectKey && entry.number ? <IssueKey projectKey={entry.projectKey} number={entry.number} /> : null}
          <span className="max-w-48 truncate">{entry.label}</span>
        </button>
      ))}
      {total > entries.length ? (
        <span className="text-xs text-muted-foreground">{t("trayMore", { count: total - entries.length })}</span>
      ) : null}
      <span className="text-xs text-muted-foreground">{t("dragHint")}</span>
    </section>
  );
}
