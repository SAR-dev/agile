"use client";

import { ChevronLeft, ChevronRight, Minus, Plus, RefreshCw, TriangleAlert } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import * as React from "react";
import { teamDayAction } from "@/app/actions/day-plan";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { zonedParts } from "@/lib/calendar/zoned";
import { assignLanes, drawnSpan, VISIBLE_LANES } from "@/lib/day-plan/lanes";
import type { TeamBlock, TeamDay, TeamPhase, TeamRow } from "@/lib/day-plan/team";
import { MAX_ZOOM, MIN_ZOOM, useTimelineZoom } from "./use-timeline-zoom";

const LANE_H = 20;
/** Width of the sticky name column (`w-40`). */
const NAME_W = 160;
/** The narrowest the table gets before it scrolls (`min-w-[820px]`). */
const TABLE_MIN_W = 820;
/** Narrower blocks are unreadable: they keep their details, not a label. */
const LABEL_PX = 24;

/** Minutes of the day that get an hour label and a grid line: finer as you zoom in. */
function ticksFor(zoom: number): number[] {
  const step = zoom >= 6 ? 30 : zoom >= 2 ? 60 : 180;
  return Array.from({ length: 1440 / step + 1 }, (_, index) => index * step);
}

function tickLabel(minute: number): string {
  return minute % 60 === 0 ? String(minute / 60).padStart(2, "0") : minuteLabel(minute);
}

/** Ticket comments read as tickets, page comments as pages. */
function kindFamily(kind: TeamBlock["kind"]): "ticket" | "page" | "meeting" {
  if (kind === "meeting") return "meeting";
  return kind === "page" || kind === "page_comment" ? "page" : "ticket";
}

const TONE = {
  ticket: "bg-primary/85 text-primary-foreground",
  page: "bg-status-progress-bar/85 text-foreground",
  meeting: "border border-border bg-muted text-foreground",
} as const;

/** Planned work: a dashed tint, unlike the solid fill of started work. */
const PLANNED_TONE = "border border-dashed border-primary/70 bg-primary/10 text-foreground";

function minuteLabel(minute: number): string {
  const hours = Math.floor(minute / 60);
  const minutes = Math.round(minute % 60);
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/** One person's 24-hour line: hour grid, blocks in lanes and the fold control. */
function PersonRow({
  row,
  isYou,
  expanded,
  ticks,
  lineWidth,
  onToggle,
  onSelect,
}: {
  row: TeamRow;
  isYou: boolean;
  expanded: boolean;
  ticks: number[];
  /** Width of the 24 hours on screen, in pixels. */
  lineWidth: number;
  onToggle: () => void;
  onSelect: (block: TeamBlock) => void;
}) {
  const t = useTranslations("dayPlan");
  const lanes = assignLanes(row.blocks);
  const folded = row.blocks.filter((block) => (lanes.get(block.id) ?? 0) >= VISIBLE_LANES);
  const shown = expanded ? row.blocks : row.blocks.filter((block) => (lanes.get(block.id) ?? 0) < VISIBLE_LANES);
  const laneCount = Math.max(1, ...shown.map((block) => (lanes.get(block.id) ?? 0) + 1));
  return (
    <div data-team-row className="flex border-b border-border last:border-0">
      <div className="sticky left-0 z-10 flex w-40 shrink-0 flex-col justify-center gap-0.5 border-r border-border bg-card px-3 py-2">
        <span className="truncate text-sm font-medium">
          {row.name}
          {isYou ? <span className="text-muted-foreground"> · {t("teamYou")}</span> : null}
        </span>
        <span className="truncate text-xs text-muted-foreground">{row.title ?? t("teamNoTitle")}</span>
      </div>
      <div
        className="relative min-w-[620px] flex-1" // The fold control gets its own strip under the lanes, so it covers no block.
        style={{ height: laneCount * LANE_H + 12 + (folded.length > 0 ? 14 : 0) }}
      >
        {ticks.slice(1, -1).map((tick) => (
          <div
            key={tick}
            aria-hidden="true"
            className="absolute top-0 bottom-0 border-l border-border/50"
            style={{ left: `${(tick / 1440) * 100}%` }}
          />
        ))}
        {shown.map((block) => {
          const lane = lanes.get(block.id) ?? 0;
          const drawn = drawnSpan(block);
          const left = (drawn.start / 1440) * 100;
          const width = ((drawn.end - drawn.start) / 1440) * 100;
          const label = block.label || t("unavailable");
          return (
            <button
              key={block.id}
              type="button"
              title={`${label} · ${minuteLabel(block.startMinute)}–${minuteLabel(block.endMinute)}`}
              aria-label={`${block.running ? `${t("running")}, ` : ""}${block.planned ? `${t("teamLegend.planned")}, ` : ""}${block.blocked ? `${t("blocked")}, ` : ""}${label}, ${minuteLabel(block.startMinute)} to ${minuteLabel(block.endMinute)}`}
              onMouseEnter={() => onSelect(block)}
              onFocus={() => onSelect(block)}
              onClick={() => onSelect(block)}
              className={`absolute overflow-hidden rounded-sm px-1 text-left text-[10px] leading-4 whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring/50 ${
                block.planned ? PLANNED_TONE : TONE[kindFamily(block.kind)]
              } ${block.upcoming && !block.planned ? "border-dashed text-muted-foreground" : ""} ${block.running ? "ring-1 ring-primary" : ""}`}
              style={{ left: `${left}%`, width: `${width}%`, top: lane * LANE_H + 6, height: LANE_H - 3 }}
            >
              {((drawn.end - drawn.start) / 1440) * lineWidth >= LABEL_PX ? label : null}
              {block.running ? <span aria-hidden="true"> ▶</span> : null}
            </button>
          );
        })}
        {folded.length > 0 && !expanded ? (
          <button
            type="button"
            onClick={onToggle}
            className="absolute right-1 bottom-0 rounded-sm bg-card px-1 text-[10px] font-medium text-primary-strong hover:underline"
          >
            {t("teamMore", { count: folded.length })}
          </button>
        ) : null}
        {expanded && folded.length > 0 ? (
          <button
            type="button"
            onClick={onToggle}
            className="absolute right-1 bottom-0 rounded-sm bg-card px-1 text-[10px] font-medium text-primary-strong hover:underline"
          >
            {t("teamLess")}
          </button>
        ) : null}
      </div>
    </div>
  );
}

const PHASES: TeamPhase[] = ["now", "next", "unfinished", "done"];

/** One person's day as Now / Next / Not finished / Done sections (the list tab's card). */
function PersonPlanList({ row, isYou, timeZone }: { row: TeamRow; isYou: boolean; timeZone: string }) {
  const t = useTranslations("dayPlan");
  const plannedSpan = (item: TeamRow["plan"][number]) =>
    item.plannedStartsAt && item.plannedEndedAt
      ? `${minuteLabel(zonedParts(new Date(item.plannedStartsAt), timeZone).minute)}–${minuteLabel(zonedParts(new Date(item.plannedEndedAt), timeZone).minute)}`
      : null;
  return (
    <li className="rounded-lg border border-border bg-card">
      <div className="flex items-center gap-2 border-b border-border px-3 py-1.5">
        <span className="text-sm font-medium">{row.name}</span>
        {isYou ? <span className="text-xs text-muted-foreground">· {t("teamYou")}</span> : null}
        <span className="text-xs text-muted-foreground">{row.title ?? t("teamNoTitle")}</span>
      </div>
      {row.plan.length === 0 ? (
        <p className="px-3 py-2 text-sm text-muted-foreground">{t("teamNoPlan")}</p>
      ) : (
        PHASES.map((phase) => {
          const items = row.plan.filter((item) => item.phase === phase);
          if (items.length === 0) return null;
          return (
            <div key={phase} className="border-b border-border/60 px-3 py-2 last:border-0">
              <p className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">{t(`teamPhase.${phase}`)}</p>
              <ul className="mt-1 flex flex-col divide-y divide-border/60">
                {items.map((item) => {
                  const span = plannedSpan(item);
                  return (
                    <li key={item.id} className="flex items-center gap-2 py-1 text-sm">
                      {item.running ? <span className="text-primary-strong">{t("running")}</span> : null}
                      <span className="min-w-0 flex-1 truncate">
                        {item.href && item.label ? (
                          <a href={item.href} className="hover:underline">
                            {item.label}
                          </a>
                        ) : item.label ? (
                          <span>{item.label}</span>
                        ) : (
                          <span className="text-muted-foreground">{t("unavailable")}</span>
                        )}
                      </span>
                      {item.meeting ? <span className="text-xs text-muted-foreground">{t("source.meeting")}</span> : null}
                      {item.allDay ? <span className="text-xs text-muted-foreground">{t("report.allDay")}</span> : null}
                      {item.blocked && item.blockerReason ? (
                        <span className="flex min-w-0 items-center gap-1 text-xs text-destructive" title={item.blockerReason}>
                          <TriangleAlert aria-hidden="true" className="size-3 shrink-0" />
                          <span className="truncate">
                            {t("blocked")}: {item.blockerReason}
                          </span>
                        </span>
                      ) : null}
                      {span ? <span className="text-xs text-muted-foreground tabular-nums">{span}</span> : null}
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })
      )}
    </li>
  );
}

/**
 * Team view: the list first (per person: now, next, done, you first), the
 * 24-hour timeline behind a toggle. The parent owns the selected day; nothing is
 * loaded or refreshed while `active` is false. Hidden items and notes are neither drawn nor
 * listed, for every viewer including their owner; the 60 s refresh keeps
 * timers current. Session blocks show half-hour slots, never exact times;
 * planned blocks show the owner's shared plan.
 */
export function TeamView({
  workspaceId,
  initial,
  day,
  today,
  currentUserId,
  active = true,
  onDayChange,
}: {
  workspaceId: string;
  /** The server's read of `day`, when the page was opened on the team view. */
  initial?: TeamDay;
  day: string;
  today: string;
  active?: boolean;
  onDayChange: (day: string) => void;
  currentUserId: string;
}) {
  const t = useTranslations("dayPlan");
  const format = useFormatter();
  const [team, setTeam] = React.useState<TeamDay | null>(initial ?? null);
  const [mode, setMode] = React.useState<"list" | "timeline">("list");
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const [expanded, setExpanded] = React.useState<ReadonlySet<string>>(new Set());
  const [selected, setSelected] = React.useState<TeamBlock | null>(null);
  // The day last asked for, and a sequence number so a slow answer never replaces a newer one.
  const wanted = React.useRef(day);
  const loaded = React.useRef(initial?.day ?? null);
  // The server's answer is current on first show: no second read for it.
  const fresh = React.useRef(initial?.day === day);
  const latest = React.useRef(0);
  const { box, ref: scroller, zoom, zoomIn, zoomOut, fit, dragProps } = useTimelineZoom(NAME_W);
  const [boxWidth, setBoxWidth] = React.useState(0);
  const scrolled = React.useRef(0);
  const ticks = ticksFor(zoom);
  const lineWidth = (Math.max(boxWidth, TABLE_MIN_W) - NAME_W) * zoom;

  React.useEffect(() => {
    if (!box || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => setBoxWidth(box.clientWidth));
    observer.observe(box);
    return () => observer.disconnect();
  }, [box]);

  /** `quiet` is the background refresh: it keeps what is on screen when it fails. */
  const reload = React.useCallback(
    async (day: string, quiet = false) => {
      wanted.current = day;
      const request = ++latest.current;
      if (!quiet) {
        setBusy(true);
        setFailed(false);
      }
      try {
        const result = await teamDayAction({ workspaceId, day });
        if (request !== latest.current) return;
        if (result.ok) {
          loaded.current = result.data.day;
          setTeam(result.data);
          setFailed(false);
        } else if (!quiet) setFailed(true);
      } catch {
        if (request === latest.current && !quiet) setFailed(true);
      } finally {
        if (request === latest.current) setBusy(false);
      }
    },
    [workspaceId],
  );

  // Opening the tab reads again so your latest edits show; so does a new day.
  React.useEffect(() => {
    wanted.current = day;
    if (!active) return;
    if (fresh.current) {
      fresh.current = false;
      return;
    }
    void reload(day, loaded.current === day);
  }, [active, day, reload]);

  React.useEffect(() => {
    if (!active) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void reload(wanted.current, loaded.current === wanted.current);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [active, reload]);

  const teamDate = team?.day;
  const teamZone = team?.timeZone;

  // Set after mount (the server's clock would not match on hydration), then every minute.
  const [nowMinute, setNowMinute] = React.useState<number | null>(null);
  React.useEffect(() => {
    const update = () => {
      if (!teamZone) return;
      const parts = zonedParts(new Date(), teamZone);
      setNowMinute(parts.date === teamDate ? parts.minute : null);
    };
    update();
    const timer = window.setInterval(update, 60_000);
    return () => window.clearInterval(timer);
  }, [teamDate, teamZone]);

  // On a narrow screen the line scrolls: open each day at "now", once it can be measured.
  const visible = active && mode === "timeline" && Boolean(team && team.rows.length > 0);
  const opened = React.useRef<string | null>(null);
  // Some browsers forget the scroll position of a hidden box: put it back.
  React.useLayoutEffect(() => {
    if (visible && box && opened.current) box.scrollLeft = scrolled.current;
  }, [visible, box]);
  React.useEffect(() => {
    if (!visible || !box || nowMinute === null || !teamDate || opened.current === teamDate) return;
    opened.current = teamDate;
    const line = box.scrollWidth - NAME_W;
    box.scrollLeft = Math.max(0, (nowMinute / 1440) * line - (box.clientWidth - NAME_W) / 2);
    scrolled.current = box.scrollLeft;
  }, [visible, box, nowMinute, teamDate]);

  const shift = (days: number) => {
    const date = new Date(`${day}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    onDayChange(date.toISOString().slice(0, 10));
  };
  const hasRows = Boolean(team && team.rows.length > 0);
  // After a failed read, another day's rows must not sit under the new date.
  const stale = failed && team?.day !== day;
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="icon" variant="secondary" aria-label={t("previousDay")} disabled={busy} onClick={() => shift(-1)}>
          <ChevronLeft className="size-4" />
        </Button>
        <Input
          type="date"
          aria-label={t("pickDay")}
          value={day}
          className="h-8 w-40"
          onChange={(event) => event.target.value && onDayChange(event.target.value)}
        />
        <Button type="button" size="icon" variant="secondary" aria-label={t("nextDay")} disabled={busy} onClick={() => shift(1)}>
          <ChevronRight className="size-4" />
        </Button>
        {day !== today ? (
          <Button type="button" size="sm" variant="ghost" onClick={() => onDayChange(today)}>
            {t("today")}
          </Button>
        ) : null}
        <Button type="button" size="sm" variant="ghost" aria-label={t("teamRefresh")} disabled={busy} onClick={() => void reload(day)}>
          <RefreshCw className={busy ? "size-4 animate-spin" : "size-4"} />
        </Button>
        {team ? <p className="text-xs text-muted-foreground">{t("teamTimeZone", { zone: team.timeZone })}</p> : null}
        {hasRows ? (
          <ToggleGroup
            type="single"
            value={mode}
            // Pressing the chosen one again sends "": keep a view selected.
            onValueChange={(value) => value && setMode(value as "list" | "timeline")}
            aria-label={t("teamViewLabel")}
            className="ml-auto"
          >
            <ToggleGroupItem value="list">{t("teamTabs.list")}</ToggleGroupItem>
            <ToggleGroupItem value="timeline">{t("teamTabs.timeline")}</ToggleGroupItem>
          </ToggleGroup>
        ) : null}
      </div>

      {failed ? (
        <div role="alert" className="flex items-center gap-2 rounded-lg border border-border bg-card p-3 text-sm">
          {t("teamError")}
          <Button type="button" size="sm" variant="secondary" onClick={() => void reload(wanted.current)}>
            {t("teamRetry")}
          </Button>
        </div>
      ) : null}

      {stale ? null : !team || (busy && team.rows.length === 0) ? (
        failed ? null : (
          <Skeleton className="h-40 w-full" />
        )
      ) : team.rows.length === 0 ? (
        <EmptyState title={t("teamEmptyTitle")} action={<p className="text-sm text-muted-foreground">{t("teamEmptyBody")}</p>} />
      ) : (
        <>
          {/* Stays mounted (hidden) so the timeline keeps its scroll position and selection. */}
          <div className={mode === "timeline" ? "flex flex-col gap-4" : "hidden"}>
            <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
              {(["ticket", "page", "meeting"] as const).map((kind) => (
                <span key={kind} className="flex items-center gap-1.5">
                  <span aria-hidden="true" className={`size-2.5 rounded-sm ${TONE[kind]}`} />
                  {t(`teamLegend.${kind}`)}
                </span>
              ))}
              <span className="flex items-center gap-1.5">
                <span aria-hidden="true" className="size-2.5 rounded-sm border border-dashed border-primary/70 bg-primary/10" />
                {t("teamLegend.planned")}
              </span>
              <span className="flex items-center gap-1.5">
                <span aria-hidden="true" className="h-3 w-px bg-destructive" />
                {t("teamLegend.now")}
              </span>
              <fieldset aria-label={t("teamZoom")} className="ml-auto flex items-center gap-1">
                <Button
                  type="button"
                  size="icon"
                  variant="secondary"
                  aria-label={t("teamZoomOut")}
                  disabled={zoom <= MIN_ZOOM}
                  onClick={zoomOut}
                >
                  <Minus className="size-4" />
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="secondary"
                  aria-label={t("teamZoomIn")}
                  disabled={zoom >= MAX_ZOOM}
                  onClick={zoomIn}
                >
                  <Plus className="size-4" />
                </Button>
                <Button type="button" size="sm" variant="ghost" disabled={zoom <= MIN_ZOOM} onClick={fit}>
                  {t("teamZoomFit")}
                </Button>
              </fieldset>
            </div>

            <div
              ref={scroller}
              data-zoom={zoom}
              onScroll={(event) => {
                if (event.currentTarget.clientWidth > 0) scrolled.current = event.currentTarget.scrollLeft;
              }}
              className="touch-pan-x touch-pan-y overflow-x-auto rounded-lg border border-border bg-card"
            >
              <div
                className="relative min-w-[820px]"
                style={zoom > MIN_ZOOM ? { width: `calc(${NAME_W}px + (max(100%, ${TABLE_MIN_W}px) - ${NAME_W}px) * ${zoom})` } : undefined}
              >
                <div className="flex border-b border-border">
                  <div className="sticky left-0 z-10 w-40 shrink-0 border-r border-border bg-card px-3 py-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                    {t("teamPersonColumn")}
                  </div>
                  <div data-hour-header {...dragProps} className="relative min-h-6 min-w-[620px] flex-1 cursor-ew-resize select-none">
                    {ticks.map((tick) => (
                      <span
                        key={tick}
                        className="absolute top-1 -translate-x-1/2 text-[10px] text-muted-foreground tabular-nums"
                        style={{ left: `${(tick / 1440) * 100}%` }}
                      >
                        {tickLabel(tick)}
                      </span>
                    ))}
                    {nowMinute !== null ? (
                      <span
                        data-now-label
                        className="pointer-events-none absolute top-0.5 z-[5] -translate-x-1/2 rounded-sm bg-destructive px-1 text-[10px] font-semibold text-background tabular-nums"
                        style={{ left: `${(nowMinute / 1440) * 100}%` }}
                      >
                        {minuteLabel(nowMinute)}
                      </span>
                    ) : null}
                  </div>
                </div>
                {/* Above the blocks, under the sticky name column, and never in the way of a click. */}
                {nowMinute !== null ? (
                  <div aria-hidden="true" className="pointer-events-none absolute inset-y-0 right-0 left-40 z-[5]">
                    <div
                      data-now-line
                      className="absolute inset-y-0 w-px bg-destructive"
                      style={{ left: `${(nowMinute / 1440) * 100}%` }}
                    />
                  </div>
                ) : null}
                {team.rows.map((row) => (
                  <PersonRow
                    key={row.userId}
                    row={row}
                    isYou={row.userId === currentUserId}
                    expanded={expanded.has(row.userId)}
                    ticks={ticks}
                    lineWidth={lineWidth}
                    onToggle={() =>
                      setExpanded((current) => {
                        const next = new Set(current);
                        if (next.has(row.userId)) next.delete(row.userId);
                        else next.add(row.userId);
                        return next;
                      })
                    }
                    onSelect={setSelected}
                  />
                ))}
              </div>
            </div>

            <p aria-live="polite" className="min-h-5 text-xs text-muted-foreground">
              {selected ? (
                <span className="flex flex-wrap items-center gap-2">
                  <strong className="text-foreground">{selected.label || t("unavailable")}</strong>
                  <span className="tabular-nums">
                    {minuteLabel(selected.startMinute)}–{minuteLabel(selected.endMinute)}
                  </span>
                  {selected.running ? <span className="text-primary-strong">{t("running")}</span> : null}
                  {selected.planned ? <span className="text-primary-strong">{t("teamLegend.planned")}</span> : null}
                  {selected.blocked ? <span className="text-destructive">{t("blocked")}</span> : null}
                  {selected.href ? (
                    <a href={selected.href} className="font-medium text-primary underline-offset-2 hover:underline">
                      {t("teamOpen")}
                    </a>
                  ) : null}
                </span>
              ) : (
                t("teamHint")
              )}
            </p>
          </div>

          <div className={mode === "list" ? "flex flex-col gap-3" : "hidden"}>
            <p className="text-xs text-muted-foreground">{t("teamUnscheduledNote")}</p>
            <ol aria-label={t("teamListAria")} className="flex flex-col gap-2">
              {team.rows.map((row) => (
                <PersonPlanList key={row.userId} row={row} isYou={row.userId === currentUserId} timeZone={team.timeZone} />
              ))}
            </ol>
            <p className="text-xs text-muted-foreground">{format.dateTime(new Date(`${team.day}T12:00:00Z`), { dateStyle: "full" })}</p>
          </div>
        </>
      )}
    </div>
  );
}
