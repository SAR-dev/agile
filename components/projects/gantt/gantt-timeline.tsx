"use client";

import { ChevronDown, ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { rescheduleIssueAction } from "@/app/actions/issues";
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
import { EmptyState } from "@/components/ui/empty-state";
import { cn } from "@/lib/utils";
import {
  buildGanttRows,
  computeShifts,
  formatIsoDate,
  type GanttIssueInput,
  type GanttLinkInput,
  type GanttReleaseInput,
  type GanttRow,
  headerSegments,
  isoAtOffset,
  PX_PER_DAY,
  quarterOf,
  ROW_H,
  resizeSpan,
  type Shift,
  type Span,
  shiftSpan,
  type Zoom,
} from "./gantt-model";

export type { GanttIssueInput, GanttLinkInput, GanttReleaseInput };

type Drag = { id: string; mode: "move" | "left" | "right"; span: Span };
type Pending = { id: string; rows: GanttRow[]; shifts: Shift[]; from: Span; to: Span };

/** Orthogonal dependency connector from a predecessor's end to a successor's start. */
function arrowPaths(x1: number, y1: number, x2: number, y2: number): { line: string; head: string } {
  const midX = Math.max(x1 + 12, x2 - 12);
  return {
    line: `M ${x1} ${y1} H ${midX} V ${y2} H ${x2 - 6}`,
    head: `M ${x2 - 6} ${y2 - 4} L ${x2} ${y2} L ${x2 - 6} ${y2 + 4}`,
  };
}

function barClassName(active: boolean, draggable: boolean, resizing: boolean): string {
  return cn(
    "group absolute top-1.5 flex h-6 items-center overflow-hidden rounded-md bg-primary/85 text-[11px] text-primary-foreground shadow-sm outline-none select-none",
    draggable && "cursor-grab hover:bg-primary focus-visible:ring-2 focus-visible:ring-ring/50 active:cursor-grabbing",
    active && !resizing && "ring-2 ring-ring/60",
    active && resizing && "cursor-ew-resize ring-2 ring-ring/60",
  );
}

type Props = {
  workspaceId: string;
  canEdit: boolean;
  todayIso: string;
  issues: GanttIssueInput[];
  releases: GanttReleaseInput[];
  links: GanttLinkInput[];
};

/**
 * Interactive Gantt timeline over releases, epics and dated issues.
 * Dragging an issue bar (or its edges) previews the move plus every shifted
 * successor in a confirm dialog; confirming calls the reschedule service,
 * which recomputes successors server-side in one transaction.
 */
export function GanttTimeline({ workspaceId, canEdit, todayIso, issues, releases, links }: Props) {
  const t = useTranslations("roadmap");
  const locale = useLocale();
  const router = useRouter();
  const built = React.useMemo(() => buildGanttRows({ issues, releases, links, todayIso }), [issues, releases, links, todayIso]);
  const [rows, setRows] = React.useState<GanttRow[]>(built.rows);
  const [zoom, setZoom] = React.useState<Zoom>("week");
  const [collapsed, setCollapsed] = React.useState<ReadonlySet<string>>(new Set());
  const [drag, setDrag] = React.useState<Drag | null>(null);
  const [pending, setPending] = React.useState<Pending | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    setRows(built.rows);
  }, [built.rows]);

  const ppd = PX_PER_DAY[zoom];
  const anchorMs = React.useMemo(() => Date.parse(`${built.anchorIso}T00:00:00Z`), [built.anchorIso]);
  const fmtFull = React.useCallback((offset: number) => formatIsoDate(locale, isoAtOffset(anchorMs, offset)), [anchorMs, locale]);
  const fmtRange = React.useCallback((span: Span) => t("ganttRange", { from: fmtFull(span.start), to: fmtFull(span.end) }), [t, fmtFull]);

  const displayRows = pending?.rows ?? rows;
  const spanOf = (row: GanttRow): Span => (drag?.id === row.id ? drag.span : { start: row.start, end: row.end });

  type Entry = { type: "group"; row: GanttRow } | { type: "row"; row: GanttRow };
  const visibleRows: Entry[] = [];
  for (const row of displayRows) {
    if (row.groupId && collapsed.has(row.groupId)) continue;
    visibleRows.push(row.kind === "epic" ? { type: "group", row } : { type: "row", row });
  }
  const lineIndex = new Map<string, number>();
  visibleRows.forEach((entry, index) => {
    lineIndex.set(entry.row.id, index);
  });

  const requestReschedule = (id: string, span: Span) => {
    const { rows: next, shifts } = computeShifts(rows, id, span);
    const original = rows.find((row) => row.id === id);
    if (!original) return;
    setPending({ id, rows: next, shifts, from: { start: original.start, end: original.end }, to: span });
  };

  const confirmMove = async () => {
    if (!pending || busy) return;
    const moved = pending.rows.find((row) => row.id === pending.id);
    if (!moved?.issueKey || !moved.expectedUpdatedAt) {
      setPending(null);
      return;
    }
    setBusy(true);
    try {
      const successorExpectedUpdatedAt: Record<string, string> = {};
      for (const shift of pending.shifts) {
        const original = rows.find((row) => row.id === shift.id);
        if (original?.issueKey && original.expectedUpdatedAt) successorExpectedUpdatedAt[original.issueKey] = original.expectedUpdatedAt;
      }
      const result = await rescheduleIssueAction({
        workspaceId,
        key: moved.issueKey,
        startDate: isoAtOffset(anchorMs, pending.to.start),
        dueDate: isoAtOffset(anchorMs, pending.to.end),
        expectedUpdatedAt: moved.expectedUpdatedAt,
        successorExpectedUpdatedAt,
      });
      if (!result.ok) {
        toast.error(result.error.message);
        setPending(null);
        return;
      }
      setPending(null);
      toast.success(t("ganttUpdated"));
      router.refresh();
    } catch {
      toast.error(t("ganttUpdatedFailed"));
      setPending(null);
    } finally {
      setBusy(false);
    }
  };
  const cancelMove = () => {
    if (!busy) setPending(null);
  };

  const beginDrag = (event: React.PointerEvent<HTMLDivElement>, row: GanttRow) => {
    if (!canEdit || event.button !== 0) return;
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
    if (!canEdit) return;
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const orig: Span = { start: row.start, end: row.end };
    requestReschedule(row.id, event.shiftKey ? resizeSpan(orig, "right", step) : shiftSpan(orig, step));
  };

  const segments = React.useMemo(() => headerSegments(zoom, built.anchorIso, built.rangeDays), [zoom, built.anchorIso, built.rangeDays]);
  const segmentLabel = (segment: { offset: number; date: Date }): string => {
    if (zoom === "day") return String(segment.date.getUTCDate());
    if (zoom === "week") return fmtFull(segment.offset);
    if (zoom === "month") return new Intl.DateTimeFormat(locale, { month: "short", timeZone: "UTC" }).format(segment.date);
    return t("ganttQuarterLabel", { quarter: quarterOf(segment.date), year: segment.date.getUTCFullYear() });
  };

  if (rows.length === 0) {
    return <EmptyState title={t("ganttEmpty")} />;
  }

  const movedRow = pending ? pending.rows.find((row) => row.id === pending.id) : undefined;

  return (
    <div className="flex flex-col gap-3">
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
        {canEdit ? <span className="text-xs text-muted-foreground">{t("ganttHint")}</span> : null}
      </div>

      <div className="overflow-x-auto rounded-lg border border-border bg-card" data-gantt-scroller>
        <div className="flex min-w-max">
          <div className="sticky left-0 z-10 w-32 shrink-0 sm:w-44 border-r border-border bg-card">
            <div className="flex h-9 items-center border-b border-border px-2 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
              {t("ganttIssueColumn")}
            </div>
            {visibleRows.map((entry) =>
              entry.type === "group" ? (
                <button
                  key={entry.row.id}
                  type="button"
                  aria-expanded={!collapsed.has(entry.row.id)}
                  onClick={() =>
                    setCollapsed((current) => {
                      const next = new Set(current);
                      if (next.has(entry.row.id)) next.delete(entry.row.id);
                      else next.add(entry.row.id);
                      return next;
                    })
                  }
                  className="flex h-9 w-full items-center gap-1 px-2 text-left text-xs font-semibold outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  {collapsed.has(entry.row.id) ? (
                    <ChevronRight className="size-3.5" aria-hidden="true" />
                  ) : (
                    <ChevronDown className="size-3.5" aria-hidden="true" />
                  )}
                  <span className="flex min-w-0 items-baseline gap-1">
                    <span className="shrink-0 font-mono font-normal whitespace-nowrap text-muted-foreground max-sm:sr-only">
                      {entry.row.keyLabel}
                    </span>
                    <span className="truncate">{entry.row.label}</span>
                  </span>
                </button>
              ) : (
                <div key={entry.row.id} className={cn("flex h-9 items-center gap-1.5 px-2 text-xs", entry.row.groupId && "pl-6")}>
                  <span className="shrink-0 font-mono whitespace-nowrap text-muted-foreground max-sm:sr-only">{entry.row.keyLabel}</span>
                  <span className="min-w-0 truncate">{entry.row.label}</span>
                </div>
              ),
            )}
          </div>

          <div className="relative" style={{ width: built.rangeDays * ppd }}>
            <div className="flex h-9 border-b border-border">
              {segments.map((segment) => {
                const width = segment.days * ppd;
                return (
                  <div
                    key={segment.offset}
                    className="shrink-0 overflow-hidden border-l border-border/60 px-1 text-[10px] leading-9 whitespace-nowrap text-muted-foreground"
                    style={{ width }}
                  >
                    {width >= 24 ? segmentLabel(segment) : ""}
                  </div>
                );
              })}
            </div>
            <div className="absolute top-0 bottom-0 z-[1] w-px bg-primary/70" style={{ left: built.todayOffset * ppd }}>
              <span className="absolute top-0.5 left-1 rounded bg-primary px-1 text-[9px] leading-4 text-primary-foreground">
                {t("today")}
              </span>
            </div>
            {visibleRows.map((entry) => {
              const row = entry.row;
              const span = spanOf(row);
              const active = drag?.id === row.id ? drag : null;
              const draggable = canEdit && row.kind === "issue";
              const tone = row.kind === "release" ? "bg-rail text-muted-foreground" : row.kind === "epic" ? "bg-primary/40" : undefined;
              const barStyle = {
                left: span.start * ppd,
                width: Math.max((span.end - span.start) * ppd, ppd),
              };
              const barBody = (
                <>
                  {draggable ? <span className="absolute inset-y-0 left-0 w-2 cursor-ew-resize" aria-hidden="true" /> : null}
                  {draggable ? <span className="absolute inset-y-0 right-0 w-2 cursor-ew-resize" aria-hidden="true" /> : null}
                  <span
                    className="absolute inset-y-0 left-0 bg-primary-foreground/30"
                    style={{ width: `${row.progress}%` }}
                    aria-hidden="true"
                  />
                  <span className="relative truncate px-2">{row.label}</span>
                </>
              );
              return (
                <div key={row.id} className={cn("relative h-9 border-b border-border/50", entry.type === "group" && "bg-muted/40")}>
                  {draggable ? (
                    <div
                      data-gantt-bar={row.id}
                      role="slider"
                      tabIndex={0}
                      aria-label={t("ganttBarAria", {
                        key: row.keyLabel,
                        label: row.label,
                        from: fmtFull(span.start),
                        to: fmtFull(span.end),
                      })}
                      aria-valuemin={0}
                      aria-valuemax={built.rangeDays}
                      aria-valuenow={span.start}
                      aria-valuetext={fmtRange(span)}
                      className={cn(barClassName(active !== null, true, active?.mode !== null && active?.mode !== "move"), tone)}
                      style={{ ...barStyle, touchAction: "none" }}
                      onPointerDown={(event) => beginDrag(event, row)}
                      onKeyDown={(event) => onBarKey(event, row)}
                    >
                      {barBody}
                    </div>
                  ) : (
                    <div data-gantt-bar={row.id} className={cn(barClassName(false, false, false), tone)} style={barStyle}>
                      {barBody}
                    </div>
                  )}
                </div>
              );
            })}
            <svg
              className="pointer-events-none absolute top-9 left-0"
              width={built.rangeDays * ppd}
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
                  const { line, head } = arrowPaths(
                    predSpan.end * ppd,
                    predIdx * ROW_H + ROW_H / 2,
                    succSpan.start * ppd,
                    succIdx * ROW_H + ROW_H / 2,
                  );
                  const violated = succSpan.start < predSpan.end;
                  const tone = violated ? "stroke-destructive" : "stroke-muted-foreground";
                  return (
                    <g key={`${depId}-${row.id}`}>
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

      <AlertDialog open={pending !== null} onOpenChange={(open) => !open && cancelMove()}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("ganttRescheduleTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("ganttRescheduleBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          {pending ? (
            <ul className="flex flex-col gap-1 text-sm">
              {movedRow ? (
                <li className="rounded-md border border-border px-2 py-1.5">
                  {t("ganttShiftRow", {
                    label: `${movedRow.keyLabel} ${movedRow.label}`,
                    from: fmtRange(pending.from),
                    to: fmtRange(pending.to),
                  })}
                </li>
              ) : null}
              {pending.shifts.map((shift) => (
                <li key={shift.id} className="rounded-md border border-border px-2 py-1.5">
                  {t("ganttShiftRow", { label: shift.label, from: fmtRange(shift.from), to: fmtRange(shift.to) })}
                </li>
              ))}
            </ul>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel onClick={cancelMove} disabled={busy}>
              {t("ganttCancel")}
            </AlertDialogCancel>
            <AlertDialogAction onClick={() => void confirmMove()} disabled={busy}>
              {busy ? t("ganttRescheduling") : t("ganttConfirmReschedule")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
