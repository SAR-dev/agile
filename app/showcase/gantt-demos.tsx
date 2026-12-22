"use client";

import { ChevronDown, ChevronRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { DueDatePicker } from "@/components/issues/pickers/due-date-picker";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  computeShifts,
  formatIsoDate,
  formatOffset,
  type GanttRow,
  headerSegments,
  PX_PER_DAY,
  quarterOf,
  RANGE_DAYS,
  ROW_H,
  resizeSpan,
  type Shift,
  type Span,
  shiftSpan,
  startAfterDue,
  TODAY_OFFSET,
  type Zoom,
} from "./gantt-model";
import { Section } from "./section";

const INITIAL_ROWS: GanttRow[] = [
  { id: "r1", label: "v1.4 release", key: "REL-1.4", start: 4, end: 44, progress: 35, deps: [] },
  { id: "e1", label: "Checkout revamp", key: "ENG-101", group: "epic-a", start: 2, end: 64, progress: 55, deps: [] },
  { id: "a1", label: "Cart API rework", key: "ENG-102", group: "epic-a", start: 2, end: 20, progress: 100, deps: [] },
  { id: "a2", label: "Payment retry flow", key: "ENG-103", group: "epic-a", start: 20, end: 40, progress: 40, deps: ["a1"] },
  { id: "a3", label: "Confirmation emails", key: "ENG-104", group: "epic-a", start: 40, end: 64, progress: 0, deps: ["a2"] },
  { id: "e2", label: "Mobile app", key: "ENG-201", group: "epic-b", start: 30, end: 88, progress: 20, deps: [] },
  { id: "b1", label: "Offline queue", key: "ENG-202", group: "epic-b", start: 30, end: 52, progress: 45, deps: [] },
  { id: "b2", label: "Push notifications", key: "ENG-203", group: "epic-b", start: 52, end: 88, progress: 0, deps: ["b1"] },
];

const GROUPS = [
  { id: "epic-a", label: "Checkout revamp" },
  { id: "epic-b", label: "Mobile app" },
] as const;

type BarState = "default" | "hover" | "dragging" | "resizing";
type Drag = { id: string; mode: "move" | "left" | "right"; span: Span };
type Pending = { id: string; rows: GanttRow[]; shifts: Shift[] };

/** Orthogonal dependency connector from a predecessor's end to a successor's start. */
function arrowPaths(x1: number, y1: number, x2: number, y2: number): { line: string; head: string } {
  const midX = Math.max(x1 + 12, x2 - 12);
  return {
    line: `M ${x1} ${y1} H ${midX} V ${y2} H ${x2 - 6}`,
    head: `M ${x2 - 6} ${y2 - 4} L ${x2} ${y2} L ${x2 - 6} ${y2 + 4}`,
  };
}

function barClassName(state: BarState): string {
  return cn(
    "group absolute top-1.5 flex h-6 cursor-grab items-center overflow-hidden rounded-md bg-primary/85 text-[11px] text-primary-foreground shadow-sm outline-none select-none hover:bg-primary focus-visible:ring-2 focus-visible:ring-ring/50 active:cursor-grabbing",
    state === "hover" && "bg-primary",
    state === "dragging" && "ring-2 ring-ring/60",
    state === "resizing" && "cursor-ew-resize ring-2 ring-ring/60",
  );
}

/** Edge handles, progress fill and label shared by the live bars and the state gallery. */
function GanttBarBody({ label, progress }: { label: string; progress: number }) {
  return (
    <>
      <span className="absolute inset-y-0 left-0 w-2 cursor-ew-resize" aria-hidden="true" />
      <span className="absolute inset-y-0 right-0 w-2 cursor-ew-resize" aria-hidden="true" />
      <span className="absolute inset-y-0 left-0 bg-primary-foreground/30" style={{ width: `${progress}%` }} aria-hidden="true" />
      <span className="relative truncate px-2">{label}</span>
    </>
  );
}

/** Showcase Gantt set: timeline with draggable bars, dependency arrows, zoom and reschedule preview. */
export function GanttShowcase({ bare = false }: { bare?: boolean } = {}) {
  const t = useTranslations("showcase");
  const locale = useLocale();
  const [rows, setRows] = React.useState<GanttRow[]>(INITIAL_ROWS);
  const [zoom, setZoom] = React.useState<Zoom>("week");
  const [collapsed, setCollapsed] = React.useState<ReadonlySet<string>>(new Set());
  const [drag, setDrag] = React.useState<Drag | null>(null);
  const [pending, setPending] = React.useState<Pending | null>(null);
  const [state, setState] = React.useState<"full" | "empty" | "loading">("full");

  const ppd = PX_PER_DAY[zoom];
  const fmtDay = React.useCallback((offset: number) => formatOffset(locale, offset, { month: "short", day: "numeric" }), [locale]);
  const fmtFull = React.useCallback(
    (offset: number) => formatOffset(locale, offset, { month: "short", day: "numeric", year: "numeric" }),
    [locale],
  );
  const fmtRange = React.useCallback((span: Span) => t("ganttRange", { from: fmtFull(span.start), to: fmtFull(span.end) }), [t, fmtFull]);

  // While the reschedule dialog is open the timeline previews the proposed result behind it.
  const displayRows = pending?.rows ?? rows;
  const spanOf = (row: GanttRow): Span => (drag?.id === row.id ? drag.span : { start: row.start, end: row.end });

  const visibleRows = React.useMemo(() => {
    const out: ({ type: "group"; id: string; label: string } | { type: "row"; row: GanttRow })[] = [];
    for (const row of displayRows.filter((candidate) => !candidate.group)) out.push({ type: "row", row });
    for (const group of GROUPS) {
      out.push({ type: "group", id: group.id, label: group.label });
      if (!collapsed.has(group.id)) {
        for (const row of displayRows.filter((candidate) => candidate.group === group.id)) out.push({ type: "row", row });
      }
    }
    return out;
  }, [displayRows, collapsed]);

  // Arrows are drawn in one SVG beside the rows, so a row's y position is its index among *all*
  // visible entries (group headers take a row too).
  const lineIndex = new Map<string, number>();
  visibleRows.forEach((entry, index) => {
    if (entry.type === "row") lineIndex.set(entry.row.id, index);
  });

  const requestReschedule = (id: string, span: Span) => {
    const { rows: next, shifts } = computeShifts(rows, id, span);
    if (shifts.length === 0) {
      setRows(next);
      return;
    }
    setPending({ id, rows: next, shifts });
  };
  const confirmMove = () => {
    if (pending) setRows(pending.rows);
    setPending(null);
  };
  const cancelMove = () => setPending(null);

  const beginDrag = (event: React.PointerEvent<HTMLDivElement>, row: GanttRow) => {
    if (event.button !== 0) return;
    const bar = event.currentTarget;
    const rect = bar.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const edge = Math.min(10, rect.width / 3);
    const mode: Drag["mode"] = x < edge ? "left" : x > rect.width - edge ? "right" : "move";
    const startX = event.clientX;
    const orig: Span = { start: row.start, end: row.end };
    let latest: Span = orig;
    bar.setPointerCapture(event.pointerId);
    const move = (moveEvent: PointerEvent) => {
      const days = Math.round((moveEvent.clientX - startX) / ppd);
      latest = mode === "move" ? shiftSpan(orig, days) : resizeSpan(orig, mode, days);
      setDrag({ id: row.id, mode, span: latest });
    };
    const finish = (commit: boolean) => {
      bar.removeEventListener("pointermove", move);
      bar.removeEventListener("pointerup", up);
      bar.removeEventListener("pointercancel", cancel);
      setDrag(null);
      if (commit && (latest.start !== orig.start || latest.end !== orig.end)) requestReschedule(row.id, latest);
    };
    const up = () => finish(true);
    const cancel = () => finish(false);
    bar.addEventListener("pointermove", move);
    bar.addEventListener("pointerup", up);
    bar.addEventListener("pointercancel", cancel);
  };

  const onBarKey = (event: React.KeyboardEvent<HTMLDivElement>, row: GanttRow) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const orig: Span = { start: row.start, end: row.end };
    // Shift+Arrow resizes the end date; plain Arrow moves the whole bar.
    requestReschedule(row.id, event.shiftKey ? resizeSpan(orig, "right", step) : shiftSpan(orig, step));
  };

  const segments = React.useMemo(() => headerSegments(zoom), [zoom]);
  const segmentLabel = (segment: { offset: number; date: Date }): string => {
    if (zoom === "day") return String(segment.date.getUTCDate());
    if (zoom === "week") return fmtDay(segment.offset);
    if (zoom === "month") return formatOffset(locale, segment.offset, { month: "short" });
    return t("ganttQuarterLabel", { quarter: quarterOf(segment.date), year: segment.date.getUTCFullYear() });
  };

  const body = (
    <>
      <div className="flex flex-col gap-3">
        <p className="max-w-2xl text-sm text-muted-foreground">{t("ganttHint")}</p>
        <div className="flex flex-wrap items-center gap-2">
          <fieldset className="m-0 flex items-center gap-0.5 rounded-lg border border-border bg-card p-0.5">
            <legend className="sr-only">{t("ganttZoom")}</legend>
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
                {t(`ganttZoom_${level}`)}
              </button>
            ))}
          </fieldset>
          <div className="flex-1" />
          {(["full", "empty", "loading"] as const).map((value) => (
            <Button
              key={value}
              type="button"
              size="sm"
              variant={state === value ? "default" : "secondary"}
              aria-pressed={state === value}
              onClick={() => setState(value)}
            >
              {t(`ganttState_${value}`)}
            </Button>
          ))}
        </div>

        {state === "empty" ? (
          <EmptyState title={t("ganttEmpty")} />
        ) : state === "loading" ? (
          <div role="status" aria-busy="true" className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4">
            <span className="sr-only">{t("ganttLoading")}</span>
            <Skeleton className="h-7 w-full" />
            <Skeleton className="h-7 w-3/4" />
            <Skeleton className="h-7 w-1/2" />
            <Skeleton className="h-7 w-2/3" />
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border bg-card" data-gantt-scroller>
            <div className="flex min-w-max">
              {/* Left tree */}
              <div className="sticky left-0 z-10 w-44 shrink-0 border-r border-border bg-card">
                <div className="flex h-9 items-center border-b border-border px-2 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                  {t("ganttIssueColumn")}
                </div>
                {visibleRows.map((entry) =>
                  entry.type === "group" ? (
                    <button
                      key={entry.id}
                      type="button"
                      aria-expanded={!collapsed.has(entry.id)}
                      onClick={() =>
                        setCollapsed((current) => {
                          const next = new Set(current);
                          if (next.has(entry.id)) next.delete(entry.id);
                          else next.add(entry.id);
                          return next;
                        })
                      }
                      className="flex h-9 w-full items-center gap-1 px-2 text-left text-xs font-semibold outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40"
                    >
                      {collapsed.has(entry.id) ? (
                        <ChevronRight className="size-3.5" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="size-3.5" aria-hidden="true" />
                      )}
                      <span className="truncate">{entry.label}</span>
                    </button>
                  ) : (
                    <div key={entry.row.id} className="flex h-9 items-center gap-1.5 px-2 text-xs">
                      <span className="font-mono text-muted-foreground">{entry.row.key}</span>
                      <span className="truncate">{entry.row.label}</span>
                    </div>
                  ),
                )}
              </div>

              {/* Timeline */}
              <div className="relative" style={{ width: RANGE_DAYS * ppd }}>
                <div className="flex h-9 border-b border-border">
                  {segments.map((segment) => {
                    const width = segment.days * ppd;
                    return (
                      <div
                        key={segment.offset}
                        data-gantt-header-cell=""
                        className="shrink-0 overflow-hidden border-l border-border/60 px-1 text-[10px] leading-9 whitespace-nowrap text-muted-foreground"
                        style={{ width }}
                      >
                        {width >= 24 ? segmentLabel(segment) : ""}
                      </div>
                    );
                  })}
                </div>
                <div data-gantt-today="" className="absolute top-0 bottom-0 z-[1] w-px bg-primary/70" style={{ left: TODAY_OFFSET * ppd }}>
                  <span className="absolute top-0.5 left-1 rounded bg-primary px-1 text-[9px] leading-4 text-primary-foreground">
                    {t("ganttToday")}
                  </span>
                </div>
                {visibleRows.map((entry) =>
                  entry.type === "group" ? (
                    <div key={entry.id} className="h-9 border-b border-border/50 bg-muted/40" />
                  ) : (
                    <div key={entry.row.id} className="relative h-9 border-b border-border/50">
                      {(() => {
                        const row = entry.row;
                        const span = spanOf(row);
                        const active = drag?.id === row.id ? drag : null;
                        const barState: BarState = active ? (active.mode === "move" ? "dragging" : "resizing") : "default";
                        return (
                          <div
                            data-gantt-bar={row.id}
                            data-state={barState}
                            role="slider"
                            tabIndex={0}
                            aria-label={t("ganttBarAria", {
                              key: row.key,
                              label: row.label,
                              from: fmtFull(span.start),
                              to: fmtFull(span.end),
                            })}
                            aria-valuemin={0}
                            aria-valuemax={RANGE_DAYS}
                            aria-valuenow={span.start}
                            aria-valuetext={fmtRange(span)}
                            className={barClassName(barState)}
                            style={{ left: span.start * ppd, width: Math.max((span.end - span.start) * ppd, ppd), touchAction: "none" }}
                            onPointerDown={(event) => beginDrag(event, row)}
                            onKeyDown={(event) => onBarKey(event, row)}
                          >
                            <GanttBarBody label={row.label} progress={row.progress} />
                          </div>
                        );
                      })()}
                    </div>
                  ),
                )}
                <svg
                  className="pointer-events-none absolute top-9 left-0"
                  width={RANGE_DAYS * ppd}
                  height={visibleRows.length * ROW_H}
                  aria-hidden="true"
                >
                  {displayRows.flatMap((row) =>
                    row.deps.map((depId) => {
                      const pred = displayRows.find((candidate) => candidate.id === depId);
                      const predIdx = lineIndex.get(depId);
                      const succIdx = lineIndex.get(row.id);
                      if (!pred || predIdx === undefined || succIdx === undefined) return null;
                      const predSpan = spanOf(pred);
                      const succSpan = spanOf(row);
                      const x2 = succSpan.start * ppd;
                      const { line, head } = arrowPaths(predSpan.end * ppd, predIdx * ROW_H + ROW_H / 2, x2, succIdx * ROW_H + ROW_H / 2);
                      const violated = succSpan.start < predSpan.end;
                      const tone = violated ? "stroke-destructive" : "stroke-muted-foreground";
                      return (
                        <g key={`${depId}-${row.id}`} data-gantt-arrow={`${depId}-${row.id}`} data-violated={violated}>
                          <path d={line} fill="none" strokeWidth="1.5" className={tone} />
                          <path d={head} fill="none" strokeWidth="1.5" className={tone} />
                        </g>
                      );
                    }),
                  )}
                </svg>
              </div>
            </div>
          </div>
        )}

        <GanttStateGallery />
        <StartDatePickerDemo />

        <AlertDialog open={pending !== null} onOpenChange={(open) => !open && cancelMove()}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("ganttRescheduleTitle")}</AlertDialogTitle>
              <AlertDialogDescription>{t("ganttRescheduleBody")}</AlertDialogDescription>
            </AlertDialogHeader>
            {pending ? (
              <ul className="flex flex-col gap-1 text-sm">
                {pending.shifts.map((shift) => (
                  <li key={shift.id} className="rounded-md border border-border px-2 py-1.5">
                    {t("ganttShiftRow", { label: shift.label, from: fmtRange(shift.from), to: fmtRange(shift.to) })}
                  </li>
                ))}
              </ul>
            ) : null}
            <AlertDialogFooter>
              {/* These wrappers are plain buttons: they do not close the dialog on their own. */}
              <AlertDialogCancel onClick={cancelMove}>{t("cancel")}</AlertDialogCancel>
              <AlertDialogAction onClick={confirmMove}>{t("ganttConfirmReschedule")}</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </>
  );
  return bare ? (
    body
  ) : (
    <Section title={t("ganttTitle")} nav={t("ganttNav")} group="board">
      {body}
    </Section>
  );
}

/** Static reference for the bar states and the normal/violated dependency arrows, which the live timeline only shows transiently. */
function GanttStateGallery() {
  const t = useTranslations("showcase");
  const bars: { state: BarState | "progress"; progress: number }[] = [
    { state: "default", progress: 0 },
    { state: "hover", progress: 0 },
    { state: "dragging", progress: 0 },
    { state: "resizing", progress: 0 },
    { state: "progress", progress: 60 },
  ];
  const arrows = [
    { violated: false, succStart: 100 },
    { violated: true, succStart: 40 },
  ];
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3" data-gantt-gallery>
      <h3 className="text-sm font-semibold">{t("ganttGalleryTitle")}</h3>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {bars.map(({ state, progress }) => (
          <div key={state} className="flex flex-col gap-1">
            <span className="text-[11px] text-muted-foreground">{t(`ganttBarState_${state}`)}</span>
            <div className="relative h-9 w-32">
              <div className={cn(barClassName(state === "progress" ? "default" : state), "right-0 left-0")} data-gantt-sample={state}>
                <GanttBarBody label={t(`ganttBarState_${state}`)} progress={progress} />
              </div>
            </div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-6 gap-y-2">
        {arrows.map(({ violated, succStart }) => {
          const key = violated ? "violated" : "normal";
          const { line, head } = arrowPaths(70, 10, succStart, 34);
          const tone = violated ? "stroke-destructive" : "stroke-muted-foreground";
          return (
            <div key={key} className="flex flex-col gap-1">
              <span className="text-[11px] text-muted-foreground">{t(`ganttArrow_${key}`)}</span>
              <svg
                width="200"
                height="44"
                className="max-w-full"
                role="img"
                aria-label={t(`ganttArrow_${key}`)}
                data-gantt-sample-arrow={key}
              >
                <rect x="0" y="4" width="70" height="12" rx="3" className="fill-primary/70" />
                <rect x={succStart} y="28" width="80" height="12" rx="3" className="fill-primary/70" />
                <path d={line} fill="none" strokeWidth="1.5" className={tone} />
                <path d={head} fill="none" strokeWidth="1.5" className={tone} />
              </svg>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Start date beside the shared due-date picker, validated as start ≤ due. */
function StartDatePickerDemo() {
  const t = useTranslations("showcase");
  const locale = useLocale();
  const [start, setStart] = React.useState("2026-01-12");
  const [due, setDue] = React.useState("2026-01-30");
  const invalid = startAfterDue(start, due);
  return (
    <div className="flex max-w-md flex-col gap-2 rounded-lg border border-border bg-card p-3">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <DueDatePicker
          field="start"
          value={start}
          onValueChange={setStart}
          ariaInvalid={invalid}
          ariaDescribedBy={invalid ? "demo-start-date-error" : undefined}
        />
        <DueDatePicker
          value={due}
          onValueChange={setDue}
          ariaInvalid={invalid}
          ariaDescribedBy={invalid ? "demo-start-date-error" : undefined}
        />
      </div>
      {invalid ? (
        <p id="demo-start-date-error" role="alert" className="text-xs text-destructive">
          {t("ganttStartAfterDue", { start: formatIsoDate(locale, start), due: formatIsoDate(locale, due) })}
        </p>
      ) : null}
    </div>
  );
}
