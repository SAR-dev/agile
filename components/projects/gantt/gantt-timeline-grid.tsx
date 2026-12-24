"use client";

import { ChevronDown, ChevronRight, Plus, TriangleAlert } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { isPlainPrimaryClick } from "@/components/tickets/ticket-card";
import { UserAvatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { type StatusCategory, StatusLozenge } from "@/components/ui/lozenge";
import { ResizeHandle, useResizableWidth } from "@/components/ui/resize-handle";
import { TypeDot } from "@/components/ui/ticket-meta";
import type { RoadmapTicket } from "@/lib/roadmap/read-model";
import { cn } from "@/lib/utils";
import { DependencyLayer, type LinkRef } from "./dependency-layer";
import {
  type BuiltGantt,
  type GanttRow,
  type HeaderUnit,
  headerSegments,
  type LaneItem,
  PX_PER_DAY,
  quarterOf,
  ROADMAP_ZOOMS,
  ROW_H,
  type Span,
  UPPER_UNIT,
  type Zoom,
} from "./gantt-model";
import { RoadmapComposer } from "./roadmap-composer";
import { type CreatableType, creatableTypes } from "./roadmap-filters";
import { useLinkDrag } from "./use-link-drag";

const TIER_H = 24;
const LANE_H = 28;

export type Drag = { id: string; mode: "move" | "left" | "right" | "create"; span: Span };
/** Where the new-ticket row is open; a null parent means a new epic. */
export type Composing = { parentId: string | null };
type Entry = { type: "row"; row: GanttRow } | { type: "composer"; parent: GanttRow | null };
function barClassName(active: boolean, draggable: boolean, resizing: boolean): string {
  return cn(
    "group absolute top-1.5 flex h-6 items-center overflow-hidden rounded-md bg-primary/85 text-[11px] text-primary-foreground shadow-sm outline-none select-none",
    draggable && "cursor-grab hover:bg-primary focus-visible:ring-2 focus-visible:ring-ring/50 active:cursor-grabbing",
    active && !resizing && "ring-2 ring-ring/60",
    active && resizing && "cursor-ew-resize ring-2 ring-ring/60",
  );
}

type Props = {
  built: BuiltGantt;
  zoom: Zoom;
  onZoomChange: (zoom: Zoom) => void;
  displayRows: GanttRow[];
  collapsed: ReadonlySet<string>;
  onCollapsedChange: (collapsed: ReadonlySet<string>) => void;
  drag: Drag | null;
  canEdit: boolean;
  onBarPointerDown: (event: React.PointerEvent<HTMLDivElement>, row: GanttRow) => void;
  onBarKey: (event: React.KeyboardEvent<HTMLDivElement>, row: GanttRow) => void;
  fmtFull: (offset: number) => string;
  fmtRange: (span: Span) => string;
  tickets: ReadonlyMap<string, RoadmapTicket>;
  onTrackPointerDown: (event: React.PointerEvent<HTMLDivElement>, row: GanttRow) => void;
  onOpen: (key: string, opener: HTMLElement) => void;
  ticketHref: (key: string) => string;
  canCreate: boolean;
  types: CreatableType[];
  composing: Composing | null;
  onCompose: (composing: Composing | null) => void;
  onCreate: (title: string, type: string) => Promise<boolean>;
  /** Scheduling problems by row id, shown as a marker on the row. */
  rowWarnings: ReadonlyMap<string, string>;
  selectedLink: LinkRef | null;
  onSelectLink: (link: LinkRef, opener: SVGPathElement) => void;
  onLink: (sourceId: string, targetId: string) => void;
};

export function GanttTimelineGrid({
  built,
  zoom,
  onZoomChange,
  displayRows,
  collapsed,
  onCollapsedChange,
  drag,
  canEdit,
  onBarPointerDown,
  onBarKey,
  fmtFull,
  fmtRange,
  tickets,
  onTrackPointerDown,
  onOpen,
  ticketHref,
  canCreate,
  types,
  composing,
  onCompose,
  onCreate,
  rowWarnings,
  selectedLink,
  onSelectLink,
  onLink,
}: Props) {
  const t = useTranslations("roadmap");
  const locale = useLocale();
  const ppd = PX_PER_DAY[zoom];
  const panel = useResizableWidth("layout:roadmap-tree-width", { defaultWidth: 440, min: 240, max: 720 });
  // Capped against the viewport so the grid stays visible on a phone.
  const treeWidth = `min(${panel.width}px, 50vw)`;
  const scrollerRef = React.useRef<HTMLDivElement>(null);
  const arrowsRef = React.useRef<SVGSVGElement>(null);
  const link = useLinkDrag(arrowsRef, onLink);
  const visibleRows = displayRows.filter((row) => !row.ancestors.some((id) => collapsed.has(id)));
  // The composer takes a line of its own: after its parent, or last for a new epic.
  const entries: Entry[] = visibleRows.map((row) => ({ type: "row", row }));
  if (composing) {
    const at = visibleRows.findIndex((row) => row.id === composing.parentId);
    if (composing.parentId === null) entries.push({ type: "composer", parent: null });
    else if (at >= 0) entries.splice(at + 1, 0, { type: "composer", parent: visibleRows[at] ?? null });
  }
  const lineIndex = new Map(entries.flatMap((entry, index) => (entry.type === "row" ? [[entry.row.id, index] as const] : [])));
  const childTypes = (row: GanttRow | null) => creatableTypes(row ? (tickets.get(row.id)?.typeParentRule ?? null) : null, types);
  const spanOf = (row: GanttRow): Span => (drag?.id === row.id ? drag.span : { start: row.start, end: row.end });

  const laneCount = (items: LaneItem[]) => items.reduce((max, item) => Math.max(max, item.lane + 1), 1);
  const sprintH = laneCount(built.sprints) * LANE_H;
  const releaseH = laneCount(built.releases) * LANE_H;
  const headH = TIER_H * 2 + sprintH + releaseH;

  // Read the latest offset without re-running the effect when data refreshes.
  const todayRef = React.useRef(built.todayOffset);
  todayRef.current = built.todayOffset;
  const scrollToToday = React.useCallback(() => {
    const scroller = scrollerRef.current;
    if (scroller) scroller.scrollLeft = Math.max(0, todayRef.current * PX_PER_DAY[zoom] - scroller.clientWidth / 4);
  }, [zoom]);
  React.useEffect(() => scrollToToday(), [scrollToToday]);

  const segmentLabel = (unit: HeaderUnit, segment: { offset: number; date: Date }): string => {
    const format = (options: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat(locale, { ...options, timeZone: "UTC" }).format(segment.date);
    if (unit === "week") return String(segment.date.getUTCDate());
    if (unit === "month") return format(zoom === "week" ? { month: "long", year: "numeric" } : { month: "short" });
    if (unit === "year") return format({ year: "numeric" });
    return t("ganttQuarterLabel", { quarter: quarterOf(segment.date), year: segment.date.getUTCFullYear() });
  };

  const toggleCollapsed = (id: string) => {
    const next = new Set(collapsed);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onCollapsedChange(next);
  };

  const tier = (unit: HeaderUnit) => (
    <div className="flex border-b border-border" style={{ height: TIER_H }}>
      {headerSegments(unit, built.anchorIso, built.rangeDays).map((segment) => {
        const width = segment.days * ppd;
        return (
          <div
            key={segment.offset}
            className="shrink-0 overflow-hidden border-l border-border/60 px-1 text-[11px] leading-6 whitespace-nowrap text-muted-foreground"
            style={{ width }}
          >
            {width >= 16 ? segmentLabel(unit, segment) : ""}
          </div>
        );
      })}
    </div>
  );

  const lane = (items: LaneItem[], height: number, kind: "sprint" | "release") => (
    <div className="relative border-b border-border bg-rail/50" style={{ height }} data-roadmap-lane={kind}>
      {items.map((item) => {
        const range = fmtRange(item);
        const details = kind === "release" ? `${range} · ${t("ticketsCount", { done: item.done ?? 0, total: item.total ?? 0 })}` : range;
        return (
          <div
            key={item.id}
            title={t("laneTitle", { name: item.name, details })}
            className={cn(
              "absolute flex h-5 items-center rounded border px-1.5 text-[11px] whitespace-nowrap",
              item.state === "active" ? "border-primary bg-primary-subtle text-primary-strong" : "border-border bg-card",
            )}
            style={{ left: item.start * ppd, width: (item.end - item.start + 1) * ppd, top: item.lane * LANE_H + 4 }}
          >
            <span className={kind === "sprint" ? "truncate" : undefined}>
              {kind === "release" ? "◆ " : ""}
              {item.name}
            </span>
            <span className="sr-only">{details}</span>
          </div>
        );
      })}
    </div>
  );

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={scrollToToday}>
          {t("today")}
        </Button>
        <fieldset className="m-0 flex items-center gap-0.5 rounded-lg border border-border bg-card p-0.5">
          <legend className="sr-only">{t("ganttZoom")}</legend>
          {ROADMAP_ZOOMS.map((level) => (
            <button
              key={level}
              type="button"
              aria-pressed={zoom === level}
              onClick={() => onZoomChange(level)}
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

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div ref={scrollerRef} className="min-h-0 flex-1 overflow-auto rounded-lg border border-border bg-card" data-gantt-scroller>
          <div className="flex min-h-full min-w-max">
            <div className="sticky left-0 z-10 shrink-0 border-r border-border bg-card" style={{ width: treeWidth }}>
              <div className="sticky top-0 z-10 bg-card text-xs font-semibold text-muted-foreground" style={{ height: headH }}>
                <div className="flex items-end border-b border-border px-2 pb-1" style={{ height: TIER_H * 2 }}>
                  {t("ganttTicketColumn")}
                </div>
                <div className="border-b border-border px-2 pt-1.5" style={{ height: sprintH }}>
                  {t("sprintsLane")}
                </div>
                <div className="border-b border-border px-2 pt-1.5" style={{ height: releaseH }}>
                  {t("releasesTitle")}
                </div>
              </div>
              {entries.map((entry) => {
                if (entry.type === "composer") {
                  const depth = entry.parent ? entry.parent.ancestors.length + 1 : 0;
                  return (
                    <div key="composer" className="flex h-9 border-b border-border/50 pr-2" style={{ paddingLeft: 4 + depth * 16 }}>
                      <RoadmapComposer
                        key={composing?.parentId ?? "epic"}
                        types={childTypes(entry.parent)}
                        onCreate={onCreate}
                        onClose={() => onCompose(null)}
                      />
                    </div>
                  );
                }
                const row = entry.row;
                const ticket = tickets.get(row.id);
                const warning = rowWarnings.get(row.id);
                return (
                  <div
                    key={row.id}
                    data-roadmap-row={row.id}
                    className={cn(
                      "group flex h-9 items-center gap-1.5 border-b border-border/50 pr-2 text-xs",
                      row.kind === "epic" && "bg-muted/40 font-semibold",
                    )}
                    style={{ paddingLeft: 4 + row.ancestors.length * 16 }}
                  >
                    {row.childTotal > 0 ? (
                      <button
                        type="button"
                        aria-expanded={!collapsed.has(row.id)}
                        aria-label={t("toggleChildren", { key: row.keyLabel })}
                        onClick={() => toggleCollapsed(row.id)}
                        className="flex size-6 shrink-0 items-center justify-center rounded outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40"
                      >
                        {collapsed.has(row.id) ? (
                          <ChevronRight className="size-3.5" aria-hidden="true" />
                        ) : (
                          <ChevronDown className="size-3.5" aria-hidden="true" />
                        )}
                      </button>
                    ) : (
                      <span className="size-6 shrink-0" />
                    )}
                    {ticket ? <TypeDot type={ticket.typeKey} color={ticket.typeColor} label={ticket.typeName} /> : null}
                    <Link
                      href={ticketHref(row.keyLabel)}
                      title={row.label}
                      className="flex min-w-0 flex-1 gap-1.5 rounded-sm outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring/40"
                      onClick={(event) => {
                        if (!isPlainPrimaryClick(event)) return;
                        event.preventDefault();
                        onOpen(row.keyLabel, event.currentTarget);
                      }}
                    >
                      <span className="shrink-0 font-mono font-normal whitespace-nowrap text-muted-foreground max-sm:sr-only">
                        {row.keyLabel}
                      </span>
                      <span className="truncate">{row.label}</span>
                    </Link>
                    {warning ? (
                      <span className="shrink-0 text-destructive" title={warning}>
                        <TriangleAlert className="size-3.5" aria-hidden="true" />
                        <span className="sr-only">{warning}</span>
                      </span>
                    ) : null}
                    {canCreate && childTypes(row).length > 0 ? (
                      <button
                        type="button"
                        aria-label={t("addChild", { key: row.keyLabel })}
                        onClick={() => onCompose({ parentId: row.id })}
                        className="flex size-6 shrink-0 items-center justify-center rounded opacity-0 outline-none group-hover:opacity-100 hover:bg-accent focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring/40 [@media(pointer:coarse)]:opacity-70"
                      >
                        <Plus className="size-3.5" aria-hidden="true" />
                      </button>
                    ) : null}
                    {row.childTotal > 0 ? (
                      <span className="shrink-0 font-normal text-muted-foreground">
                        <span aria-hidden="true">
                          {row.childDone}/{row.childTotal}
                        </span>
                        <span className="sr-only">{t("childrenCount", { done: row.childDone, total: row.childTotal })}</span>
                      </span>
                    ) : null}
                    {ticket ? (
                      <span className="shrink-0 font-normal max-md:hidden">
                        <StatusLozenge category={ticket.category as StatusCategory} label={ticket.statusName} />
                      </span>
                    ) : null}
                    {ticket?.assignee ? (
                      <UserAvatar
                        id={ticket.assignee.id}
                        name={ticket.assignee.name}
                        src={ticket.assignee.avatarUrl}
                        className="size-5 max-sm:hidden"
                      />
                    ) : (
                      <span className="size-5 shrink-0 max-sm:hidden" />
                    )}
                  </div>
                );
              })}
              {canCreate && childTypes(null).length > 0 ? (
                <button
                  type="button"
                  onClick={() => onCompose({ parentId: null })}
                  className="flex h-9 w-full items-center gap-1.5 px-2 text-xs text-muted-foreground outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  <Plus className="size-3.5" aria-hidden="true" />
                  {t("addEpic")}
                </button>
              ) : null}
            </div>

            <div className="relative" style={{ width: built.rangeDays * ppd }}>
              <div className="sticky top-0 z-[5] overflow-hidden bg-card" style={{ height: headH }}>
                {tier(UPPER_UNIT[zoom])}
                {tier(zoom)}
                {lane(built.sprints, sprintH, "sprint")}
                {lane(built.releases, releaseH, "release")}
                <div className="absolute bottom-0 w-px bg-primary/70" style={{ left: built.todayOffset * ppd, top: TIER_H * 2 }} />
              </div>
              <div
                className="absolute bottom-0 z-[1] w-px bg-primary/70"
                style={{ left: built.todayOffset * ppd, top: headH }}
                data-roadmap-today
              />
              {entries.map((entry) => {
                if (entry.type === "composer") return <div key="composer" className="h-9 border-b border-border/50" />;
                const row = entry.row;
                const span = spanOf(row);
                const active = drag?.id === row.id ? drag : null;
                const draggable = canEdit && row.dated;
                const tone = cn(row.kind === "epic" && "bg-primary/40", link.draft?.targetId === row.id && "ring-2 ring-primary");
                const barStyle = { left: span.start * ppd, width: (span.end - span.start + 1) * ppd };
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
                let bar: React.ReactNode = null;
                if (row.dated && draggable) {
                  bar = (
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
                      className={cn(barClassName(active !== null, true, active !== null && active.mode !== "move"), tone)}
                      style={{ ...barStyle, touchAction: "none" }}
                      onPointerDown={(event) => onBarPointerDown(event, row)}
                      onClick={(event) => onOpen(row.keyLabel, event.currentTarget)}
                      onKeyDown={(event) => onBarKey(event, row)}
                    >
                      {barBody}
                    </div>
                  );
                } else if (row.dated) {
                  bar = (
                    <button
                      type="button"
                      data-gantt-bar={row.id}
                      className={cn(barClassName(false, false, false), "cursor-pointer", tone)}
                      style={barStyle}
                      onClick={(event) => onOpen(row.keyLabel, event.currentTarget)}
                    >
                      {barBody}
                    </button>
                  );
                } else if (active) {
                  bar = (
                    <div
                      className="absolute top-1.5 h-6 rounded-md border border-dashed border-primary bg-primary-subtle"
                      style={barStyle}
                    />
                  );
                }
                return (
                  <div
                    key={row.id}
                    data-roadmap-track={row.id}
                    className={cn(
                      "group/track relative h-9 border-b border-border/50",
                      row.kind === "epic" && "bg-muted/40",
                      canEdit && !row.dated && "cursor-crosshair",
                    )}
                    title={canEdit && !row.dated ? t("trackHint") : undefined}
                    onPointerDown={row.dated ? undefined : (event) => onTrackPointerDown(event, row)}
                  >
                    {bar}
                    {canEdit && row.dated ? (
                      // Pointer only: from the keyboard, links are added in the ticket's own link dialog.
                      <button
                        type="button"
                        tabIndex={-1}
                        aria-label={t("linkHandle", { key: row.keyLabel })}
                        title={t("linkHandle", { key: row.keyLabel })}
                        data-link-handle={row.id}
                        className="absolute top-3 z-[2] size-3 cursor-crosshair touch-none rounded-full border-2 border-primary bg-card opacity-0 group-hover/track:opacity-100 [@media(pointer:coarse)]:opacity-70"
                        style={{ left: (span.end + 1) * ppd + 2 }}
                        onPointerDown={(event) => link.begin(event, row.id)}
                      />
                    ) : null}
                  </div>
                );
              })}
              {canCreate && childTypes(null).length > 0 ? <div className="h-9" /> : null}
              <DependencyLayer
                originRef={arrowsRef}
                rows={displayRows}
                lineIndex={lineIndex}
                spanOf={spanOf}
                ppd={ppd}
                width={built.rangeDays * ppd}
                height={entries.length * ROW_H}
                top={headH}
                selected={selectedLink}
                onSelect={onSelectLink}
                draft={link.draft}
              />
            </div>
          </div>
        </div>
        <ResizeHandle
          label={t("resizeTree")}
          edge="right"
          panel={panel}
          className="absolute inset-y-0 z-20 flex max-sm:hidden"
          style={{ left: `calc(${treeWidth} - 4px)` }}
        />
      </div>
    </>
  );
}
