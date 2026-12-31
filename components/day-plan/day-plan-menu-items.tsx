"use client";

import { CalendarClock, EyeOff, Play, Square } from "lucide-react";
import { useTranslations } from "next-intl";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import type { PlanSourceTypeInput } from "@/lib/day-plan/schemas";
import { useDayPlanSource } from "./use-day-plan-source";

/** The Day plan entries of a source's "more actions" menu: add to the day, start or end the timer. */
export function DayPlanMenuItems({
  workspaceId,
  sourceType,
  sourceId,
}: {
  workspaceId: string;
  sourceType: Exclude<PlanSourceTypeInput, "meeting" | "text">;
  sourceId: string;
}) {
  const t = useTranslations("dayPlan");
  const dayPlan = useDayPlanSource(workspaceId, sourceType, sourceId, { trackRunning: true });
  return (
    <>
      <DropdownMenuItem disabled={dayPlan.busy} onSelect={() => void dayPlan.addToDayPlan()}>
        <CalendarClock className="size-4" /> {t("addToDayPlan")}
      </DropdownMenuItem>
      <DropdownMenuItem disabled={dayPlan.busy} onSelect={() => void dayPlan.addToDayPlan(true)}>
        <EyeOff className="size-4" /> {t("addToDayPlanHidden")}
      </DropdownMenuItem>
      {dayPlan.running ? (
        <DropdownMenuItem disabled={dayPlan.busy} onSelect={() => void dayPlan.end()}>
          <Square className="size-4" /> {t("endWorking")}
        </DropdownMenuItem>
      ) : (
        <>
          <DropdownMenuItem disabled={dayPlan.busy} onSelect={() => void dayPlan.start()}>
            <Play className="size-4" /> {t("startWorking")}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={dayPlan.busy} onSelect={() => void dayPlan.start(true)}>
            <EyeOff className="size-4" /> {t("startWorkingHidden")}
          </DropdownMenuItem>
        </>
      )}
    </>
  );
}
