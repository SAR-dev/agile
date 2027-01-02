"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { todayISO, tomorrowISO } from "@/lib/format/date";
import type { RecurrenceFrequency } from "@/lib/meetings/recurrence";
import type { MeetingDetailView, MeetingKind } from "@/lib/meetings/types";
import type { AttendeeOption } from "./meeting-attendees-card";
import { MeetingFormSections, MeetingWhenFields, SELECT_CLASS } from "./meeting-form-fields";
import { useBeforeUnload } from "./meeting-hooks";
import type { PlaceOption } from "./meeting-place-field";
import { MeetingRepeatFields, MeetingScopeFields } from "./meeting-repeat-fields";
import { type CheckAvailability, useAttendeeNotes } from "./use-attendee-notes";

/** Everything the form edits, as the strings the inputs hold. */
export type MeetingFormValues = {
  title: string;
  /** Calendar day, `YYYY-MM-DD`. */
  date: string;
  /** `datetime-local` value in local time, or "" for an all-day meeting. */
  startsAt: string;
  /** Minutes as typed, or "". */
  duration: string;
  kind: MeetingKind;
  location: string;
  /** A listed place id, or "" for none (then `location` is free text). */
  placeId: string;
  videoUrl: string;
  /** Agenda space; only used when creating (the agenda page already exists on edit). */
  spaceKey: string;
  /** Optional project tag key, or "" for none. */
  projectKey: string;
  attendeeIds: string[];
  /** How a new meeting repeats, or "" for once. */
  repeat: RecurrenceFrequency | "";
  repeatEnds: "count" | "until";
  repeatCount: string;
  repeatUntil: string;
  /** On an occurrence of a series: how far an edit reaches. */
  seriesScope: "this" | "following";
};

const NO_REPEAT = { repeat: "", repeatEnds: "count", repeatCount: "10", repeatUntil: "", seriesScope: "this" } as const;

const pad = (n: number) => String(n).padStart(2, "0");

/** `YYYY-MM-DDTHH:mm` in the browser's zone, the value a `datetime-local` input holds. */
export function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * A blank form for a new meeting: today, no start time, and the creator preselected
 * as an attendee so the meeting shows up in their own Day plan. A server-rendered
 * page passes `today` (in the user's zone) so the first paint and hydration agree.
 */
export function emptyMeetingFormValues(spaceKey: string, today: string = todayISO(), projectKey = "", creatorId = ""): MeetingFormValues {
  return {
    title: "",
    date: today,
    startsAt: "",
    duration: "",
    kind: "other",
    location: "",
    placeId: "",
    videoUrl: "",
    spaceKey,
    projectKey,
    attendeeIds: creatorId ? [creatorId] : [],
    ...NO_REPEAT,
  };
}

/** The form's starting values for an existing meeting. */
export function meetingFormValues(meeting: MeetingDetailView): MeetingFormValues {
  return {
    title: meeting.title,
    date: meeting.meetingDate,
    startsAt: toLocalInput(meeting.startsAt),
    duration: meeting.durationMinutes ? String(meeting.durationMinutes) : "",
    kind: meeting.kind,
    location: meeting.location ?? "",
    placeId: meeting.place?.id ?? "",
    videoUrl: meeting.videoUrl ?? "",
    spaceKey: "",
    projectKey: meeting.projectKey ?? "",
    attendeeIds: meeting.attendees.map((person) => person.id),
    ...NO_REPEAT,
  };
}

/** The fields that create and update share, in the shape both server actions accept. */
export function meetingFieldsPayload(values: MeetingFormValues) {
  return {
    title: values.title.trim(),
    meetingDate: values.date || undefined,
    startsAt: values.startsAt ? new Date(values.startsAt).toISOString() : null,
    durationMinutes: values.duration ? Number(values.duration) : null,
    location: values.placeId ? null : values.location.trim() || null,
    placeId: values.placeId || null,
    videoUrl: values.videoUrl.trim() || null,
    kind: values.kind,
    attendeeIds: values.attendeeIds,
    projectKey: values.projectKey || null,
  };
}

/** The `repeat` a create sends; undefined for a single meeting. */
export function repeatPayload(values: MeetingFormValues) {
  if (!values.repeat) return undefined;
  return {
    frequency: values.repeat,
    ...(values.repeatEnds === "count" ? { count: Number(values.repeatCount) } : { until: values.repeatUntil }),
  };
}

function isDirty(current: MeetingFormValues, initial: MeetingFormValues): boolean {
  const sameAttendees =
    current.attendeeIds.length === initial.attendeeIds.length && current.attendeeIds.every((id) => initial.attendeeIds.includes(id));
  return (
    current.title !== initial.title ||
    current.date !== initial.date ||
    current.startsAt !== initial.startsAt ||
    current.duration !== initial.duration ||
    current.kind !== initial.kind ||
    current.location !== initial.location ||
    current.placeId !== initial.placeId ||
    current.videoUrl !== initial.videoUrl ||
    current.spaceKey !== initial.spaceKey ||
    current.projectKey !== initial.projectKey ||
    current.repeat !== initial.repeat ||
    !sameAttendees
  );
}

type Props = {
  /** Prefix for the input ids, so a page can tell two forms apart (`meeting`, `meeting-edit`). */
  idPrefix: string;
  mode: "create" | "edit";
  /** Read on every render: unsaved edits are measured against it, so a refreshed meeting resets the warning. */
  initial: MeetingFormValues;
  members: AttendeeOption[];
  /** Spaces for the agenda page; create mode only. */
  spaces?: { key: string; name: string }[];
  /** Projects the viewer can tag the meeting with (the current tag is added if it is missing). */
  projects?: { key: string; name: string }[];
  /** Places that can be picked (the meeting's current one included). */
  places?: PlaceOption[];
  /** The meeting holds a place the viewer may not move: time and place are read-only. */
  bookingLocked?: boolean;
  /** A new meeting may be made repeating (not a "Create next" follow-up). */
  repeatable?: boolean;
  /** Looks up who is busy or away at the chosen time; no notes without it. */
  checkAvailability?: CheckAvailability;
  /** The edited meeting is an occurrence of a series. */
  recurring?: boolean;
  busy: boolean;
  submitLabel: string;
  onSubmit: (values: MeetingFormValues) => void | Promise<void>;
  /** Where Cancel goes (a plain link). With unsaved edits it asks before leaving. */
  cancelHref?: string;
  /** Ask before leaving the page while there are unsaved edits: the browser prompt on reload or close, and a confirmation on Cancel. */
  warnUnsaved?: boolean;
};

/**
 * One meeting form for creating and editing: title and "When" up front, everything
 * else in collapsible groups. Fields pair up from the form's own width (a container
 * query), so they stack inside a dialog or on a phone.
 */
export function MeetingForm({
  idPrefix,
  mode,
  initial,
  members,
  spaces = [],
  projects = [],
  places = [],
  bookingLocked = false,
  repeatable = false,
  recurring = false,
  checkAvailability,
  busy,
  submitLabel,
  onSubmit,
  cancelHref,
  warnUnsaved = false,
}: Props) {
  const t = useTranslations("meetings");
  const tc = useTranslations("common");
  const [values, setValues] = React.useState<MeetingFormValues>(initial);
  const id = (field: string) => `${idPrefix}-${field}`;

  const guarded = warnUnsaved && isDirty(values, initial);
  useBeforeUnload(guarded);
  const [discardOpen, setDiscardOpen] = React.useState(false);

  const attendeeNotes = useAttendeeNotes(values, checkAvailability);

  const patch = (next: Partial<MeetingFormValues>) => setValues((current) => ({ ...current, ...next }));

  // The server derives the day from a timed start, so the date and the start time move together.
  const changeDate = (date: string) =>
    setValues((current) => ({
      ...current,
      date,
      startsAt: date && current.startsAt ? `${date}${current.startsAt.slice(10)}` : current.startsAt,
    }));
  const changeStartsAt = (startsAt: string) =>
    setValues((current) => ({ ...current, startsAt, date: startsAt ? startsAt.slice(0, 10) : current.date }));

  // The remembered agenda space is only known after mount; take it over when it arrives.
  React.useEffect(() => setValues((current) => ({ ...current, spaceKey: initial.spaceKey })), [initial.spaceKey]);

  const canSubmit = !busy && values.title.trim() !== "" && values.date !== "" && (mode === "edit" || values.spaceKey !== "");

  // "Today" is the browser's day, so it is read after mount; the server-rendered form never guesses it.
  const [days, setDays] = React.useState<{ today: string; tomorrow: string } | null>(null);
  React.useEffect(() => setDays({ today: todayISO(), tomorrow: tomorrowISO() }), []);
  const today = days?.today ?? null;
  const tomorrow = days?.tomorrow ?? null;

  return (
    <>
      <form
        data-slot="meeting-form"
        className="@container flex w-full max-w-2xl flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSubmit) void onSubmit(values);
        }}
      >
        <div className="grid gap-3 rounded-lg border border-border bg-card p-3">
          <div className="grid gap-1.5">
            <Label htmlFor={id("title")}>{t("title")}</Label>
            <Input
              id={id("title")}
              value={values.title}
              onChange={(e) => patch({ title: e.target.value })}
              maxLength={255}
              required
              autoFocus={mode === "create"}
            />
          </div>
          {bookingLocked ? <p className="text-xs text-muted-foreground">{t("bookingLocked")}</p> : null}
          <fieldset disabled={bookingLocked} className="m-0 min-w-0 border-0 p-0">
            <MeetingWhenFields
              values={values}
              patch={patch}
              id={id}
              changeDate={changeDate}
              changeStartsAt={changeStartsAt}
              today={today}
              tomorrow={tomorrow}
            />
          </fieldset>
          {repeatable ? <MeetingRepeatFields values={values} patch={patch} id={id} selectClassName={SELECT_CLASS} /> : null}
          {recurring ? <MeetingScopeFields values={values} patch={patch} id={id} /> : null}
        </div>

        <MeetingFormSections
          values={values}
          patch={patch}
          id={id}
          mode={mode}
          members={members}
          spaces={spaces}
          projects={projects}
          places={places}
          bookingLocked={bookingLocked}
          attendeeNotes={attendeeNotes}
        />

        {mode === "create" ? <p className="text-xs text-muted-foreground">{t("attachmentsAfterSave")}</p> : null}

        <div className="flex justify-end gap-2">
          {cancelHref ? (
            <Button asChild variant="ghost">
              <Link
                href={cancelHref}
                aria-disabled={busy || undefined}
                onClick={(event) => {
                  // A client-side navigation never fires beforeunload, so Cancel asks for itself.
                  if (busy || guarded) event.preventDefault();
                  if (!busy && guarded) setDiscardOpen(true);
                }}
              >
                {tc("cancel")}
              </Link>
            </Button>
          ) : null}
          <Button type="submit" disabled={!canSubmit} aria-busy={busy || undefined}>
            {submitLabel}
          </Button>
        </div>
      </form>
      {cancelHref ? (
        <AlertDialog open={discardOpen} onOpenChange={setDiscardOpen}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>{t("discardTitle")}</AlertDialogTitle>
              <AlertDialogDescription>{t("discardBody")}</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>{t("keepEditing")}</AlertDialogCancel>
              <AlertDialogAction asChild>
                <Link href={cancelHref}>{t("discardConfirm")}</Link>
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : null}
    </>
  );
}
