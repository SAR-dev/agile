"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import {
  addMyDayItemAction,
  carryOverMyDayAction,
  deleteMyDaySessionAction,
  editMyDaySessionAction,
  endMyDaySessionAction,
  hideMyDayItemAction,
  hideMyDayMeetingAction,
  moveMyDayItemAction,
  myDayReportAction,
  removeMyDayItemAction,
  startMyDaySessionAction,
  updateMyDayItemAction,
} from "@/app/actions/my-day";
import type { DailyReport } from "@/lib/my-day/types";

type Busy = { key: string; label: string } | null;

/**
 * State and mutations for the My day page. Every mutation refreshes the day from
 * the server, so totals and reports always come from the same read as the list.
 */
export function useMyDay(workspaceId: string, initial: DailyReport) {
  const t = useTranslations("myDay");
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
        const result = await myDayReportAction({ workspaceId, day: day.current });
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

  const start = (itemId: string) => run(`start:${itemId}`, "start", () => startMyDaySessionAction({ workspaceId, itemId }));
  const end = (sessionId: string) => run(`end:${sessionId}`, "end", () => endMyDaySessionAction({ workspaceId, sessionId }));
  const hide = (itemId: string, hidden: boolean) =>
    run(`hide:${itemId}`, "hide", () => hideMyDayItemAction({ workspaceId, itemId, hidden }));
  const remove = (itemId: string) => run(`remove:${itemId}`, "remove", () => removeMyDayItemAction({ workspaceId, itemId }));
  const move = (itemId: string, afterId: string | null, beforeId: string | null) =>
    run(`move:${itemId}`, "move", () => moveMyDayItemAction({ workspaceId, itemId, afterId, beforeId }));
  const note = (itemId: string, value: string | null) =>
    run(`note:${itemId}`, "note", () => updateMyDayItemAction({ workspaceId, itemId, note: value }));
  const editSession = (sessionId: string, startedAt: Date, endedAt: Date | null) =>
    run(`edit:${sessionId}`, "edit", () => editMyDaySessionAction({ workspaceId, sessionId, startedAt, endedAt }));
  const deleteSession = (sessionId: string) =>
    run(`delete:${sessionId}`, "delete", () => deleteMyDaySessionAction({ workspaceId, sessionId }));
  const carry = (fromDay: string, toDay: string) => run("carry", "carry", () => carryOverMyDayAction({ workspaceId, fromDay, toDay }));
  const status = (itemId: string, value: "planned" | "done") =>
    run(`status:${itemId}`, "status", () => updateMyDayItemAction({ workspaceId, itemId, status: value }));
  const hideMeeting = (meetingId: string, hidden: boolean) =>
    run(`meeting:${meetingId}`, "meeting", () => hideMyDayMeetingAction({ workspaceId, meetingId, day: day.current, hidden }));
  const add = (sourceType: string, sourceId: string, hidden: boolean) =>
    run(`add:${sourceId}`, "add", () =>
      addMyDayItemAction({ workspaceId, day: day.current, sourceType: sourceType as never, sourceId, hidden }),
    );

  return {
    report,
    busy,
    reload,
    setReport,
    actions: { start, end, hide, remove, move, note, editSession, deleteSession, carry, add, status, hideMeeting },
  };
}
