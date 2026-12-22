"use client";

import { CalendarClock, EyeOff, Play, Square } from "lucide-react";
import { useTranslations } from "next-intl";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import type { PlanSourceTypeInput } from "@/lib/my-day/schemas";
import { useMyDaySource } from "./use-my-day-source";

/** The My day entries of a source's "more actions" menu: add to the day, start or end the timer. */
export function MyDayMenuItems({
  workspaceId,
  sourceType,
  sourceId,
}: {
  workspaceId: string;
  sourceType: Exclude<PlanSourceTypeInput, "meeting">;
  sourceId: string;
}) {
  const t = useTranslations("myDay");
  const myDay = useMyDaySource(workspaceId, sourceType, sourceId, { trackRunning: true });
  return (
    <>
      <DropdownMenuItem disabled={myDay.busy} onSelect={() => void myDay.addToMyDay()}>
        <CalendarClock className="size-4" /> {t("addToMyDay")}
      </DropdownMenuItem>
      <DropdownMenuItem disabled={myDay.busy} onSelect={() => void myDay.addToMyDay(true)}>
        <EyeOff className="size-4" /> {t("addToMyDayHidden")}
      </DropdownMenuItem>
      {myDay.running ? (
        <DropdownMenuItem disabled={myDay.busy} onSelect={() => void myDay.end()}>
          <Square className="size-4" /> {t("endWorking")}
        </DropdownMenuItem>
      ) : (
        <>
          <DropdownMenuItem disabled={myDay.busy} onSelect={() => void myDay.start()}>
            <Play className="size-4" /> {t("startWorking")}
          </DropdownMenuItem>
          <DropdownMenuItem disabled={myDay.busy} onSelect={() => void myDay.start(true)}>
            <EyeOff className="size-4" /> {t("startWorkingHidden")}
          </DropdownMenuItem>
        </>
      )}
    </>
  );
}
