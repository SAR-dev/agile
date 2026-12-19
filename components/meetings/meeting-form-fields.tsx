"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { todayISO, tomorrowISO } from "@/lib/format/date";
import { meetingProvider, PROVIDER_LABEL_KEYS } from "@/lib/meetings/provider";
import { MEETING_KINDS, type MeetingKind } from "@/lib/meetings/types";
import type { MeetingFormValues } from "./meeting-form";

const DURATION_PRESETS = [15, 30, 45, 60] as const;

/**
 * The schedule fields of MeetingForm: date (with Today/Tomorrow), start time,
 * duration, kind, location and the live meeting link. Split out to keep the
 * form under the size ratchet.
 */
export function MeetingFormFields({
  values,
  patch,
  id,
  changeDate,
  changeStartsAt,
  today,
  tomorrow,
}: {
  values: MeetingFormValues;
  patch: (next: Partial<MeetingFormValues>) => void;
  id: (field: string) => string;
  changeDate: (date: string) => void;
  changeStartsAt: (startsAt: string) => void;
  today: string | null;
  tomorrow: string | null;
}) {
  const t = useTranslations("meetings");
  const provider = meetingProvider(values.videoUrl);
  return (
    <>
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
    </>
  );
}
