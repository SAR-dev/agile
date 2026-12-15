"use client";

import { ChevronDown, ChevronRight } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { Section } from "./section";

const DAY_MS = 86_400_000;
const RANGE_DAYS = 90;
const ROW_H = 36;
const DEMO_START = Date.UTC(2026, 0, 5); // a Monday
const TODAY_OFFSET = 24;

type GanttRow = {
  id: string;
  label: string;
  key: string;
  group?: string;
  start: number;
  end: number;
  progress: number;
  deps: string[];
};

const INITIAL_ROWS: GanttRow[] = [
  { id: "r1", label: "v1.4 release", key: "REL-1.4", start: 4, end: 44, progress: 35, deps: [] },
  { id: "e1", label: "Checkout revamp", key: "ENG-101", group: "epic-a", start: 2, end: 58, progress: 55, deps: [] },
  { id: "a1", label: "Cart API rework", key: "ENG-102", group: "epic-a", start: 2, end: 20, progress: 100, deps: [] },
  { id: "a2", label: "Payment retry flow", key: "ENG-103", group: "epic-a", start: 18, end: 38, progress: 40, deps: ["a1"] },
  { id: "a3", label: "Confirmation emails", key: "ENG-104", group: "epic-a", start: 34, end: 58, progress: 0, deps: ["a2"] },
  { id: "e2", label: "Mobile app", key: "ENG-201", group: "epic-b", start: 30, end: 84, progress: 20, deps: [] },
  { id: "b1", label: "Offline queue", key: "ENG-202", group: "epic-b", start: 30, end: 52, progress: 45, deps: [] },
  { id: "b2", label: "Push notifications", key: "ENG-203", group: "epic-b", start: 48, end: 84, progress: 0, deps: ["b1"] },
];

const GROUPS = [
  { id: "epic-a", label: "Checkout revamp" },
  { id: "epic-b", label: "Mobile app" },
] as const;

type Zoom = "day" | "week" | "month" | "quarter";
const PX_PER_DAY: Record<Zoom, number> = { day: 36, week: 16, month: 6, quarter: 2.5 };

function dateAt(offset: number): Date {
  return new Date(DEMO_START + offset * DAY_MS);
}

type PendingShift = { id: string; label: string; from: number; to: number };
type PendingMove = { id: string; start: number; end: number; shifts: PendingShift[] };

function computeShifts(rows: GanttRow[], moved: GanttRow): { rows: GanttRow[]; shifts: PendingShift[] } {
  const next = rows.map((row) => (row.id === moved.id ? { ...moved } : { ...row }));
  const byId = new Map(next.map((row) => [row.id, row]));
  const shifts: PendingShift[] = [];
  for (let pass = 0; pass < 20; pass += 1) {
    let changed = false;
    for (const row of next) {
      for (const depId of row.deps) {
        const pred = byId.get(depId);
        if (!pred || row.start >= pred.end) continue;
        const from = row.start;
        const delta = pred.end - row.start;
        row.start += delta;
        row.end += delta;
        changed = true;
        const existing = shifts.find((shift) => shift.id === row.id);
        if (existing) existing.to = row.end;
        else shifts.push({ id: row.id, label: `${row.key} ${row.label}`, from, to: row.end });
      }
    }
    if (!changed) break;
  }
  return { rows: next, shifts };
}

/** Showcase Gantt set: timeline with draggable bars, dependency arrows, zoom and reschedule preview. */
export function GanttShowcase() {
  const t = useTranslations("showcase");
  const locale = useLocale();
  const [rows, setRows] = React.useState<GanttRow[]>(INITIAL_ROWS);
  const [zoom, setZoom] = React.useState<Zoom>("week");
  const [collapsed, setCollapsed] = React.useState<ReadonlySet<string>>(new Set());
  const [preview, setPreview] = React.useState<Record<string, { start: number; end: number }>>({});
  const [pending, setPending] = React.useState<PendingMove | null>(null);
  const [state, setState] = React.useState<"full" | "empty" | "loading">("full");

  const ppd = PX_PER_DAY[zoom];
  const fmtDay = React.useCallback(
    (offset: number) => new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" }).format(dateAt(offset)),
    [locale],
  );
  const fmtFull = React.useCallback(
    (offset: number) => new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", year: "numeric" }).format(dateAt(offset)),
    [locale],
  );

  const visibleRows = React.useMemo(() => {
    const out: ({ type: "group"; id: string; label: string } | { type: "row"; row: GanttRow })[] = [];
    const ungrouped = rows.filter((row) => !row.group);
    for (const row of ungrouped) out.push({ type: "row", row });
    for (const group of GROUPS) {
      out.push({ type: "group", id: group.id, label: group.label });
      if (!collapsed.has(group.id)) {
        for (const row of rows.filter((candidate) => candidate.group === group.id)) out.push({ type: "row", row });
      }
    }
    return out;
  }, [rows, collapsed]);

  const effective = (row: GanttRow) => preview[row.id] ?? { start: row.start, end: row.end };

  const beginDrag = (event: React.PointerEvent<HTMLDivElement>, row: GanttRow) => {
    const bar = event.currentTarget;
    const rect = bar.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const mode = x < 10 ? "left" : x > rect.width - 10 ? "right" : "move";
    const startX = event.clientX;
    const orig = effective(row);
    bar.setPointerCapture(event.pointerId);
    const move = (moveEvent: PointerEvent) => {
      const days = Math.round((moveEvent.clientX - startX) / ppd);
      if (days === 0 && mode === "move") return;
      const next =
        mode === "move"
          ? { start: Math.max(0, orig.start + days), end: Math.max(1, orig.end + days) }
          : mode === "left"
            ? { start: Math.min(orig.end - 1, Math.max(0, orig.start + days)), end: orig.end }
            : { start: orig.start, end: Math.max(orig.start + 1, orig.end + days) };
      setPreview({ [row.id]: next });
    };
    const up = () => {
      bar.removeEventListener("pointermove", move);
      bar.removeEventListener("pointerup", up);
      bar.removeEventListener("pointercancel", up);
      setPreview((current) => {
        const changed = current[row.id];
        if (!changed || (changed.start === row.start && changed.end === row.end)) return {};
        const moved = { ...row, ...changed };
        const { rows: shifted, shifts } = computeShifts(rows, moved);
        setPending({ id: row.id, start: changed.start, end: changed.end, shifts });
        setPreviewRows(shifted);
        return {};
      });
    };
    bar.addEventListener("pointermove", move);
    bar.addEventListener("pointerup", up);
    bar.addEventListener("pointercancel", up);
  };
  const [previewRows, setPreviewRows] = React.useState<GanttRow[] | null>(null);
  const displayRows = previewRows ?? rows;
  const displayIndex = new Map(
    visibleRows.filter((entry) => entry.type === "row").map((entry, index) => [(entry as { row: GanttRow }).row.id, index]),
  );

  const confirmMove = () => {
    if (previewRows) setRows(previewRows);
    setPreviewRows(null);
    setPending(null);
  };
  const cancelMove = () => {
    setPreviewRows(null);
    setPending(null);
  };

  const headerLabel = (offset: number): string => {
    const date = dateAt(offset);
    if (zoom === "day") return offset % 3 === 0 ? String(date.getUTCDate()) : "";
    if (zoom === "week") return date.getUTCDay() === 1 ? fmtDay(offset) : "";
    if (zoom === "month") return date.getUTCDate() === 1 ? new Intl.DateTimeFormat(locale, { month: "short" }).format(date) : "";
    return date.getUTCDate() === 1 && date.getUTCMonth() % 3 === 0
      ? `Q${Math.floor(date.getUTCMonth() / 3) + 1} ${date.getUTCFullYear()}`
      : "";
  };

  return (
    <Section title={t("ganttTitle")} nav={t("ganttNav")}>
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
          <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-4" aria-busy="true">
            <Skeleton className="h-7 w-full" />
            <Skeleton className="h-7 w-3/4" />
            <Skeleton className="h-7 w-1/2" />
            <Skeleton className="h-7 w-2/3" />
          </div>
        ) : (
          <div className="overflow-x-auto rounded-lg border border-border bg-card">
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
                      {collapsed.has(entry.id) ? <ChevronRight className="size-3.5" /> : <ChevronDown className="size-3.5" />}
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
                  {Array.from({ length: RANGE_DAYS }, (_, day) => (
                    <div
                      key={dateAt(day).toISOString()}
                      className="shrink-0 border-l border-border/60 px-1 text-[10px] leading-9 text-muted-foreground"
                      style={{ width: ppd }}
                    >
                      {headerLabel(day)}
                    </div>
                  ))}
                </div>
                <div className="absolute top-9 bottom-0 w-px bg-primary/70" style={{ left: TODAY_OFFSET * ppd }} aria-hidden="true" />
                {visibleRows.map((entry, rowIdx) =>
                  entry.type === "group" ? (
                    <div key={entry.id} className="h-9 border-b border-border/50 bg-muted/40" />
                  ) : (
                    <div key={entry.row.id} className="relative h-9 border-b border-border/50">
                      {(() => {
                        const row = displayRows.find((candidate) => candidate.id === entry.row.id) ?? entry.row;
                        const span = preview[row.id] ?? { start: row.start, end: row.end };
                        const left = span.start * ppd;
                        const width = Math.max((span.end - span.start) * ppd, ppd);
                        const isDragging = preview[row.id] !== undefined;
                        return (
                          <div
                            data-gantt-bar={row.id}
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
                            aria-valuetext={`${fmtFull(span.start)} – ${fmtFull(span.end)}`}
                            className={cn(
                              "group absolute top-1.5 flex h-6 cursor-grab items-center overflow-hidden rounded-md bg-primary/85 text-[11px] text-primary-foreground shadow-sm outline-none select-none focus-visible:ring-2 focus-visible:ring-ring/50 active:cursor-grabbing",
                              isDragging && "ring-2 ring-ring/60",
                            )}
                            style={{ left, width, touchAction: "none" }}
                            onPointerDown={(event) => beginDrag(event, row)}
                            onKeyDown={(event) => {
                              const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
                              if (!step) return;
                              event.preventDefault();
                              const next = { ...row, start: Math.max(0, row.start + step), end: Math.max(1, row.end + step) };
                              const { rows: shifted, shifts } = computeShifts(displayRows, next);
                              if (shifts.length > 0) {
                                setPending({ id: row.id, start: next.start, end: next.end, shifts });
                                setPreviewRows(shifted);
                              } else {
                                setRows((current) => current.map((candidate) => (candidate.id === row.id ? next : candidate)));
                              }
                            }}
                          >
                            <span className="absolute inset-y-0 left-0 w-2 cursor-ew-resize" aria-hidden="true" />
                            <span className="absolute inset-y-0 right-0 w-2 cursor-ew-resize" aria-hidden="true" />
                            <span
                              className="absolute inset-y-0 left-0 bg-primary-foreground/30"
                              style={{ width: `${row.progress}%` }}
                              aria-hidden="true"
                            />
                            <span className="relative truncate px-2">{row.label}</span>
                          </div>
                        );
                      })()}
                      <span className="sr-only">{rowIdx}</span>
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
                      const predIdx = displayIndex.get(depId);
                      const succIdx = displayIndex.get(row.id);
                      if (!pred || predIdx === undefined || succIdx === undefined) return null;
                      const predSpan = preview[pred.id] ?? { start: pred.start, end: pred.end };
                      const succSpan = preview[row.id] ?? { start: row.start, end: row.end };
                      const x1 = predSpan.end * ppd;
                      const y1 = predIdx * ROW_H + ROW_H / 2;
                      const x2 = succSpan.start * ppd;
                      const y2 = succIdx * ROW_H + ROW_H / 2;
                      const midX = Math.max(x1 + 12, x2 - 12);
                      const violated = succSpan.start < predSpan.end;
                      return (
                        <g key={`${depId}-${row.id}`}>
                          <path
                            d={`M ${x1} ${y1} H ${midX} V ${y2} H ${x2 - 6}`}
                            fill="none"
                            strokeWidth="1.5"
                            className={violated ? "stroke-destructive" : "stroke-muted-foreground"}
                          />
                          <path
                            d={`M ${x2 - 6} ${y2 - 4} L ${x2} ${y2} L ${x2 - 6} ${y2 + 4}`}
                            fill="none"
                            strokeWidth="1.5"
                            className={violated ? "stroke-destructive" : "stroke-muted-foreground"}
                          />
                        </g>
                      );
                    }),
                  )}
                </svg>
              </div>
            </div>
          </div>
        )}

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
                    {t("ganttShiftRow", { label: shift.label, from: fmtFull(shift.from), to: fmtFull(shift.to) })}
                  </li>
                ))}
              </ul>
            ) : null}
            <AlertDialogFooter>
              <AlertDialogCancel onClick={cancelMove}>{t("cancel")}</AlertDialogCancel>
              <AlertDialogAction onClick={confirmMove}>{t("ganttConfirmReschedule")}</AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </Section>
  );
}

function StartDatePickerDemo() {
  const t = useTranslations("showcase");
  const locale = useLocale();
  const fmtFull = (iso: string) =>
    iso ? new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", year: "numeric" }).format(new Date(`${iso}T00:00:00Z`)) : "";
  const [start, setStart] = React.useState("2026-01-12");
  const [due, setDue] = React.useState("2026-01-30");
  const invalid = start !== "" && due !== "" && start > due;
  return (
    <div className="flex max-w-md flex-col gap-2 rounded-lg border border-border bg-card p-3">
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="demo-start-date" className="text-xs font-medium">
            {t("ganttStartDate")}
          </Label>
          <Input
            id="demo-start-date"
            type="date"
            value={start}
            aria-invalid={invalid || undefined}
            onChange={(event) => setStart(event.target.value)}
            className="h-8"
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <Label htmlFor="demo-due-date" className="text-xs font-medium">
            {t("ganttDueDate")}
          </Label>
          <Input
            id="demo-due-date"
            type="date"
            value={due}
            aria-invalid={invalid || undefined}
            aria-describedby={invalid ? "demo-start-date-error" : undefined}
            onChange={(event) => setDue(event.target.value)}
            className="h-8"
          />
        </div>
      </div>
      {invalid ? (
        <p id="demo-start-date-error" role="alert" className="text-xs text-destructive">
          {t("ganttStartAfterDue", { start: fmtFull(start), due: fmtFull(due) })}
        </p>
      ) : null}
    </div>
  );
}
