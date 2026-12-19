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
import { todayISO } from "@/lib/format/date";
import { meetingProvider, PROVIDER_LABEL_KEYS } from "@/lib/meetings/provider";
import type { MeetingDetailView, MeetingKind } from "@/lib/meetings/types";
import { type AttendeeOption, MeetingAttendeesCard } from "./meeting-attendees-card";
import { useBeforeUnload } from "./meeting-hooks";

export const MEETING_KINDS = ["standup", "planning", "retro", "review", "other"] as const satisfies readonly MeetingKind[];

const DURATION_PRESETS = [15, 30, 45, 60] as const;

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
  videoUrl: string;
  /** Agenda space; only used when creating (the agenda page already exists on edit). */
  spaceKey: string;
  attendeeIds: string[];
};

const pad = (n: number) => String(n).padStart(2, "0");

/** `YYYY-MM-DDTHH:mm` in the browser's zone, the value a `datetime-local` input holds. */
export function toLocalInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Tomorrow's date as `YYYY-MM-DD`, from the same "today" the form's default uses. */
function tomorrowISO(): string {
  const [y = 0, m = 1, d = 1] = todayISO().split("-").map(Number);
  const next = new Date(y, m - 1, d + 1);
  return `${next.getFullYear()}-${pad(next.getMonth() + 1)}-${pad(next.getDate())}`;
}

/**
 * A blank form for a new meeting: today, no start time, no attendees. A server-rendered
 * page passes `today` (in the user's zone) so the first paint and hydration agree.
 */
export function emptyMeetingFormValues(spaceKey: string, today: string = todayISO()): MeetingFormValues {
  return {
    title: "",
    date: today,
    startsAt: "",
    duration: "",
    kind: "other",
    location: "",
    videoUrl: "",
    spaceKey,
    attendeeIds: [],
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
    videoUrl: meeting.videoUrl ?? "",
    spaceKey: "",
    attendeeIds: meeting.attendees.map((person) => person.id),
  };
}

/** The fields that create and update share, in the shape both server actions accept. */
export function meetingFieldsPayload(values: MeetingFormValues) {
  return {
    title: values.title.trim(),
    meetingDate: values.date || undefined,
    startsAt: values.startsAt ? new Date(values.startsAt).toISOString() : null,
    durationMinutes: values.duration ? Number(values.duration) : null,
    location: values.location.trim() || null,
    videoUrl: values.videoUrl.trim() || null,
    kind: values.kind,
    attendeeIds: values.attendeeIds,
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
    current.videoUrl !== initial.videoUrl ||
    current.spaceKey !== initial.spaceKey ||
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
  busy: boolean;
  submitLabel: string;
  onSubmit: (values: MeetingFormValues) => void | Promise<void>;
  /** Where Cancel goes (a plain link). With unsaved edits it asks before leaving. */
  cancelHref?: string;
  /** Ask before leaving the page while there are unsaved edits: the browser prompt on reload or close, and a confirmation on Cancel. */
  warnUnsaved?: boolean;
};

/**
 * One meeting form for creating and editing: the fields on the left, the
 * attendees card on the right. It lays itself out from its own width (a
 * container query), so the same form is two columns on a page and one column
 * inside a dialog or on a phone.
 */
export function MeetingForm({
  idPrefix,
  mode,
  initial,
  members,
  spaces = [],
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
  const provider = meetingProvider(values.videoUrl);

  const guarded = warnUnsaved && isDirty(values, initial);
  useBeforeUnload(guarded);
  const [discardOpen, setDiscardOpen] = React.useState(false);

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

  const canSubmit =
    !busy && values.title.trim() !== "" && (values.date !== "" || values.startsAt !== "") && (mode === "edit" || values.spaceKey !== "");

  // "Today" is the browser's day, so it is read after mount; the server-rendered form never guesses it.
  const [days, setDays] = React.useState<{ today: string; tomorrow: string } | null>(null);
  React.useEffect(() => setDays({ today: todayISO(), tomorrow: tomorrowISO() }), []);
  const today = days?.today ?? null;
  const tomorrow = days?.tomorrow ?? null;

  return (
    <>
      <form
        data-slot="meeting-form"
        className="@container flex flex-col gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (canSubmit) void onSubmit(values);
        }}
      >
        <div className="grid gap-3 @3xl:grid-cols-[minmax(0,1fr)_20rem] @3xl:items-start">
          <div className="grid gap-3 rounded-lg border border-border bg-card p-3 @lg:grid-cols-2">
            <div className="grid gap-1.5 @lg:col-span-2">
              <Label htmlFor={id("title")}>{t("title")}</Label>
              <Input id={id("title")} value={values.title} onChange={(e) => patch({ title: e.target.value })} maxLength={255} required />
            </div>

            <div className="grid content-start gap-1.5">
              <Label htmlFor={id("date")}>{t("date")}</Label>
              <Input id={id("date")} type="date" value={values.date} onChange={(e) => changeDate(e.target.value)} />
              <div className="flex flex-wrap gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant={values.date === today ? "subtle" : "secondary"}
                  aria-pressed={values.date === today}
                  onClick={() => changeDate(today ?? todayISO())}
                >
                  {t("dateToday")}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={values.date === tomorrow ? "subtle" : "secondary"}
                  aria-pressed={values.date === tomorrow}
                  onClick={() => changeDate(tomorrow ?? tomorrowISO())}
                >
                  {t("dateTomorrow")}
                </Button>
              </div>
            </div>

            <div className="grid content-start gap-1.5">
              <Label htmlFor={id("starts-at")}>{t("startTime")}</Label>
              <Input id={id("starts-at")} type="datetime-local" value={values.startsAt} onChange={(e) => changeStartsAt(e.target.value)} />
            </div>

            <div className="grid content-start gap-1.5">
              <Label htmlFor={id("duration")}>{t("durationMinutes")}</Label>
              <Input
                id={id("duration")}
                type="number"
                min={5}
                max={480}
                value={values.duration}
                onChange={(e) => patch({ duration: e.target.value })}
              />
              <div className="flex flex-wrap gap-1">
                {DURATION_PRESETS.map((minutes) => (
                  <Button
                    key={minutes}
                    type="button"
                    size="sm"
                    variant={values.duration === String(minutes) ? "subtle" : "secondary"}
                    aria-pressed={values.duration === String(minutes)}
                    onClick={() => patch({ duration: String(minutes) })}
                  >
                    {t("durationPreset", { minutes })}
                  </Button>
                ))}
              </div>
            </div>

            <div className="grid content-start gap-1.5">
              <Label htmlFor={id("kind")}>{t("kind.label")}</Label>
              <select
                id={id("kind")}
                value={values.kind}
                onChange={(e) => patch({ kind: e.target.value as MeetingKind })}
                className="h-8 w-full rounded-lg border border-border bg-card px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
              >
                {MEETING_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {t(`kind.${kind}`)}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid content-start gap-1.5">
              <Label htmlFor={id("location")}>{t("location")}</Label>
              <Input id={id("location")} value={values.location} onChange={(e) => patch({ location: e.target.value })} maxLength={200} />
            </div>

            <div className="grid content-start gap-1.5">
              <Label htmlFor={id("video")}>{t("videoUrl")}</Label>
              <Input
                id={id("video")}
                type="url"
                placeholder="https://meet.google.com/..."
                value={values.videoUrl}
                onChange={(e) => patch({ videoUrl: e.target.value })}
                maxLength={500}
              />
              {provider ? (
                <p className="text-xs text-muted-foreground" data-slot="meeting-provider">
                  {t(PROVIDER_LABEL_KEYS[provider])}
                </p>
              ) : null}
            </div>

            {mode === "create" ? (
              <div className="grid content-start gap-1.5">
                <Label htmlFor={id("space")}>{t("space")}</Label>
                <select
                  id={id("space")}
                  value={values.spaceKey}
                  onChange={(e) => patch({ spaceKey: e.target.value })}
                  className="h-8 w-full rounded-lg border border-border bg-card px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  {spaces.map((space) => (
                    <option key={space.key} value={space.key}>
                      {space.name} ({space.key})
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>

          <MeetingAttendeesCard members={members} selectedIds={values.attendeeIds} onChange={(attendeeIds) => patch({ attendeeIds })} />
        </div>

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
