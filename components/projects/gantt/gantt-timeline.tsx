"use client";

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
import {
  buildGanttRows,
  computeShifts,
  formatIsoDate,
  type GanttIssueInput,
  type GanttLinkInput,
  type GanttReleaseInput,
  type GanttRow,
  isoAtOffset,
  PX_PER_DAY,
  resizeSpan,
  type Shift,
  type Span,
  shiftSpan,
  type Zoom,
} from "./gantt-model";
import { type Drag, GanttTimelineGrid } from "./gantt-timeline-grid";

export type { GanttIssueInput, GanttLinkInput, GanttReleaseInput };

type Pending = { id: string; rows: GanttRow[]; shifts: Shift[]; from: Span; to: Span };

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

  if (rows.length === 0) {
    return <EmptyState title={t("ganttEmpty")} />;
  }

  const movedRow = pending ? pending.rows.find((row) => row.id === pending.id) : undefined;

  return (
    <div className="flex flex-col gap-3">
      <GanttTimelineGrid
        built={built}
        zoom={zoom}
        onZoomChange={setZoom}
        displayRows={displayRows}
        collapsed={collapsed}
        onCollapsedChange={setCollapsed}
        drag={drag}
        canEdit={canEdit}
        onBarPointerDown={beginDrag}
        onBarKey={onBarKey}
        fmtFull={fmtFull}
        fmtRange={fmtRange}
      />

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
