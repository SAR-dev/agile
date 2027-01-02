"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import type { Availability } from "@/lib/people/availability";
import type { MeetingFormValues } from "./meeting-form";

export type CheckAvailability = (slot: {
  userIds: string[];
  date: string;
  startsAt: string | null;
  durationMinutes: number | null;
}) => Promise<Record<string, Availability>>;

/** "Busy" or "On leave" per selected attendee, looked up again shortly after the time or the people change. */
export function useAttendeeNotes(values: MeetingFormValues, check?: CheckAvailability): Record<string, string> {
  const t = useTranslations("meetings");
  const [found, setFound] = React.useState<Record<string, Availability>>({});
  // The callback is new on every render; only the inputs below should trigger a lookup.
  const checkRef = React.useRef(check);
  checkRef.current = check;
  const enabled = Boolean(check);
  const { date, startsAt, duration, attendeeIds } = values;
  const ids = attendeeIds.join(",");

  React.useEffect(() => {
    if (!enabled || !date || !ids) {
      setFound({});
      return;
    }
    let stale = false;
    const timer = window.setTimeout(() => {
      const minutes = Number(duration);
      checkRef
        .current?.({
          userIds: ids.split(","),
          date,
          startsAt: startsAt ? new Date(startsAt).toISOString() : null,
          durationMinutes: minutes >= 5 && minutes <= 480 ? minutes : null,
        })
        .then((result) => {
          if (!stale) setFound(result);
        })
        // A warning only: a failed lookup must never get in the way of saving.
        .catch(() => undefined);
    }, 300);
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [enabled, date, startsAt, duration, ids]);

  return Object.fromEntries(
    attendeeIds.flatMap((id) => (found[id] ? [[id, t(found[id] === "leave" ? "people.onLeave" : "people.busy")]] : [])),
  );
}
