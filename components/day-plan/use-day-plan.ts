"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import {
  addDayPlanItemAction,
  addDayPlanTextItemAction,
  carryOverDayPlanAction,
  dayPlanReportAction,
  deleteDayPlanSessionAction,
  editDayPlanSessionAction,
  endDayPlanSessionAction,
  hideDayPlanItemAction,
  hideDayPlanMeetingAction,
  moveDayPlanItemAction,
  removeDayPlanItemAction,
  startDayPlanSessionAction,
  updateDayPlanItemAction,
} from "@/app/actions/day-plan";
import type { BlockerPatch, DailyReport, PlannedPatch, SessionEditPatch } from "@/lib/day-plan/types";

type Busy = { key: string; label: string } | null;

/**
 * State and mutations for the Day plan page. Every mutation refreshes the day from
 * the server, so the list and the meetings always come from the same read.
 */
export function useDayPlan(workspaceId: string, initial: DailyReport) {
  const t = useTranslations("dayPlan");
  const [report, setReport] = React.useState(initial);
  const [busy, setBusy] = React.useState<Busy>(null);

  // The day last asked for, and a sequence number so a slow answer never replaces a newer one.
  const day = React.useRef(initial.day);
  const latest = React.useRef(0);

  const reload = React.useCallback(
    async (next?: string) => {
      if (next) day.current = next;
      const request = ++latest.current;
      try {
        const result = await dayPlanReportAction({ workspaceId, day: day.current });
        if (request !== latest.current) return;
        if (result.ok) setReport(result.data);
        else toast.error(result.error.message);
      } catch {
        if (request === latest.current) toast.error(t("saveFailed"));
      }
    },
    [workspaceId, t],
  );

  const run = async (key: string, label: string, action: () => Promise<{ ok: boolean; error?: { message: string } }>) => {
    setBusy({ key, label });
    try {
      const result = await action();
      if (!result.ok) toast.error(result.error?.message ?? label);
      await reload();
      return result.ok;
    } catch {
      toast.error(t("saveFailed"));
      return false;
    } finally {
      setBusy(null);
    }
  };

  const start = (itemId: string) => run(`start:${itemId}`, "start", () => startDayPlanSessionAction({ workspaceId, itemId }));
  const end = (sessionId: string) => run(`end:${sessionId}`, "end", () => endDayPlanSessionAction({ workspaceId, sessionId }));
  const hide = (itemId: string, hidden: boolean) =>
    run(`hide:${itemId}`, "hide", () => hideDayPlanItemAction({ workspaceId, itemId, hidden }));
  const remove = (itemId: string) => run(`remove:${itemId}`, "remove", () => removeDayPlanItemAction({ workspaceId, itemId }));
  const move = (itemId: string, afterId: string | null, beforeId: string | null) =>
    run(`move:${itemId}`, "move", () => moveDayPlanItemAction({ workspaceId, itemId, afterId, beforeId }));
  const note = (itemId: string, value: string | null) =>
    run(`note:${itemId}`, "note", () => updateDayPlanItemAction({ workspaceId, itemId, note: value }));
  // Only the fields in the patch are sent, so an unchanged stored time stays exact on the server.
  const editSession = (sessionId: string, patch: SessionEditPatch) =>
    run(`edit:${sessionId}`, "edit", () => editDayPlanSessionAction({ workspaceId, sessionId, ...patch }));
  const plan = (itemId: string, patch: PlannedPatch) =>
    run(`planned:${itemId}`, "planned", () => updateDayPlanItemAction({ workspaceId, itemId, ...patch }));
  const block = (itemId: string, patch: BlockerPatch) =>
    run(`blocked:${itemId}`, "blocked", () => updateDayPlanItemAction({ workspaceId, itemId, ...patch }));
  const deleteSession = (sessionId: string) =>
    run(`delete:${sessionId}`, "delete", () => deleteDayPlanSessionAction({ workspaceId, sessionId }));
  const carry = (fromDay: string, toDay: string) => run("carry", "carry", () => carryOverDayPlanAction({ workspaceId, fromDay, toDay }));
  const status = (itemId: string, value: "planned" | "done") =>
    run(`status:${itemId}`, "status", () => updateDayPlanItemAction({ workspaceId, itemId, status: value }));
  const hideMeeting = (meetingId: string, hidden: boolean) =>
    run(`meeting:${meetingId}`, "meeting", () => hideDayPlanMeetingAction({ workspaceId, meetingId, day: day.current, hidden }));
  const add = (sourceType: string, sourceId: string, hidden: boolean) =>
    run(`add:${sourceId}`, "add", () =>
      addDayPlanItemAction({ workspaceId, day: day.current, sourceType: sourceType as never, sourceId, hidden }),
    );
  const addText = (text: string, hidden: boolean) =>
    run(`addText:${text}`, "addText", () => addDayPlanTextItemAction({ workspaceId, day: day.current, text, hidden }));

  return {
    report,
    busy,
    reload,
    setReport,
    actions: { start, end, hide, remove, move, note, editSession, deleteSession, carry, add, status, hideMeeting, plan, block, addText },
  };
}
