"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { todayISO, tomorrowISO } from "@/lib/format/date";
import { meetingProvider, PROVIDER_LABEL_KEYS } from "@/lib/meetings/provider";
import { MEETING_KINDS, type MeetingKind } from "@/lib/meetings/types";
import { type AttendeeOption, MeetingAttendeesCard } from "./meeting-attendees-card";
import type { MeetingFormValues } from "./meeting-form";
import { MeetingFormSection } from "./meeting-form-section";
import { MeetingPlaceField, type PlaceOption } from "./meeting-place-field";

const DURATION_PRESETS = [15, 30, 45, 60] as const;
const DEFAULT_DURATION = "30";
export const SELECT_CLASS =
  "h-8 w-full rounded-lg border border-border bg-card px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring/40";

/** The next half hour on this computer's clock, never past 23:30 so the day does not change. */
function nextHalfHour(now = new Date()): string {
  const minutes = Math.min(Math.ceil((now.getHours() * 60 + now.getMinutes()) / 30) * 30, 23 * 60 + 30);
  return `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`;
}

type FieldProps = {
  values: MeetingFormValues;
  patch: (next: Partial<MeetingFormValues>) => void;
  id: (field: string) => string;
};

/** "When": the date (with Today/Tomorrow), and a start time unless the meeting lasts all day. */
export function MeetingWhenFields({
  values,
  patch,
  id,
  changeDate,
  changeStartsAt,
  today,
  tomorrow,
}: FieldProps & {
  changeDate: (date: string) => void;
  changeStartsAt: (startsAt: string) => void;
  today: string | null;
  tomorrow: string | null;
}) {
  const t = useTranslations("meetings");
  // Kept apart from the value, so clearing the time while retyping it does not hide the input.
  const [timed, setTimed] = React.useState(values.startsAt !== "");

  const changeAllDay = (allDay: boolean) => {
    setTimed(!allDay);
    if (allDay) {
      patch({ startsAt: "" });
      return;
    }
    changeStartsAt(`${values.date || todayISO()}T${nextHalfHour()}`);
    if (!values.duration) patch({ duration: DEFAULT_DURATION });
  };

  return (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1.5 text-sm font-medium">{t("when")}</legend>
      <div className="flex flex-wrap items-center gap-2">
        <Input
          id={id("date")}
          type="date"
          aria-label={t("date")}
          className="w-40"
          required
          value={values.date}
          onChange={(e) => changeDate(e.target.value)}
        />
        {timed ? (
          <Input
            id={id("starts-at")}
            type="time"
            aria-label={t("startTime")}
            className="w-32"
            required
            value={values.startsAt.slice(11)}
            onChange={(e) => changeStartsAt(e.target.value && values.date ? `${values.date}T${e.target.value}` : "")}
          />
        ) : null}
        <span className="flex items-center gap-1.5">
          <Checkbox id={id("all-day")} checked={!timed} onCheckedChange={(checked) => changeAllDay(checked === true)} />
          <Label htmlFor={id("all-day")}>{t("allDay")}</Label>
        </span>
      </div>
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
    </fieldset>
  );
}

/** Everything beyond title and "When", grouped: Schedule, People, Where, Organize. */
export function MeetingFormSections({
  values,
  patch,
  id,
  mode,
  members,
  spaces,
  projects,
  places,
  bookingLocked,
  attendeeNotes = {},
}: FieldProps & {
  mode: "create" | "edit";
  members: AttendeeOption[];
  spaces: { key: string; name: string }[];
  projects: { key: string; name: string }[];
  places: PlaceOption[];
  bookingLocked: boolean;
  attendeeNotes?: Record<string, string>;
}) {
  const t = useTranslations("meetings");
  const provider = meetingProvider(values.videoUrl);
  const editing = mode === "edit";
  const join = (parts: (string | false | undefined)[]) => parts.filter(Boolean).join(", ") || t("notSet");
  const space = spaces.find((item) => item.key === values.spaceKey);
  const placeName = places.find((item) => item.id === values.placeId)?.name;

  return (
    <>
      <MeetingFormSection
        title={t("sectionSchedule")}
        summary={join([values.duration !== "" && t("durationPreset", { minutes: Number(values.duration) })])}
        defaultOpen={editing && values.duration !== ""}
      >
        <fieldset disabled={bookingLocked} className="m-0 grid min-w-0 content-start gap-1.5 border-0 p-0 @lg:col-span-2">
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
        </fieldset>
      </MeetingFormSection>

      <MeetingFormSection
        title={t("sectionPeople")}
        summary={join([
          t("peopleCount", { count: values.attendeeIds.length }),
          Object.keys(attendeeNotes).length > 0 && t("people.unavailableCount", { count: Object.keys(attendeeNotes).length }),
        ])}
        defaultOpen={editing && values.attendeeIds.length > 0}
      >
        <MeetingAttendeesCard
          members={members}
          selectedIds={values.attendeeIds}
          onChange={(attendeeIds) => patch({ attendeeIds })}
          className="border-0 p-0 @lg:col-span-2"
          notes={attendeeNotes}
        />
      </MeetingFormSection>

      <MeetingFormSection
        title={t("sectionWhere")}
        summary={join([placeName ?? values.location, provider ? t(PROVIDER_LABEL_KEYS[provider]) : values.videoUrl])}
        defaultOpen={values.location !== "" || values.placeId !== "" || values.videoUrl !== ""}
      >
        <MeetingPlaceField values={values} patch={patch} id={id} places={places} locked={bookingLocked} selectClassName={SELECT_CLASS} />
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
      </MeetingFormSection>

      <MeetingFormSection
        title={t("sectionOrganize")}
        summary={join([t(`kind.${values.kind}`), values.projectKey, mode === "create" && space?.name])}
        defaultOpen={values.kind !== "other" || (editing && values.projectKey !== "")}
      >
        <div className="grid content-start gap-1.5">
          <Label htmlFor={id("kind")}>{t("kind.label")}</Label>
          <select
            id={id("kind")}
            value={values.kind}
            onChange={(e) => patch({ kind: e.target.value as MeetingKind })}
            className={SELECT_CLASS}
          >
            {MEETING_KINDS.map((kind) => (
              <option key={kind} value={kind}>
                {t(`kind.${kind}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="grid content-start gap-1.5">
          <Label htmlFor={id("project")}>{t("project")}</Label>
          <select
            id={id("project")}
            value={values.projectKey}
            onChange={(e) => patch({ projectKey: e.target.value })}
            className={SELECT_CLASS}
          >
            <option value="">{t("noProject")}</option>
            {projects.map((project) => (
              <option key={project.key} value={project.key}>
                {project.name} ({project.key})
              </option>
            ))}
          </select>
        </div>
        {mode === "create" ? (
          <div className="grid content-start gap-1.5">
            <Label htmlFor={id("space")}>{t("space")}</Label>
            <select id={id("space")} value={values.spaceKey} onChange={(e) => patch({ spaceKey: e.target.value })} className={SELECT_CLASS}>
              {spaces.map((item) => (
                <option key={item.key} value={item.key}>
                  {item.name} ({item.key})
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </MeetingFormSection>
    </>
  );
}
