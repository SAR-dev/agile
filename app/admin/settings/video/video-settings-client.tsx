"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { adminSetVideoSettingsAction } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  type ContextVideoPolicy,
  VIDEO_CONTEXTS,
  type VideoContext,
  type VideoProcessingSettings,
  videoPresetSchema,
} from "@/lib/videos/context";
import { useAdminAction } from "../../use-admin-action";
import { FieldGroup, FieldHint } from "../field-layout";

type Contexts = Record<VideoContext, ContextVideoPolicy>;

function numberValue(raw: string): number {
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function AdminVideoSettingsClient({ initial }: { initial: VideoProcessingSettings }) {
  const t = useTranslations("admin");
  const { run, pending } = useAdminAction();
  const [contexts, setContexts] = React.useState<Contexts>(initial.contexts);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});

  const patch = (context: VideoContext, partial: Partial<ContextVideoPolicy>) => {
    setContexts((prev) => ({ ...prev, [context]: { ...prev[context], ...partial } }));
    setFieldErrors({});
  };

  const contextLabel = (context: VideoContext) =>
    context === "ticket" ? t("contextTicket") : context === "comment" ? t("contextComment") : t("contextWiki");

  /** `kb` fields are stored in bytes but edited in kilobytes. */
  const numberField = (context: VideoContext, field: keyof ContextVideoPolicy, label: string, min = 0, kb = false, hint?: string) => {
    const policy = contexts[context];
    const stored = policy[field];
    const value = kb ? Math.round(Number(stored ?? 0) / 1024) : Number(stored ?? 0);
    const inputId = `video-${context}-${field}`;
    const error = fieldErrors[`contexts.${context}.${field}`];
    return (
      <div className="flex flex-col gap-1.5">
        <Label htmlFor={inputId} className="text-xs font-medium">
          {label}
        </Label>
        <Input
          id={inputId}
          type="number"
          min={min}
          disabled={pending || policy.runAt === "off"}
          aria-invalid={error ? true : undefined}
          aria-describedby={hint ? `${inputId}-hint` : undefined}
          value={value}
          onChange={(event) => patch(context, { [field]: numberValue(event.target.value) * (kb ? 1024 : 1) })}
        />
        <FieldHint id={`${inputId}-hint`}>{hint}</FieldHint>
        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    );
  };

  const onSubmit = (event: React.FormEvent) => {
    event.preventDefault();
    run(
      () => adminSetVideoSettingsAction({ contexts }),
      t("videoSettingsSaved"),
      undefined,
      (error) => setFieldErrors(error.fields ?? {}),
    );
  };

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      <p className="max-w-3xl text-sm text-muted-foreground">{t("videoSettingsHelp")}</p>
      {VIDEO_CONTEXTS.map((context) => {
        const policy = contexts[context];
        return (
          <section
            key={context}
            className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4"
            aria-labelledby={`video-${context}-title`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 id={`video-${context}-title`} className="text-base font-semibold">
                {contextLabel(context)}
              </h2>
              <div className="flex items-center gap-2">
                <Label htmlFor={`video-${context}-runAt`} className="text-xs font-medium">
                  {t("runAt")}
                </Label>
                <Select
                  value={policy.runAt}
                  disabled={pending}
                  onValueChange={(value) => patch(context, { runAt: value === "server" ? "server" : "off" })}
                >
                  <SelectTrigger id={`video-${context}-runAt`} className="w-56">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="off">{t("runAtOff")}</SelectItem>
                    <SelectItem value="server">{t("runAtServer")}</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <FieldGroup title={t("groupSize")}>
              {numberField(context, "maxWidth", t("maxWidthPx"), 0, false, t("hintZeroNoLimit"))}
              {numberField(context, "maxHeight", t("maxHeightPx"), 0, false, t("hintZeroNoLimit"))}
              {numberField(context, "minSizeBytes", t("minSizeKb"), 0, true, t("hintZeroNeverSkip"))}
            </FieldGroup>
            <FieldGroup title={t("groupOutput")}>
              {numberField(context, "crf", t("videoQualityCrf"), 16, false, t("hintLowerBetter"))}
              <div className="flex flex-col gap-1.5">
                <Label htmlFor={`video-${context}-preset`} className="text-xs font-medium">
                  {t("encoderPreset")}
                </Label>
                <Select
                  value={policy.preset}
                  disabled={pending || policy.runAt === "off"}
                  onValueChange={(value) => {
                    const parsed = videoPresetSchema.safeParse(value);
                    if (parsed.success) patch(context, { preset: parsed.data });
                  }}
                >
                  <SelectTrigger id={`video-${context}-preset`}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {videoPresetSchema.options.map((preset) => (
                      <SelectItem key={preset} value={preset}>
                        {preset}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              {numberField(context, "audioBitrateKbps", t("audioBitrateKbps"), 0, false, t("hintZeroNoAudio"))}
              <div className="flex items-center gap-2 sm:col-span-full">
                <Checkbox
                  id={`video-${context}-keepIfSmaller`}
                  checked={policy.keepIfSmaller}
                  disabled={pending || policy.runAt === "off"}
                  onCheckedChange={(checked) => patch(context, { keepIfSmaller: checked === true })}
                />
                <Label htmlFor={`video-${context}-keepIfSmaller`} className="text-xs font-normal">
                  {t("keepIfSmaller")}
                </Label>
              </div>
            </FieldGroup>
          </section>
        );
      })}
      <div>
        <Button type="submit" disabled={pending}>
          {t("saveVideoSettings")}
        </Button>
      </div>
    </form>
  );
}
