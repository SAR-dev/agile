"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { formatIsoDate, headerSegments, isoAtOffset, PX_PER_DAY, quarterOf, type Zoom } from "@/components/projects/gantt/gantt-model";
import { TicketSheet } from "@/components/tickets/ticket-sheet";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import type { StatusCategory } from "@/components/ui/lozenge";
import { cn } from "@/lib/utils";
import type { BuiltTimeline, TimelineRow } from "./timeline-model";

/** Bars use the status bar tones; overdue overrides them so late work stands out whatever its status. */
const BAR_TONE: Record<StatusCategory, string> = {
  todo: "bg-status-todo-bar text-status-todo-fg",
  doing: "bg-status-progress-bar text-status-progress-fg",
  done: "bg-status-done-bar text-status-done-fg",
};
const OVERDUE_TONE = "bg-danger-subtle text-danger-strong ring-1 ring-danger-strong/50";
const DOT_TONE: Record<StatusCategory, string> = {
  todo: "bg-status-todo-bar",
  doing: "bg-status-progress-bar",
  done: "bg-status-done-bar",
};

/** Keep a little of the past in view when jumping to today. */
const TODAY_LEAD_PX = 96;

type Props = {
  ws: string;
  workspaceId: string;
  timeline: BuiltTimeline;
  initialZoom?: Zoom;
  /** More dated tickets matched than were loaded. */
  truncated?: boolean;
  /** Shown under the empty message, e.g. a "Clear filters" link. */
  emptyAction?: React.ReactNode;
};

/**
 * Read-only ticket timeline: one row per dated ticket against a scrollable day axis. It never edits
 * anything (the Roadmap does that); a bar or title opens the ticket sheet, and the key links to the ticket.
 */
export function TicketTimeline({ ws, workspaceId, timeline, initialZoom = "month", truncated = false, emptyAction }: Props) {
  const t = useTranslations("calendarView");
  const locale = useLocale();
  const [zoom, setZoom] = React.useState<Zoom>(initialZoom);
  const [selected, setSelected] = React.useState<string | null>(null);
  const scrollerRef = React.useRef<HTMLDivElement>(null);

  const ppd = PX_PER_DAY[zoom];
  const { rows, anchorIso, rangeDays, todayOffset } = timeline;
  const anchorMs = React.useMemo(() => Date.parse(`${anchorIso}T00:00:00Z`), [anchorIso]);
  const fmt = React.useCallback((offset: number) => formatIsoDate(locale, isoAtOffset(anchorMs, offset)), [anchorMs, locale]);
  const segments = React.useMemo(() => headerSegments(zoom, anchorIso, rangeDays), [zoom, anchorIso, rangeDays]);

  const scrollToToday = React.useCallback(
    (behavior: ScrollBehavior) => {
      const el = scrollerRef.current;
      if (!el) return;
      const left = Math.max(0, todayOffset * ppd - TODAY_LEAD_PX);
      if (typeof el.scrollTo === "function") el.scrollTo({ left, behavior });
      else el.scrollLeft = left;
    },
    [todayOffset, ppd],
  );
  // Open on today, and stay on it when the zoom changes the pixel scale.
  React.useEffect(() => {
    scrollToToday("auto");
  }, [scrollToToday]);

  const segmentLabel = (segment: { offset: number; date: Date }): string => {
    if (zoom === "day") return String(segment.date.getUTCDate());
    if (zoom === "week") return fmt(segment.offset);
    if (zoom === "month") return new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }).format(segment.date);
    return t("quarterLabel", { quarter: quarterOf(segment.date), year: segment.date.getUTCFullYear() });
  };

  const barAria = (row: TimelineRow) =>
    t("barAria", { key: row.key, title: row.title, status: row.statusName, from: fmt(row.start), to: fmt(row.end) });

  if (rows.length === 0) {
    return <EmptyState title={t("empty")} action={emptyAction} />;
  }

  return (
    <div className="flex flex-col gap-3" data-slot="ticket-timeline">
      <div className="flex flex-wrap items-center gap-2">
        <fieldset className="m-0 flex items-center gap-0.5 rounded-lg border border-border bg-card p-0.5">
          <legend className="sr-only">{t("zoomLabel")}</legend>
          {(Object.keys(PX_PER_DAY) as Zoom[]).map((level) => (
            <button
              key={level}
              type="button"
              aria-pressed={zoom === level}
              onClick={() => setZoom(level)}
              className={cn(
                "rounded-md px-2 py-1 text-xs outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40",
                zoom === level && "bg-primary-subtle text-primary-strong",
              )}
            >
              {t(`zoom_${level}`)}
            </button>
          ))}
        </fieldset>
        <Button type="button" variant="secondary" size="sm" onClick={() => scrollToToday("smooth")}>
          {t("today")}
        </Button>
      </div>

      {truncated ? (
        <p role="status" className="rounded-md bg-danger-subtle px-3 py-1.5 text-xs text-danger-strong">
          {t("truncated")}
        </p>
      ) : null}

      <section
        ref={scrollerRef}
        aria-label={t("timelineLabel")}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: a scroll area must be reachable to pan it with the arrow keys
        tabIndex={0}
        data-timeline-scroller
        className="overflow-x-auto rounded-lg border border-border bg-card outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
      >
        <div className="flex min-w-max">
          <div className="sticky left-0 z-10 w-32 shrink-0 border-r border-border bg-card md:w-44">
            <div className="flex h-9 items-center border-b border-border px-2 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              {t("ticketColumn")}
            </div>
            {rows.map((row) => (
              <div key={row.id} className="flex h-9 items-center gap-1.5 border-b border-border/50 px-2 text-xs">
                <span
                  role="img"
                  aria-label={row.statusName}
                  title={row.statusName}
                  className={cn("size-2 shrink-0 rounded-full", DOT_TONE[row.category])}
                />
                <Link
                  href={`/w/${ws}/tickets/${row.key}`}
                  className="shrink-0 font-mono whitespace-nowrap text-muted-foreground outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  {row.key}
                </Link>
                <button
                  type="button"
                  onClick={() => setSelected(row.key)}
                  className="hidden min-w-0 flex-1 truncate text-left outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/40 md:block"
                >
                  {row.title}
                </button>
              </div>
            ))}
          </div>

          <div className="relative" style={{ width: rangeDays * ppd }}>
            <div className="flex h-9 border-b border-border">
              {segments.map((segment) => {
                const width = segment.days * ppd;
                return (
                  <div
                    key={segment.offset}
                    data-timeline-header-cell
                    className="shrink-0 overflow-hidden border-l border-border/60 px-1 text-[10px] leading-9 whitespace-nowrap text-muted-foreground"
                    style={{ width }}
                  >
                    {width >= 24 ? segmentLabel(segment) : ""}
                  </div>
                );
              })}
            </div>
            <div data-timeline-today className="absolute top-0 bottom-0 z-[1] w-px bg-primary/70" style={{ left: todayOffset * ppd }}>
              <span className="absolute top-0.5 left-1 rounded bg-primary px-1 whitespace-nowrap text-[9px] leading-4 text-primary-foreground">
                {t("today")}
              </span>
            </div>
            {rows.map((row) => (
              <div key={row.id} className="relative h-9 border-b border-border/50">
                <button
                  type="button"
                  data-timeline-bar={row.id}
                  title={barAria(row)}
                  aria-label={barAria(row)}
                  onClick={() => setSelected(row.key)}
                  className={cn(
                    "absolute top-1.5 flex h-6 items-center overflow-hidden rounded-md px-2 text-left text-[11px] outline-none hover:brightness-95 focus-visible:ring-2 focus-visible:ring-ring/50",
                    row.overdue ? OVERDUE_TONE : BAR_TONE[row.category],
                  )}
                  // A span is inclusive of its last day, so a one-day ticket is exactly one day wide.
                  style={{ left: row.start * ppd, width: (row.end - row.start + 1) * ppd }}
                >
                  <span className="truncate">{row.title}</span>
                </button>
              </div>
            ))}
          </div>
        </div>
      </section>

      <TicketSheet
        workspaceId={workspaceId}
        ticketKey={selected}
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      />
    </div>
  );
}
