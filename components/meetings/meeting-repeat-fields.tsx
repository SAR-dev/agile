"use client";

import { useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MAX_OCCURRENCES, RECURRENCE_FREQUENCIES, type RecurrenceFrequency } from "@/lib/meetings/recurrence";
import type { MeetingFormValues } from "./meeting-form";

type Props = {
  values: MeetingFormValues;
  patch: (next: Partial<MeetingFormValues>) => void;
  id: (field: string) => string;
  selectClassName: string;
};

/** New meetings: how often it repeats, and whether it ends after a number of meetings or on a date. */
export function MeetingRepeatFields({ values, patch, id, selectClassName }: Props) {
  const t = useTranslations("meetings");
  return (
    <div className="flex flex-wrap items-end gap-2" data-slot="meeting-repeat">
      <div className="grid gap-1.5">
        <Label htmlFor={id("repeat")}>{t("repeat.label")}</Label>
        <select
          id={id("repeat")}
          value={values.repeat}
          onChange={(e) => patch({ repeat: e.target.value as RecurrenceFrequency | "" })}
          className={selectClassName}
        >
          <option value="">{t("repeat.never")}</option>
          {RECURRENCE_FREQUENCIES.map((frequency) => (
            <option key={frequency} value={frequency}>
              {t(`repeat.${frequency}`)}
            </option>
          ))}
        </select>
      </div>
      {values.repeat ? (
        <>
          <div className="grid gap-1.5">
            <Label htmlFor={id("repeat-ends")}>{t("repeat.ends")}</Label>
            <select
              id={id("repeat-ends")}
              value={values.repeatEnds}
              onChange={(e) => patch({ repeatEnds: e.target.value === "until" ? "until" : "count" })}
              className={selectClassName}
            >
              <option value="count">{t("repeat.afterCount")}</option>
              <option value="until">{t("repeat.onDate")}</option>
            </select>
          </div>
          {values.repeatEnds === "count" ? (
            <Input
              type="number"
              aria-label={t("repeat.count")}
              className="w-24"
              min={2}
              max={MAX_OCCURRENCES}
              required
              value={values.repeatCount}
              onChange={(e) => patch({ repeatCount: e.target.value })}
            />
          ) : (
            <Input
              type="date"
              aria-label={t("repeat.endDate")}
              className="w-40"
              min={values.date}
              required
              value={values.repeatUntil}
              onChange={(e) => patch({ repeatUntil: e.target.value })}
            />
          )}
        </>
      ) : null}
    </div>
  );
}

/** Editing an occurrence: whether the change stops here or carries on to the later meetings. */
export function MeetingScopeFields({ values, patch, id }: Omit<Props, "selectClassName">) {
  const t = useTranslations("meetings");
  return (
    <fieldset className="grid gap-1.5" data-slot="meeting-scope">
      <legend className="mb-1.5 text-sm font-medium">{t("repeat.applyTo")}</legend>
      {(["this", "following"] as const).map((scope) => (
        <span key={scope} className="flex items-center gap-1.5">
          <input
            type="radio"
            id={id(`scope-${scope}`)}
            name={id("scope")}
            className="accent-primary"
            checked={values.seriesScope === scope}
            onChange={() => patch({ seriesScope: scope })}
          />
          <Label htmlFor={id(`scope-${scope}`)}>{t(scope === "this" ? "repeat.thisOnly" : "repeat.thisAndFollowing")}</Label>
        </span>
      ))}
    </fieldset>
  );
}
