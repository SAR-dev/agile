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

  // Drop shifts the server data has caught up with (or whose entry left the window). A stale
  // shift used to linger and, once the entry returned to its old date, skew the next move.
  React.useEffect(() => {
    setShifts((prev) => {
      const live = Object.fromEntries(
        Object.entries(prev).filter(([id, shift]) => uniqueEntries.some((entry) => entry.id === id && entry.startDate === shift.from)),
      );
      return Object.keys(live).length === Object.keys(prev).length ? prev : live;
    });
  }, [uniqueEntries]);

  /**
   * Move an entry by the distance between the day it was grabbed on and the day it was
   * dropped on. (Measuring from the span's start made a drag of a mid-span chip jump too far.)
   */
  const moveEntry = async (id: string, grabbedOn: string, date: string) => {
    const original = uniqueEntries.find((entry) => entry.id === id);
    if (!original || original.kind === "meeting") return;
    const delta = daysBetween(grabbedOn, date);
    if (delta === 0) return;
    const previous = shifts[id];
    // Only a shift that still applies to the server data counts; a stale one must not be added to.
    const total = shiftFor(original, shifts) + delta;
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
    // A thrown error used to leave the chip hidden from the tray with nothing scheduled.
    const unschedule = () =>
      setScheduled((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    try {
      const result = await updateIssueAction({ workspaceId, key: id, dueDate: date });
      if (!result.ok) {
        unschedule();
        toast.error(result.error.message);
        return;
      }
      router.refresh();
    } catch {
      unschedule();
      toast.error(moveFailed);
    }
  };

  return { shiftedWindow, moveEntry, scheduleEntry, scheduled };
}
