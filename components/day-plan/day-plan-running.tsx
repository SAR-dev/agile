"use client";

import { Square } from "lucide-react";
import { useFormatter, useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { PlanItemView, SessionView } from "@/lib/day-plan/types";

type Props = { item: PlanItemView; session: SessionView; timeZone: string; busy: boolean; onEnd: () => void };

/** One running timer, shown above the plan so it can be read and stopped without finding its row. */
export function DayPlanRunning({ item, session, timeZone, busy, onEnd }: Props) {
  const t = useTranslations("dayPlan");
  const format = useFormatter();
  const since = format.dateTime(new Date(session.startedAt), { hour: "2-digit", minute: "2-digit", timeZone });

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg bg-primary-subtle px-4 py-3 text-primary-strong">
      <span className="flex items-center gap-2 text-sm">
        <span aria-hidden="true" className="size-2 rounded-full bg-primary" />
        {t("runningNow")}
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{item.source?.target ?? t("unavailable")}</span>
      <span className="text-sm tabular-nums">{t("since", { time: since })}</span>
      <Button type="button" size="sm" disabled={busy} onClick={onEnd}>
        <Square className="size-3.5" /> {t("stop")}
      </Button>
    </div>
  );
}
