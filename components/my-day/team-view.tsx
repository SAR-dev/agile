"use client";

import { ChevronLeft, ChevronRight, RefreshCw } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import * as React from "react";
import { teamDayAction } from "@/app/actions/my-day";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import type { TeamBlock, TeamDay, TeamRow } from "@/lib/my-day/team";
import { formatDuration } from "./duration";

/** Lanes drawn per person before the rest folds behind "+N more". */
const LANES = 3;
const LANE_H = 20;
const HOURS = [0, 3, 6, 9, 12, 15, 18, 21, 24];

/** Greedy lane assignment: a block takes the first lane whose last block already ended. */
function lanesOf(blocks: TeamBlock[]): Map<string, number> {
  const laneEnds: number[] = [];
  const out = new Map<string, number>();
  for (const block of blocks) {
    let lane = laneEnds.findIndex((end) => end <= block.startMinute);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(0);
    }
    laneEnds[lane] = Math.max(laneEnds[lane] ?? 0, block.endMinute);
    out.set(block.id, lane);
  }
  return out;
}

/** Issue comments read as issues, page comments as pages. */
function kindFamily(kind: TeamBlock["kind"]): "issue" | "page" | "meeting" {
  if (kind === "meeting") return "meeting";
  return kind === "page" || kind === "page_comment" ? "page" : "issue";
}

const TONE = {
  issue: "bg-primary/85 text-primary-foreground",
  page: "bg-status-progress-bar/85 text-foreground",
  meeting: "border border-border bg-muted text-foreground",
} as const;

function minuteLabel(minute: number): string {
  const hours = Math.floor(minute / 60);
  const minutes = Math.round(minute % 60);
  return `${String(hours).padStart(2, "0")}:${String(minutes).padStart(2, "0")}`;
}

/** One person's 24-hour line: hour grid, blocks in lanes, the now line and the fold control. */
function PersonRow({
  row,
  nowMinute,
  expanded,
  onToggle,
  onSelect,
}: {
  row: TeamRow;
  nowMinute: number | null;
  expanded: boolean;
  onToggle: () => void;
  onSelect: (block: TeamBlock) => void;
}) {
  const t = useTranslations("myDay");
  const lanes = lanesOf(row.blocks);
  const folded = row.blocks.filter((block) => (lanes.get(block.id) ?? 0) >= LANES);
  const shown = expanded ? row.blocks : row.blocks.filter((block) => (lanes.get(block.id) ?? 0) < LANES);
  const laneCount = Math.max(1, ...shown.map((block) => (lanes.get(block.id) ?? 0) + 1));
  return (
    <div data-team-row className="flex border-b border-border last:border-0">
      <div className="sticky left-0 z-10 flex w-40 shrink-0 flex-col justify-center gap-0.5 border-r border-border bg-card px-3 py-2">
        <span className="truncate text-sm font-medium">{row.name}</span>
        <span className="truncate text-xs text-muted-foreground">{row.title ?? t("teamNoTitle")}</span>
        <span className="text-xs text-muted-foreground tabular-nums">{formatDuration(row.seconds)}</span>
      </div>
      <div className="relative min-w-[620px] flex-1" style={{ height: laneCount * LANE_H + 12 }}>
        {HOURS.slice(1, -1).map((hour) => (
          <div
            key={hour}
            aria-hidden="true"
            className="absolute top-0 bottom-0 border-l border-border/50"
            style={{ left: `${(hour / 24) * 100}%` }}
          />
        ))}
        {nowMinute !== null ? (
          <div
            aria-hidden="true"
            className="absolute top-0 bottom-0 w-px bg-destructive"
            style={{ left: `${(nowMinute / 1440) * 100}%` }}
          />
        ) : null}
        {shown.map((block) => {
          const lane = lanes.get(block.id) ?? 0;
          const minutes = Math.max(block.endMinute - block.startMinute, 1);
          const left = (block.startMinute / 1440) * 100;
          const width = (minutes / 1440) * 100;
          return (
            <button
              key={block.id}
              type="button"
              title={`${block.label} · ${minuteLabel(block.startMinute)}–${minuteLabel(block.endMinute)}`}
              aria-label={`${block.label}, ${minuteLabel(block.startMinute)} to ${minuteLabel(block.endMinute)}, ${formatDuration(minutes * 60)}`}
              onMouseEnter={() => onSelect(block)}
              onFocus={() => onSelect(block)}
              onClick={() => onSelect(block)}
              className={`absolute overflow-hidden rounded-sm px-1 text-left text-[10px] leading-4 whitespace-nowrap outline-none focus-visible:ring-2 focus-visible:ring-ring/50 ${TONE[kindFamily(block.kind)]} ${
                block.upcoming ? "border-dashed text-muted-foreground" : ""
              } ${block.running ? "ring-1 ring-primary" : ""}`}
              style={{ left: `${left}%`, width: `${Math.max(width, 0.4)}%`, top: lane * LANE_H + 6, height: LANE_H - 3 }}
            >
              {block.label}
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

/**
 * Team view (phase 3): everyone who uses My day on a 24-hour line for one day,
 * plus the running plan behind it. Hidden items are not drawn or counted, for
 * every viewer including their owner; the 60 s refresh keeps timers current.
 */
export function TeamView({ workspaceId, initial, today }: { workspaceId: string; initial: TeamDay; today: string }) {
  const t = useTranslations("myDay");
  const format = useFormatter();
  const [team, setTeam] = React.useState(initial);
  const [busy, setBusy] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const [expanded, setExpanded] = React.useState<ReadonlySet<string>>(new Set());
  const [selected, setSelected] = React.useState<TeamBlock | null>(null);

  const reload = React.useCallback(
    async (day: string) => {
      setBusy(true);
      setFailed(false);
      try {
        const result = await teamDayAction({ workspaceId, day });
        if (result.ok) setTeam(result.data);
        else setFailed(true);
      } catch {
        setFailed(true);
      } finally {
        setBusy(false);
      }
    },
    [workspaceId],
  );

  React.useEffect(() => {
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void reload(team.day);
    }, 60_000);
    return () => window.clearInterval(timer);
  }, [reload, team.day]);

  const changeDay = (day: string) => {
    const url = new URL(window.location.href);
    url.searchParams.set("day", day);
    window.history.replaceState(null, "", url);
    void reload(day);
  };
  const shift = (days: number) => {
    const date = new Date(`${team.day}T00:00:00Z`);
    date.setUTCDate(date.getUTCDate() + days);
    changeDay(date.toISOString().slice(0, 10));
  };
  const nowMinute = (() => {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: team.timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date());
    const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "0";
    const date = `${get("year")}-${get("month")}-${get("day")}`;
    return date === team.day ? (Number(get("hour")) % 24) * 60 + Number(get("minute")) : null;
  })();

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" size="icon" variant="secondary" aria-label={t("previousDay")} disabled={busy} onClick={() => shift(-1)}>
          <ChevronLeft className="size-4" />
        </Button>
        <Input
          type="date"
          aria-label={t("pickDay")}
          value={team.day}
          className="h-8 w-40"
          onChange={(event) => event.target.value && changeDay(event.target.value)}
        />
        <Button type="button" size="icon" variant="secondary" aria-label={t("nextDay")} disabled={busy} onClick={() => shift(1)}>
          <ChevronRight className="size-4" />
        </Button>
        {team.day !== today ? (
          <Button type="button" size="sm" variant="ghost" onClick={() => changeDay(today)}>
            {t("today")}
          </Button>
        ) : null}
        <Button type="button" size="sm" variant="ghost" aria-label={t("teamRefresh")} disabled={busy} onClick={() => void reload(team.day)}>
          <RefreshCw className={busy ? "size-4 animate-spin" : "size-4"} />
        </Button>
        <p className="text-xs text-muted-foreground">{t("teamTimeZone", { zone: team.timeZone })}</p>
      </div>

      {failed ? (
        <div className="flex items-center gap-2 rounded-lg border border-border bg-card p-3 text-sm">
          {t("teamError")}
          <Button type="button" size="sm" variant="secondary" onClick={() => void reload(team.day)}>
            {t("teamRetry")}
          </Button>
        </div>
      ) : busy && team.rows.length === 0 ? (
        <Skeleton className="h-40 w-full" />
      ) : team.rows.length === 0 ? (
        <EmptyState title={t("teamEmptyTitle")} action={<p className="text-sm text-muted-foreground">{t("teamEmptyBody")}</p>} />
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
            {(["issue", "page", "meeting"] as const).map((kind) => (
              <span key={kind} className="flex items-center gap-1.5">
                <span aria-hidden="true" className={`size-2.5 rounded-sm ${TONE[kind]}`} />
                {t(`teamLegend.${kind}`)}
              </span>
            ))}
            <span className="flex items-center gap-1.5">
              <span aria-hidden="true" className="h-3 w-px bg-destructive" />
              {t("teamLegend.now")}
            </span>
          </div>

          <div className="overflow-x-auto rounded-lg border border-border bg-card">
            <div className="min-w-[820px]">
              <div className="flex border-b border-border">
                <div className="w-40 shrink-0 border-r border-border px-3 py-1 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                  {t("teamPersonColumn")}
                </div>
                <div className="relative min-w-[620px] flex-1">
                  {HOURS.map((hour) => (
                    <span
                      key={hour}
                      className="absolute top-1 -translate-x-1/2 text-[10px] text-muted-foreground tabular-nums"
                      style={{ left: `${(hour / 24) * 100}%` }}
                    >
                      {String(hour).padStart(2, "0")}
                    </span>
                  ))}
                </div>
              </div>
              {team.rows.map((row) => (
                <PersonRow
                  key={row.userId}
                  row={row}
                  nowMinute={nowMinute}
                  expanded={expanded.has(row.userId)}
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
                <strong className="text-foreground">{selected.label}</strong>
                <span className="tabular-nums">
                  {minuteLabel(selected.startMinute)}–{minuteLabel(selected.endMinute)} ·{" "}
                  {formatDuration((selected.endMinute - selected.startMinute) * 60)}
                </span>
                {selected.running ? <span className="text-primary-strong">{t("running")}</span> : null}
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

          <ol aria-label={t("teamListAria")} className="flex flex-col gap-2">
            {team.rows.map((row) => (
              <li key={row.userId} className="rounded-lg border border-border bg-card">
                <div className="flex items-center gap-2 border-b border-border px-3 py-1.5">
                  <span className="text-sm font-medium">{row.name}</span>
                  <span className="text-xs text-muted-foreground">{row.title ?? t("teamNoTitle")}</span>
                  <span className="ml-auto text-xs text-muted-foreground tabular-nums">{formatDuration(row.seconds)}</span>
                </div>
                {row.plan.length === 0 ? (
                  <p className="px-3 py-2 text-sm text-muted-foreground">{t("teamNoPlan")}</p>
                ) : (
                  <ul className="flex flex-col divide-y divide-border/60">
                    {row.plan.map((item) => {
                      const running = item.sessions.find((session) => !session.endedAt);
                      return (
                        <li key={item.id} className="flex items-center gap-2 px-3 py-1 text-sm">
                          {running ? <span className="text-primary-strong">{t("running")}</span> : null}
                          <span className="min-w-0 flex-1 truncate">
                            {item.source ? (
                              <a href={item.source.href} className="hover:underline">
                                {item.source.target}
                              </a>
                            ) : (
                              <span className="text-muted-foreground">{t("unavailable")}</span>
                            )}
                          </span>
                          <span className="text-xs text-muted-foreground tabular-nums">{formatDuration(item.seconds)}</span>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            ))}
          </ol>
          <p className="text-xs text-muted-foreground">{format.dateTime(new Date(`${team.day}T12:00:00Z`), { dateStyle: "full" })}</p>
        </>
      )}
    </div>
  );
}
