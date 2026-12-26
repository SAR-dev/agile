"use client";

import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { createTicketAction, createTicketLinkAction, removeTicketLinkAction, rescheduleTicketAction } from "@/app/actions/tickets";
import { TicketSheet } from "@/components/tickets/ticket-sheet";
import { useSelectedTicket } from "@/components/tickets/use-selected-ticket";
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
import type { RoadmapTicket } from "@/lib/roadmap/read-model";
import type { LinkRef } from "./dependency-layer";
import {
  buildGanttRows,
  computeShifts,
  findOutsideEpic,
  findViolations,
  formatIsoDate,
  type GanttLinkInput,
  type GanttReleaseInput,
  type GanttRow,
  type GanttSprintInput,
  isoAtOffset,
  PX_PER_DAY,
  resizeSpan,
  type Shift,
  type Span,
  shiftSpan,
} from "./gantt-model";
import { type Composing, type Drag, GanttTimelineGrid } from "./gantt-timeline-grid";
import { LinkPanel } from "./link-panel";
import { type CreatableType, filterRows, hasRoadmapFilters, type RoadmapFilters, UNASSIGNED, writeRoadmapFilters } from "./roadmap-filters";
import { type FilterOptions, RoadmapToolbar } from "./roadmap-toolbar";
import { RoadmapWarnings, type Warning } from "./roadmap-warnings";
import { useRoadmapView } from "./use-roadmap-view";

export type { GanttLinkInput, GanttReleaseInput, GanttSprintInput };

/** A click on an empty track schedules this many days. */
const CLICK_SPAN_DAYS = 7;

type Pending = { id: string; rows: GanttRow[]; shifts: Shift[]; from: Span | null; to: Span };

type Props = {
  workspaceId: string;
  canEdit: boolean;
  todayIso: string;
  workspaceSlug: string;
  projectKey: string;
  canCreate: boolean;
  tickets: RoadmapTicket[];
  statuses: { key: string; name: string }[];
  types: CreatableType[];
  initialFilters: RoadmapFilters;
  initialSelectedKey: string | null;
  releases: GanttReleaseInput[];
  sprints: GanttSprintInput[];
  links: GanttLinkInput[];
};

/**
 * Interactive Gantt timeline over releases, epics and dated tickets.
 * Dragging an ticket bar (or its edges) previews the move plus every shifted
 * successor in a confirm dialog; confirming calls the reschedule service,
 * which recomputes successors server-side in one transaction.
 */
export function GanttTimeline({
  workspaceId,
  workspaceSlug,
  projectKey,
  canEdit,
  canCreate,
  todayIso,
  tickets,
  statuses,
  types,
  initialFilters,
  initialSelectedKey,
  releases,
  sprints,
  links,
}: Props) {
  const t = useTranslations("roadmap");
  const locale = useLocale();
  const router = useRouter();
  const built = React.useMemo(
    () => buildGanttRows({ tickets, releases, sprints, links, todayIso }),
    [tickets, releases, sprints, links, todayIso],
  );
  const [rows, setRows] = React.useState<GanttRow[]>(built.rows);
  const { zoom, setZoom, collapsed, setCollapsed } = useRoadmapView(`roadmap:view:${workspaceId}:${projectKey}`);
  const [drag, setDrag] = React.useState<Drag | null>(null);
  const [pending, setPending] = React.useState<Pending | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    setRows(built.rows);
  }, [built.rows]);

  const [filters, setFilters] = React.useState(initialFilters);
  const [composing, setComposing] = React.useState<Composing | null>(null);
  const { selected, openTicket, closeTicket } = useSelectedTicket(initialSelectedKey);
  // Set while a pointer gesture moved a bar, so the click that ends it opens nothing.
  const draggedRef = React.useRef(false);

  const ticketMap = React.useMemo(() => new Map(tickets.map((ticket) => [ticket.id, ticket])), [tickets]);
  const options = React.useMemo<FilterOptions>(() => {
    const unique = (entries: [string, string][]) => [...new Map(entries)].map(([value, label]) => ({ value, label }));
    return {
      epic: tickets.filter((i) => i.typeParentRule === "none").map((i) => ({ value: i.id, label: `${i.key} ${i.title}` })),
      type: unique(types.map((type) => [type.key, type.name])),
      status: unique(statuses.map((status) => [status.key, status.name])),
      assignee: [
        { value: UNASSIGNED, label: t("unassigned") },
        ...unique(tickets.flatMap((i): [string, string][] => (i.assignee ? [[i.assignee.id, i.assignee.name]] : []))),
      ],
    };
  }, [tickets, types, statuses, t]);
  const changeFilters = (next: RoadmapFilters) => {
    setFilters(next);
    const url = new URL(window.location.href);
    url.search = writeRoadmapFilters(url.searchParams, next).toString();
    window.history.replaceState(null, "", url);
  };

  const createTicket = async (title: string, type: string) => {
    try {
      const result = await createTicketAction({ workspaceId, projectKey, title, type, parentId: composing?.parentId ?? null });
      if (!result.ok) {
        toast.error(result.error.message);
        return false;
      }
      toast.success(t("createdTicket", { key: result.data.key }));
      router.refresh();
      return true;
    } catch {
      toast.error(t("createFailed"));
      return false;
    }
  };

  const [selectedLink, setSelectedLink] = React.useState<LinkRef | null>(null);
  const [linkBusy, setLinkBusy] = React.useState(false);
  const linkOpenerRef = React.useRef<SVGPathElement | null>(null);

  /** Run a link action and reload; the server's message is shown when it refuses. */
  const changeLink = async (action: () => ReturnType<typeof createTicketLinkAction>) => {
    setLinkBusy(true);
    try {
      const result = await action();
      if (!result.ok) {
        toast.error(result.error.message);
        return false;
      }
      router.refresh();
      return true;
    } catch {
      toast.error(t("linkFailed"));
      return false;
    } finally {
      setLinkBusy(false);
    }
  };

  const addLink = async (sourceId: string, targetId: string) => {
    const source = ticketMap.get(sourceId);
    const target = ticketMap.get(targetId);
    if (!source || !target || linkBusy) return false;
    const created = await changeLink(() =>
      createTicketLinkAction({ workspaceId, key: source.key, targetKey: target.key, relation: "blocks" }),
    );
    if (created) toast.success(t("linkCreated", { source: source.key, target: target.key }));
    return created;
  };

  const closeLink = () => {
    setSelectedLink(null);
    linkOpenerRef.current?.focus();
  };

  const removeLink = async ({ sourceId, targetId }: LinkRef) => {
    const source = ticketMap.get(sourceId);
    if (!source || linkBusy) return;
    const removed = await changeLink(() => removeTicketLinkAction({ workspaceId, key: source.key, targetId, relation: "blocks" }));
    if (!removed) return;
    setSelectedLink(null);
    const target = ticketMap.get(targetId);
    toast.success(t("linkRemoved"), {
      action: target
        ? {
            label: t("undo"),
            onClick: () =>
              void changeLink(() => createTicketLinkAction({ workspaceId, key: source.key, targetKey: target.key, relation: "blocks" })),
          }
        : undefined,
    });
  };

  // Warnings describe the saved schedule, over every row, so hidden ones are reported too.
  const { warnings, rowWarnings } = React.useMemo(() => {
    const keyOf = (id: string) => ticketMap.get(id)?.key ?? "";
    const found: (Warning & { rowId: string })[] = [
      ...findViolations(rows).map(({ sourceId, targetId }) => ({
        id: `${sourceId}:${targetId}`,
        rowId: targetId,
        ticketKey: keyOf(targetId),
        text: t("linkViolatedLabel", { source: keyOf(sourceId), target: keyOf(targetId) }),
      })),
      ...findOutsideEpic(tickets).map(({ id, epicId }) => ({
        id: `epic:${id}`,
        rowId: id,
        ticketKey: keyOf(id),
        text: t("warningOutsideEpic", { key: keyOf(id), epic: keyOf(epicId) }),
      })),
    ];
    const byRow = new Map<string, string>();
    for (const { rowId, text } of found) byRow.set(rowId, byRow.has(rowId) ? `${byRow.get(rowId)}\n${text}` : text);
    return { warnings: found, rowWarnings: byRow };
  }, [rows, tickets, ticketMap, t]);

  const ppd = PX_PER_DAY[zoom];
  const anchorMs = React.useMemo(() => Date.parse(`${built.anchorIso}T00:00:00Z`), [built.anchorIso]);
  const fmtFull = React.useCallback((offset: number) => formatIsoDate(locale, isoAtOffset(anchorMs, offset)), [anchorMs, locale]);
  const fmtRange = React.useCallback((span: Span) => t("ganttRange", { from: fmtFull(span.start), to: fmtFull(span.end) }), [t, fmtFull]);

  const displayRows = pending?.rows ?? rows;
  const shownRows = filterRows(displayRows, ticketMap, filters);
  // Forget the selection once its link is gone or one end is filtered out.
  const activeLink =
    selectedLink && shownRows.some((row) => row.id === selectedLink.targetId && row.deps.includes(selectedLink.sourceId))
      ? selectedLink
      : null;
  const violatedLink = activeLink
    ? findViolations(rows).some((v) => v.sourceId === activeLink.sourceId && v.targetId === activeLink.targetId)
    : false;

  const requestReschedule = (id: string, span: Span) => {
    const { rows: next, shifts } = computeShifts(rows, id, span);
    const original = rows.find((row) => row.id === id);
    if (!original) return;
    setPending({ id, rows: next, shifts, from: original.dated ? { start: original.start, end: original.end } : null, to: span });
  };

  const confirmMove = async () => {
    if (!pending || busy) return;
    const moved = pending.rows.find((row) => row.id === pending.id);
    if (!moved?.ticketKey || !moved.expectedUpdatedAt) {
      setPending(null);
      return;
    }
    setBusy(true);
    try {
      const successorExpectedUpdatedAt: Record<string, string> = {};
      for (const shift of pending.shifts) {
        const original = rows.find((row) => row.id === shift.id);
        if (original?.ticketKey && original.expectedUpdatedAt) successorExpectedUpdatedAt[original.ticketKey] = original.expectedUpdatedAt;
      }
      const result = await rescheduleTicketAction({
        workspaceId,
        key: moved.ticketKey,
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
    draggedRef.current = false;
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
      if (Math.abs(moveEvent.clientX - startX) > 3) draggedRef.current = true;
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

  /** Click or drag on an empty track to give an undated ticket its dates. */
  const beginCreate = (event: React.PointerEvent<HTMLDivElement>, row: GanttRow) => {
    // Touch keeps panning the grid; dates can be set from the ticket sheet.
    if (!canEdit || event.button !== 0 || event.pointerType === "touch") return;
    const track = event.currentTarget;
    const left = track.getBoundingClientRect().left;
    const dayAt = (x: number) => Math.min(built.rangeDays - 1, Math.max(0, Math.floor((x - left) / ppd)));
    const startX = event.clientX;
    const from = dayAt(startX);
    let latest: Span | null = null;
    track.setPointerCapture(event.pointerId);
    const move = (moveEvent: PointerEvent) => {
      if (!latest && Math.abs(moveEvent.clientX - startX) <= 3) return;
      const to = dayAt(moveEvent.clientX);
      latest = { start: Math.min(from, to), end: Math.max(from, to) };
      setDrag({ id: row.id, mode: "create", span: latest });
    };
    const finish = (commit: boolean) => {
      track.removeEventListener("pointermove", move);
      track.removeEventListener("pointerup", up);
      track.removeEventListener("pointercancel", cancel);
      setDrag(null);
      if (commit) requestReschedule(row.id, latest ?? { start: from, end: from + CLICK_SPAN_DAYS - 1 });
    };
    const up = () => finish(true);
    const cancel = () => finish(false);
    track.addEventListener("pointermove", move);
    track.addEventListener("pointerup", up);
    track.addEventListener("pointercancel", cancel);
  };

  const onBarKey = (event: React.KeyboardEvent<HTMLDivElement>, row: GanttRow) => {
    if (event.key === "Enter" && row.ticketKey) {
      event.preventDefault();
      openTicket(row.ticketKey, event.currentTarget);
      return;
    }
    if (!canEdit) return;
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const orig: Span = { start: row.start, end: row.end };
    requestReschedule(row.id, event.shiftKey ? resizeSpan(orig, "right", step) : shiftSpan(orig, step));
  };

  if (rows.length === 0 && built.sprints.length === 0 && built.releases.length === 0 && !canCreate) {
    return <EmptyState title={t("ganttEmpty")} />;
  }

  const movedRow = pending ? pending.rows.find((row) => row.id === pending.id) : undefined;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <RoadmapToolbar filters={filters} options={options} onChange={changeFilters} />
      {hasRoadmapFilters(filters) && shownRows.length === 0 ? (
        <p role="status" className="text-sm text-muted-foreground">
          {t("noMatches")}
        </p>
      ) : null}
      <RoadmapWarnings warnings={warnings} onOpen={openTicket} />
      <div className="relative flex min-h-0 flex-1 flex-col gap-3">
        <GanttTimelineGrid
          built={built}
          zoom={zoom}
          onZoomChange={setZoom}
          displayRows={shownRows}
          tickets={ticketMap}
          // Filtering opens the tree so a match is never hidden inside a collapsed parent.
          collapsed={hasRoadmapFilters(filters) ? new Set<string>() : collapsed}
          // The tree is forced open while filtering, so toggles then must not overwrite the saved view.
          onCollapsedChange={(next) => {
            if (!hasRoadmapFilters(filters)) setCollapsed(() => next);
          }}
          drag={drag}
          canEdit={canEdit}
          onBarPointerDown={beginDrag}
          onBarKey={onBarKey}
          onTrackPointerDown={beginCreate}
          onOpen={(key, opener) => {
            if (opener.dataset.ganttBar === undefined || !draggedRef.current) openTicket(key, opener);
            draggedRef.current = false;
          }}
          ticketHref={(key) => `/w/${workspaceSlug}/tickets/${key}`}
          canCreate={canCreate}
          types={types}
          composing={composing}
          onCompose={(next) => {
            setComposing(next);
            if (next?.parentId) setCollapsed((current) => new Set([...current].filter((id) => id !== next.parentId)));
          }}
          onCreate={createTicket}
          fmtFull={fmtFull}
          fmtRange={fmtRange}
          rowWarnings={rowWarnings}
          selectedLink={activeLink}
          onSelectLink={(next, opener) => {
            linkOpenerRef.current = opener;
            setSelectedLink(next);
          }}
          onLink={(sourceId, targetId) => void addLink(sourceId, targetId)}
        />
        {activeLink ? (
          <LinkPanel
            key={`${activeLink.sourceId}:${activeLink.targetId}`}
            source={ticketMap.get(activeLink.sourceId)?.key ?? ""}
            target={ticketMap.get(activeLink.targetId)?.key ?? ""}
            violated={violatedLink}
            canEdit={canEdit}
            busy={linkBusy}
            onRemove={() => void removeLink(activeLink)}
            onClose={closeLink}
          />
        ) : null}
      </div>

      <TicketSheet
        workspaceId={workspaceId}
        ticketKey={selected}
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) closeTicket();
        }}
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
                    from: pending.from ? fmtRange(pending.from) : t("unscheduled"),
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
          {movedRow?.kind === "epic" ? <p className="text-sm text-muted-foreground">{t("epicMoveNote")}</p> : null}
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
