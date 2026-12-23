"use client";

import { ArrowRight, ChevronLeft, ChevronRight, Info } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import type { DailyReport, RangeReport } from "@/lib/my-day/types";
import { MyDayAdd } from "./my-day-add";
import { MyDayItemRow } from "./my-day-item-row";
import { MyDayNoticeDialog } from "./my-day-notice-dialog";
import { MyDayRange } from "./my-day-range";
import { MyDayReport } from "./my-day-report";
import { useMyDay } from "./use-my-day";

/** Shifts a YYYY-MM-DD day string. */
function shiftDay(day: string, days: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/**
 * My day: the day's plan (with meetings and timers), the add box, carryover,
 * and the day's report with CSV. Every demo action round-trips through the
 * server and the page re-reads the day from the same service as the report.
 */
export function MyDayClient({
  workspaceId,
  workspaceSlug,
  initial,
  today,
  noticeSeen,
  people,
  initialRange,
}: {
  workspaceId: string;
  workspaceSlug: string;
  initial: DailyReport;
  today: string;
  noticeSeen: boolean;
  people: { userId: string; name: string; title: string | null }[];
  initialRange: RangeReport;
}) {
  const t = useTranslations("myDay");
  const router = useRouter();
  // The first-use notice is acknowledged once; after confirming, the page works as usual.
  const [noticeOpen, setNoticeOpen] = React.useState(!noticeSeen);
  const { report, busy, reload, actions } = useMyDay(workspaceId, initial);

  const changeDay = (day: string) => {
    // Keep the address bar shareable without a server round-trip (the data comes from the action).
    const url = new URL(window.location.href);
    url.searchParams.set("day", day);
    window.history.replaceState(null, "", url);
    void reload(day);
  };

  const isToday = report.day === today;
  const planned = report.items.filter((item) => !item.carried);

  return (
    <div className="flex flex-col gap-4">
      <MyDayNoticeDialog
        open={noticeOpen}
        onConfirmed={() => setNoticeOpen(false)}
        // Declining leaves My day: nothing here may be used unconfirmed.
        onCancel={() => router.push(`/w/${workspaceSlug}`)}
      />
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

      <Alert>
        <Info aria-hidden="true" />
        <AlertTitle>{t("visibility.title")}</AlertTitle>
        <AlertDescription>{t("visibility.body")}</AlertDescription>
      </Alert>

      {isToday && report.carryover.length > 0 ? (
        <Alert>
          <ArrowRight aria-hidden="true" />
          <AlertTitle>{t("carryover.title", { count: report.carryover.length })}</AlertTitle>
          <AlertDescription className="flex flex-col gap-2">
            <span>{t("carryover.body")}</span>
            <Button
              type="button"
              size="sm"
              className="w-fit"
              disabled={Boolean(busy)}
              onClick={() => void actions.carry(shiftDay(report.day, -1), report.day)}
            >
              {t("carryover.move")}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex flex-col gap-3">
          <MyDayAdd
            workspaceId={workspaceId}
            workspaceSlug={workspaceSlug}
            busy={Boolean(busy)}
            onAdd={(type, id, hidden) => void actions.add(type, id, hidden)}
          />
          {report.items.length === 0 ? (
            <EmptyState title={t("empty.title")} action={<p className="text-sm text-muted-foreground">{t("empty.body")}</p>} />
          ) : (
            <ul aria-label={t("planAria")} className="flex flex-col divide-y divide-border rounded-lg border border-border bg-card">
              {report.items.map((item) => {
                // Only the day's own items have an order; carried-over work is listed after them.
                const index = planned.findIndex((entry) => entry.id === item.id);
                const id = (at: number) => planned[at]?.id ?? null;
                return (
                  <MyDayItemRow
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
                      onEditSession: (sessionId, startedAt, endedAt) => void actions.editSession(sessionId, startedAt, endedAt),
                      onDeleteSession: (sessionId) => void actions.deleteSession(sessionId),
                    }}
                  />
                );
              })}
            </ul>
          )}
        </div>
        <MyDayReport report={report} busy={Boolean(busy)} onHideMeeting={(id, hidden) => void actions.hideMeeting(id, hidden)} />
      </div>
      <MyDayRange workspaceId={workspaceId} people={people} initial={initialRange} />
    </div>
  );
}
