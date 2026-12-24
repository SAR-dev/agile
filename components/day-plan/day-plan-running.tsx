"use client";

import { Square } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { PlanItemView, SessionView } from "@/lib/day-plan/types";
import { formatDuration, useTick } from "./duration";

type Props = { item: PlanItemView; session: SessionView; busy: boolean; onEnd: () => void };

/** One running timer, shown above the plan so it can be read and ended without finding its row. */
export function DayPlanRunning({ item, session, busy, onEnd }: Props) {
  const t = useTranslations("dayPlan");
  const now = useTick(true);
  // Same 12-hour cap as the row and the server count.
  const seconds = Math.min(Math.max(0, Math.round((now - Date.parse(session.startedAt)) / 1000)), 12 * 60 * 60);

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg bg-primary-subtle px-4 py-3 text-primary-strong">
      <span className="flex items-center gap-2 text-sm">
        <span aria-hidden="true" className="size-2 rounded-full bg-primary" />
        {t("runningNow")}
      </span>
      <span className="min-w-0 flex-1 truncate text-sm font-semibold">{item.source?.target ?? t("unavailable")}</span>
      <span className="text-xl font-semibold tabular-nums" suppressHydrationWarning>
        {formatDuration(seconds)}
      </span>
      <Button type="button" size="sm" disabled={busy} onClick={onEnd}>
        <Square className="size-3.5" /> {t("end")}
      </Button>
    </div>
  );
}
