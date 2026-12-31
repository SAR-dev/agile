"use client";

import { ArrowRight, ChevronLeft, ChevronRight, Info } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { TeamDay } from "@/lib/day-plan/team";
import type { DailyReport, RangeReport } from "@/lib/day-plan/types";
import type { DayPlanView } from "@/lib/day-plan/view";
import { DayPlanAdd } from "./day-plan-add";
import { DayPlanItemRow } from "./day-plan-item-row";
import { DayPlanNoticeDialog } from "./day-plan-notice-dialog";
import { DayPlanRange } from "./day-plan-range";
import { DayPlanReport } from "./day-plan-report";
import { DayPlanRunning } from "./day-plan-running";
import { TeamView } from "./team-view";
import { useDayPlan } from "./use-day-plan";

/** Shifts a YYYY-MM-DD day string. */
function shiftDay(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Keeps the address bar shareable without a server round-trip (the data comes from actions). */
function writeParam(name: "day" | "view", value: string) {
  const url = new URL(window.location.href);
  url.searchParams.set(name, value);
  window.history.replaceState(null, "", url);
}

/**
 * Day plan: the day's plan (with meetings and timers), the add box, carryover,
 * your own range history and the team's day. My day and Team share the selected
 * day. Every action round-trips through the server and
 * the page re-reads the day from the same service the range view uses.
 */
export function DayPlanClient({
  workspaceId,
  workspaceSlug,
  initial,
  today,
  noticeSeen,
  initialRange,
  currentUserId,
  initialView = "mine",
  initialTeam,
}: {
  workspaceId: string;
  workspaceSlug: string;
  initial: DailyReport;
  today: string;
  noticeSeen: boolean;
  initialRange: RangeReport;
  currentUserId: string;
  initialView?: DayPlanView;
  /** Only read by the server when the page opens on the Team tab. */
  initialTeam?: TeamDay;
}) {
  const t = useTranslations("dayPlan");
  const router = useRouter();
  // The first-use notice is acknowledged once; after confirming, the page works as usual.
  const [noticeOpen, setNoticeOpen] = React.useState(!noticeSeen);
  const { report, busy, reload, actions } = useDayPlan(workspaceId, initial);

  const [view, setView] = React.useState<DayPlanView>(initialView);
  const [day, setDay] = React.useState(initial.day);
  // The team view mounts on first use, then stays so it keeps its place.
  const [teamOpened, setTeamOpened] = React.useState(initialView === "team");

  const changeDay = (next: string) => {
    setDay(next);
    writeParam("day", next);
    // The team view reads the day itself; your own is read when its tab shows.
    if (view !== "team") void reload(next);
  };

  const changeView = (value: string) => {
    const next = value as DayPlanView;
    setView(next);
    writeParam("view", next);
    if (next === "team") setTeamOpened(true);
    else if (report.day !== day) void reload(day);
  };

  const isToday = report.day === today;
  // Order is per picked date, so an item here only by its planned time cannot be moved from this day.
  const planned = report.items.filter((item) => !item.carried && item.day === report.day);

  return (
    <Tabs value={view} onValueChange={changeView} className="flex flex-col gap-4">
      <DayPlanNoticeDialog
        // Looking at the team adds nothing of yours, so it needs no confirmation.
        open={noticeOpen && view !== "team"}
        onConfirmed={() => setNoticeOpen(false)}
        // Declining leaves Day plan: nothing here may be used unconfirmed.
        onCancel={() => router.push(`/w/${workspaceSlug}`)}
      />
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <TabsList aria-label={t("title")}>
          <TabsTrigger value="mine">{t("tabs.day")}</TabsTrigger>
          <TabsTrigger value="team">{t("tabs.team")}</TabsTrigger>
          <TabsTrigger value="reports">{t("tabs.reports")}</TabsTrigger>
        </TabsList>
        <Popover>
          <PopoverTrigger className="ml-auto flex items-center gap-1.5 rounded-sm text-xs text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/40">
            {t("visibility.short")}
            <Info aria-hidden="true" className="size-3.5" />
          </PopoverTrigger>
          <PopoverContent align="end" className="p-3 text-sm">
            <p className="font-medium">{t("visibility.title")}</p>
            <p className="mt-1 text-muted-foreground">{t("visibility.body")}</p>
          </PopoverContent>
        </Popover>
      </div>

      {/* Stays mounted so a range that was already run survives a tab switch. */}
      <TabsContent value="reports" forceMount className="data-[state=inactive]:hidden">
        <DayPlanRange workspaceId={workspaceId} initial={initialRange} />
      </TabsContent>

      {teamOpened ? (
        <TabsContent value="team" forceMount className="data-[state=inactive]:hidden">
          <TeamView
            workspaceId={workspaceId}
            initial={initialTeam}
            day={day}
            today={today}
            currentUserId={currentUserId}
            active={view === "team"}
            onDayChange={changeDay}
          />
        </TabsContent>
      ) : null}

      <TabsContent value="mine" className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="icon"
            variant="secondary"
            aria-label={t("previousDay")}
            disabled={Boolean(busy)}
            onClick={() => changeDay(shiftDay(report.day, -1))}
          >
            <ChevronLeft className="size-4" />
          </Button>
          <Input
            type="date"
            aria-label={t("pickDay")}
            value={report.day}
            onChange={(event) => event.target.value && changeDay(event.target.value)}
            className="h-8 w-40"
          />
          <Button
            type="button"
            size="icon"
            variant="secondary"
            aria-label={t("nextDay")}
            disabled={Boolean(busy)}
            onClick={() => changeDay(shiftDay(report.day, 1))}
          >
            <ChevronRight className="size-4" />
          </Button>
          {!isToday ? (
            <Button type="button" size="sm" variant="ghost" onClick={() => changeDay(today)}>
              {t("today")}
            </Button>
          ) : null}
          {busy ? (
            <span className="flex items-center gap-2 text-xs text-muted-foreground">
              <Spinner className="size-3" /> {t("working")}
            </span>
          ) : null}
        </div>

        {report.items.map((item) => {
          const session = item.sessions.find((entry) => !entry.endedAt);
          return session ? (
            <DayPlanRunning
              key={item.id}
              item={item}
              session={session}
              timeZone={report.timeZone}
              busy={Boolean(busy)}
              onEnd={() => void actions.end(session.id)}
            />
          ) : null;
        })}

        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_320px]">
          <div className="flex flex-col gap-3">
            <DayPlanAdd
              workspaceId={workspaceId}
              workspaceSlug={workspaceSlug}
              day={report.day}
              busy={Boolean(busy)}
              onAdd={(type, id, hidden) => void actions.add(type, id, hidden)}
              onAddText={(text, hidden) => void actions.addText(text, hidden)}
            />
            {isToday && report.carryover.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
                <ArrowRight aria-hidden="true" className="size-4" />
                <span className="flex-1">{t("carryover.title", { count: report.carryover.length })}</span>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  disabled={Boolean(busy) || !report.carryoverFrom}
                  onClick={() => report.carryoverFrom && void actions.carry(report.carryoverFrom, report.day)}
                >
                  {t("carryover.move")}
                </Button>
              </div>
            ) : null}
            {report.items.length === 0 ? (
              <EmptyState title={t("empty.title")} action={<p className="text-sm text-muted-foreground">{t("empty.body")}</p>} />
            ) : (
              <ul aria-label={t("planAria")} className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card">
                {report.items.map((item) => {
                  // Only the day's own items have an order; carried-over work is listed after them.
                  const index = planned.findIndex((entry) => entry.id === item.id);
                  const id = (at: number) => planned[at]?.id ?? null;
                  return (
                    <DayPlanItemRow
                      key={item.id}
                      item={item}
                      timeZone={report.timeZone}
                      actions={{
                        first: index <= 0,
                        last: index === -1 || index === planned.length - 1,
                        busy: Boolean(busy),
                        canStart: isToday && !item.carried,
                        onStart: () => void actions.start(item.id),
                        onEnd: (sessionId) => void actions.end(sessionId),
                        onDone: (done) => void actions.status(item.id, done ? "done" : "planned"),
                        onHide: (hidden) => void actions.hide(item.id, hidden),
                        onRemove: () => void actions.remove(item.id),
                        onMoveUp: () => void actions.move(item.id, id(index - 2), id(index - 1)),
                        onMoveDown: () => void actions.move(item.id, id(index + 1), id(index + 2)),
                        onNote: (note) => void actions.note(item.id, note),
                        onEditSession: (sessionId, patch) => void actions.editSession(sessionId, patch),
                        onDeleteSession: (sessionId) => void actions.deleteSession(sessionId),
                        onPlanned: (patch) => void actions.plan(item.id, patch),
                        onBlock: (patch) => void actions.block(item.id, patch),
                      }}
                    />
                  );
                })}
              </ul>
            )}
          </div>
          <DayPlanReport report={report} busy={Boolean(busy)} onHideMeeting={(id, hidden) => void actions.hideMeeting(id, hidden)} />
        </div>
      </TabsContent>
    </Tabs>
  );
}
