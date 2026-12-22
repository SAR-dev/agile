"use client";

import { CalendarClock, Play, Square } from "lucide-react";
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
  const myDay = useMyDaySource(workspaceId, sourceType, sourceId);
  return (
    <>
      <DropdownMenuItem disabled={myDay.busy} onSelect={() => void myDay.addToMyDay()}>
        <CalendarClock className="size-4" /> {t("addToMyDay")}
      </DropdownMenuItem>
      {myDay.running ? (
        <DropdownMenuItem disabled={myDay.busy} onSelect={() => void myDay.end()}>
          <Square className="size-4" /> {t("endWorking")}
        </DropdownMenuItem>
      ) : (
        <DropdownMenuItem disabled={myDay.busy} onSelect={() => void myDay.start()}>
          <Play className="size-4" /> {t("startWorking")}
        </DropdownMenuItem>
      )}
    </>
  );
}
