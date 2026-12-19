"use client";

import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";
import { updateIssueAction } from "@/app/actions/issues";
import { type CalendarDayEntry, daysBetween, entriesByDay, shiftISODate } from "@/lib/projects/calendar-model";

/** A pending local move: applied to the display until the server data catches up. */
type Shift = { delta: number; from: string };

/** An optimistic shift stops applying once the server entry no longer starts where it did. */
const shiftFor = (entry: CalendarDayEntry, shifts: Record<string, Shift>): number => {
  const shift = shifts[entry.id];
  return shift && shift.from === entry.startDate ? shift.delta : 0;
};

/**
 * Drag-and-drop state for the calendar: optimistic date shifts for moved entries,
 * a set of tray issues already scheduled, and the two server writes. Kept out of
 * CalendarClient to stay under the size ratchet.
 */
export function useCalendarDnd({
  workspaceId,
  windowDays,
  bounds,
  moveFailed,
}: {
  workspaceId: string;
  windowDays: { date: string; entries: CalendarDayEntry[] }[];
  bounds: { from: string; to: string };
  /** Translated "could not move" message. */
  moveFailed: string;
}) {
  const router = useRouter();
  const [shifts, setShifts] = React.useState<Record<string, Shift>>({});
  const [scheduled, setScheduled] = React.useState<Set<string>>(new Set());

  // One row per real entry (a span repeats over its days), so a drag moves the
  // whole entry and the optimistic shift applies to every day it covers.
  const uniqueEntries = React.useMemo(() => {
    const map = new Map<string, CalendarDayEntry>();
    for (const dayEntry of windowDays) for (const entry of dayEntry.entries) if (!map.has(entry.id)) map.set(entry.id, entry);
    return [...map.values()];
  }, [windowDays]);

  const shiftedWindow = React.useMemo(() => {
    const shifted = uniqueEntries.map((entry) => {
      const delta = shiftFor(entry, shifts);
      if (!delta) return entry;
      return {
        ...entry,
        startDate: shiftISODate(entry.startDate, delta),
        endDate: entry.endDate ? shiftISODate(entry.endDate, delta) : undefined,
      };
    });
    const byDay = entriesByDay(shifted, bounds);
    return windowDays.map(({ date }) => ({ date, entries: byDay.get(date) ?? [] }));
  }, [uniqueEntries, shifts, windowDays, bounds]);

  const moveEntry = async (id: string, date: string) => {
    const original = uniqueEntries.find((entry) => entry.id === id);
    const displayed = shiftedWindow.flatMap((entry) => entry.entries).find((entry) => entry.id === id);
    if (!original || !displayed) return;
    const delta = daysBetween(displayed.startDate, date);
    if (delta === 0) return;
    const previous = shifts[id];
    const total = (previous?.delta ?? 0) + delta;
    setShifts((prev) => ({ ...prev, [id]: { delta: total, from: original.startDate } }));

    const patch =
      original.hasStartDate && original.hasDueDate
        ? { startDate: shiftISODate(original.startDate, total), dueDate: shiftISODate(original.endDate ?? original.startDate, total) }
        : original.hasDueDate
          ? { dueDate: shiftISODate(original.endDate ?? original.startDate, total) }
          : { startDate: shiftISODate(original.startDate, total) };
    const revert = () =>
      setShifts((prev) => {
        const next = { ...prev };
        if (previous) next[id] = previous;
        else delete next[id];
        return next;
      });
    try {
      const result = await updateIssueAction({ workspaceId, key: id, ...patch });
      if (!result.ok) {
        revert();
        toast.error(result.error.message);
        return;
      }
      router.refresh();
    } catch {
      revert();
      toast.error(moveFailed);
    }
  };

  const scheduleEntry = async (id: string, date: string) => {
    setScheduled((prev) => new Set(prev).add(id));
    try {
      const result = await updateIssueAction({ workspaceId, key: id, dueDate: date });
      if (!result.ok) {
        setScheduled((prev) => {
          const next = new Set(prev);
          next.delete(id);
          return next;
        });
        toast.error(result.error.message);
        return;
      }
      router.refresh();
    } catch {
      toast.error(moveFailed);
    }
  };

  return { shiftedWindow, moveEntry, scheduleEntry, scheduled };
}
