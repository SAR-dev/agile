"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { adminSetImageSettingsAction } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { focusFirstInvalidField } from "@/lib/client/use-action-feedback";
import { formatBytes } from "@/lib/format/bytes";
import { resolveUploadLimits, UPLOAD_CONTEXTS, type UploadContext } from "@/lib/images/context";
import type { ContextImagePolicy, ImageProcessingSettings } from "@/lib/images/policy";
import { useAdminAction } from "../../use-admin-action";
import { FieldGroup, FieldHint } from "../field-layout";
import { PolicyCheckField, PolicyNumberField } from "./image-policy-fields";

type Contexts = ImageProcessingSettings["contexts"];

const PRESETS = ["off", "light", "balanced", "aggressive", "custom"] as const;
const RUN_ATS = [
  { value: "off", labelKey: "runAtOff" },
  { value: "server", labelKey: "runAtServer" },
  { value: "browser", labelKey: "runAtBrowser", disabled: true },
  { value: "background", labelKey: "runAtBackground", disabled: true },
] as const;
const FORMATS = [
  { value: "keep", labelKey: "formatKeep" },
  { value: "webp", labelKey: null },
  { value: "avif", labelKey: null },
  { value: "jpeg", labelKey: null },
] as const;

type TestResult = {
  originalSizeBytes: number;
  processedSizeBytes: number | null;
  mimeType: string | null;
  previewDataUrl: string | null;
};

function numberValue(raw: string): number {
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function AdminImageSettingsClient({ initial }: { initial: ImageProcessingSettings }) {
  const t = useTranslations("admin");
  const { run, pending } = useAdminAction();
  const [contexts, setContexts] = React.useState<Contexts>(initial.contexts);
  const [testContext, setTestContext] = React.useState<UploadContext>("ticket");
  const [testFile, setTestFile] = React.useState<File | null>(null);
  const [testPreviewUrl, setTestPreviewUrl] = React.useState<string | null>(null);
  const [testResult, setTestResult] = React.useState<TestResult | null>(null);
  const [testPending, setTestPending] = React.useState(false);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});

  const patch = (context: UploadContext, partial: Partial<ContextImagePolicy>) => {
    setContexts((prev) => ({ ...prev, [context]: { ...prev[context], ...partial } }));
    setFieldErrors((prev) => {
      const next = { ...prev };
      for (const field of Object.keys(partial)) delete next[`contexts.${context}.${field}`];
      return next;
    });
  };

  const copyFrom = (target: UploadContext, source: string) => {
    if (!UPLOAD_CONTEXTS.includes(source as UploadContext)) return;
    const from = source as UploadContext;
    // Merged, so copying into Feedback keeps its per-user storage limit, which the others do not have.
    setContexts((prev) => ({ ...prev, [target]: { ...prev[target], ...prev[from] } }));
  };

  const onTestFile = (file: File | null) => {
    if (testPreviewUrl) URL.revokeObjectURL(testPreviewUrl);
    setTestFile(file);
    setTestResult(null);
    setTestPreviewUrl(file ? URL.createObjectURL(file) : null);
  };

  const runTest = async () => {
    if (!testFile || testPending) return;
    setTestPending(true);
    try {
      const form = new FormData();
      form.set("file", testFile);
      form.set("policy", JSON.stringify(contexts[testContext]));
      const response = await fetch("/api/admin/image-test", { method: "POST", body: form });
      const body = (await response.json()) as { ok: boolean; data?: TestResult; error?: { message: string } };
      if (!body.ok || !body.data) {
        toast.error(body.error?.message ?? t("imageTestFailed"));
        return;
      }
      setTestResult(body.data);
    } catch {
      toast.error(t("imageTestFailed"));
    } finally {
      setTestPending(false);
    }
  };

  const contextLabel = (context: UploadContext) =>
    context === "ticket"
      ? t("contextTicket")
      : context === "comment"
        ? t("contextComment")
        : context === "wiki"
          ? t("contextWiki")
          : context === "feedback"
            ? t("contextFeedback")
            : t("contextProjectIcon");

  const numberField = (
    context: UploadContext,
    field: "quality" | "maxLongEdge" | "thumbnailWidth" | "thumbnailQuality",
    label: string,
    disabled = false,
    hint?: string,
  ) => (
    <PolicyNumberField
      id={`img-${context}-${field}`}
      label={label}
      value={contexts[context][field] ?? 0}
      disabled={disabled || pending}
      error={fieldErrors[`contexts.${context}.${field}`]}
      hint={hint}
      onRawChange={(raw) => patch(context, { [field]: numberValue(raw) })}
    />
  );

  // Upload-limit fields: always active (they apply regardless of the image
  // processing preset), stored on the same per-context policy.
  const uploadSizeField = (
    context: UploadContext,
    field: "maxFileSizeBytes" | "maxImageBytes" | "maxVideoBytes" | "maxAudioBytes",
    label: string,
  ) => {
    const limits = resolveUploadLimits(context, contexts[context]);
    return (
      <PolicyNumberField
        id={`img-${context}-${field}`}
        label={label}
        step="0.25"
        min="0"
        disabled={pending}
        error={fieldErrors[`contexts.${context}.${field}`]}
        value={Math.round((limits[field] / (1024 * 1024)) * 100) / 100}
        onRawChange={(raw) => {
          const mb = Number.parseFloat(raw);
          patch(context, { [field]: Number.isFinite(mb) ? Math.round(mb * 1024 * 1024) : 0 });
        }}
      />
    );
  };

  const userStorageField = () => (
    <PolicyNumberField
      id="img-feedback-maxUserStorageBytes"
      label={t("feedbackUserStorageMb")}
      min="1"
      disabled={pending}
      error={fieldErrors["contexts.feedback.maxUserStorageBytes"]}
      value={Math.round(contexts.feedback.maxUserStorageBytes / (1024 * 1024))}
      onRawChange={(raw) => {
        setContexts((prev) => ({ ...prev, feedback: { ...prev.feedback, maxUserStorageBytes: numberValue(raw) * 1024 * 1024 } }));
        setFieldErrors(({ "contexts.feedback.maxUserStorageBytes": _, ...rest }) => rest);
      }}
    />
  );

  const uploadCountField = (context: UploadContext) => {
    const limits = resolveUploadLimits(context, contexts[context]);
    return (
      <PolicyNumberField
        id={`img-${context}-maxFiles`}
        label={context === "feedback" ? t("feedbackMaxPhotos") : t("maxFilesPerTarget")}
        hint={context === "feedback" ? t("hintZeroNoUploads") : undefined}
        min="0"
        disabled={pending}
        error={fieldErrors[`contexts.${context}.maxFiles`]}
        value={limits.maxFiles}
        onRawChange={(raw) => patch(context, { maxFiles: numberValue(raw) })}
      />
    );
  };

  const checkField = (
    context: UploadContext,
    field: "stripMetadata" | "keepIfSmaller" | "replaceOriginal",
    label: string,
    disabled = false,
  ) => (
    <PolicyCheckField
      id={`img-${context}-${field}`}
      label={label}
      checked={contexts[context][field]}
      disabled={disabled || pending}
      onCheckedChange={(checked) => patch(context, { [field]: checked })}
    />
  );

  return (
    <div className="flex flex-col gap-5">
      <form
        className="flex flex-col gap-5"
        onSubmit={(event) => {
          event.preventDefault();
          setFieldErrors({});
          run(
            () => adminSetImageSettingsAction({ contexts }),
            t("imageSettingsSaved"),
            undefined,
            (error) => {
              if (!error.fields) return;
              setFieldErrors(error.fields);
              const ids: Record<string, string> = {};
              for (const field of Object.keys(error.fields)) {
                const parts = field.split(".");
                if (parts.length === 3 && parts[0] === "contexts") ids[field] = `img-${parts[1]}-${parts[2]}`;
              }
              setTimeout(() => focusFirstInvalidField(error.fields ?? {}, ids), 0);
            },
          );
        }}
      >
        {UPLOAD_CONTEXTS.map((context) => {
          const policy = contexts[context];
          const isCustom = policy.preset === "custom";
          return (
            <section
              key={context}
              className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4"
              aria-labelledby={`img-${context}-title`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-col gap-0.5">
                  <h2 id={`img-${context}-title`} className="text-base font-semibold">
                    {contextLabel(context)}
                  </h2>
                  {context === "feedback" ? <p className="text-xs text-muted-foreground">{t("feedbackImagesHint")}</p> : null}
                </div>
                <div className="w-56">
                  <Select disabled={pending} onValueChange={(value) => copyFrom(context, value)}>
                    <SelectTrigger aria-label={t("copyFrom")}>
                      <SelectValue placeholder={t("copyFrom")} />
                    </SelectTrigger>
                    <SelectContent>
                      {UPLOAD_CONTEXTS.filter((other) => other !== context).map((other) => (
                        <SelectItem key={other} value={other}>
                          {contextLabel(other)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <FieldGroup title={t("groupProcessing")}>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`img-${context}-runAt`} className="text-xs font-medium">
                    {t("runAt")}
                  </Label>
                  <Select
                    value={policy.runAt}
                    disabled={pending}
                    onValueChange={(value) => patch(context, { runAt: value as ContextImagePolicy["runAt"] })}
                  >
                    <SelectTrigger id={`img-${context}-runAt`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {RUN_ATS.map((option) => (
                        <SelectItem key={option.value} value={option.value} disabled={"disabled" in option && option.disabled}>
                          {t(option.labelKey)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`img-${context}-preset`} className="text-xs font-medium">
                    {t("preset")}
                  </Label>
                  <Select
                    value={policy.preset}
                    disabled={pending}
                    onValueChange={(value) => patch(context, { preset: value as ContextImagePolicy["preset"] })}
                  >
                    <SelectTrigger id={`img-${context}-preset`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {PRESETS.map((preset) => (
                        <SelectItem key={preset} value={preset}>
                          {preset === "off"
                            ? t("presetOff")
                            : preset === "light"
                              ? t("presetLight")
                              : preset === "balanced"
                                ? t("presetBalanced")
                                : preset === "aggressive"
                                  ? t("presetAggressive")
                                  : t("presetCustom")}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </FieldGroup>
              <FieldGroup title={t("groupOutput")}>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`img-${context}-format`} className="text-xs font-medium">
                    {t("imageFormat")}
                  </Label>
                  <Select
                    value={policy.format}
                    disabled={!isCustom || pending}
                    onValueChange={(value) => patch(context, { format: value as ContextImagePolicy["format"] })}
                  >
                    <SelectTrigger id={`img-${context}-format`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {FORMATS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.labelKey
                            ? t(option.labelKey)
                            : option.value === "jpeg"
                              ? "JPEG"
                              : option.value === "avif"
                                ? "AVIF"
                                : "WebP"}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`img-${context}-pngMode`} className="text-xs font-medium">
                    {t("pngMode")}
                  </Label>
                  <Select
                    value={policy.pngMode}
                    disabled={!isCustom || pending}
                    onValueChange={(value) => patch(context, { pngMode: value as ContextImagePolicy["pngMode"] })}
                  >
                    <SelectTrigger id={`img-${context}-pngMode`}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="preserve">{t("pngPreserve")}</SelectItem>
                      <SelectItem value="convert">{t("pngConvert")}</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                {numberField(context, "quality", t("quality"), !isCustom, t("hintRange100"))}
                {numberField(context, "maxLongEdge", t("maxLongEdge"), !isCustom, t("hintZeroNoLimit"))}
                <div className="flex flex-col gap-1.5">
                  <Label htmlFor={`img-${context}-minSizeKb`} className="text-xs font-medium">
                    {t("minSizeKb")}
                  </Label>
                  <Input
                    id={`img-${context}-minSizeKb`}
                    type="number"
                    disabled={!isCustom || pending}
                    aria-describedby={`img-${context}-minSizeKb-hint`}
                    value={Math.round(policy.minSizeBytes / 1024)}
                    onChange={(event) => patch(context, { minSizeBytes: numberValue(event.target.value) * 1024 })}
                  />
                  <FieldHint id={`img-${context}-minSizeKb-hint`}>{t("hintZeroNeverSkip")}</FieldHint>
                </div>
              </FieldGroup>
              <FieldGroup title={t("groupThumbnails")}>
                {numberField(context, "thumbnailWidth", t("thumbnailWidth"), false, t("hintZeroNoThumbs"))}
                {numberField(context, "thumbnailQuality", t("thumbnailQuality"), false, t("hintRange100"))}
              </FieldGroup>
              <FieldGroup title={t("groupLimits")}>
                {context === "project_icon" ? (
                  uploadSizeField(context, "maxFileSizeBytes", t("maxFileSizeMb"))
                ) : context === "feedback" ? (
                  // Photos only, so the file, video and audio limits do not apply.
                  <>
                    {uploadSizeField(context, "maxImageBytes", t("feedbackMaxPhotoMb"))}
                    {uploadCountField(context)}
                    {userStorageField()}
                  </>
                ) : (
                  <>
                    {uploadSizeField(context, "maxFileSizeBytes", t("maxOtherFileSizeMb"))}
                    {uploadSizeField(context, "maxImageBytes", t("maxImageSizeMb"))}
                    {uploadSizeField(context, "maxVideoBytes", t("maxVideoSizeMb"))}
                    {uploadSizeField(context, "maxAudioBytes", t("maxAudioSizeMb"))}
                    {uploadCountField(context)}
                  </>
                )}
              </FieldGroup>
              <FieldGroup title={t("groupOptions")}>
                <div className="flex flex-col gap-2 sm:col-span-full">
                  {checkField(context, "stripMetadata", t("stripMetadata"), !isCustom)}
                  {checkField(context, "keepIfSmaller", t("keepIfSmaller"), !isCustom)}
                  {checkField(context, "replaceOriginal", t("replaceOriginal"), !isCustom)}
                </div>
              </FieldGroup>
            </section>
          );
        })}

        <div>
          <Button type="submit" disabled={pending}>
            {t("saveImageSettings")}
          </Button>
        </div>
      </form>

      <section className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4" aria-labelledby="img-test-title">
        <div>
          <h2 id="img-test-title" className="text-base font-semibold">
            {t("imageTestTitle")}
          </h2>
          <p className="text-xs text-muted-foreground">{t("imageTestHint")}</p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="img-test-context" className="text-xs font-medium">
              {t("testContext")}
            </Label>
            <Select value={testContext} disabled={testPending} onValueChange={(value) => setTestContext(value as UploadContext)}>
              <SelectTrigger id="img-test-context" className="w-56">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {UPLOAD_CONTEXTS.map((context) => (
                  <SelectItem key={context} value={context}>
                    {contextLabel(context)}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="img-test-file" className="text-xs font-medium">
              {t("imageTestChoose")}
            </Label>
            <Input
              id="img-test-file"
              type="file"
              disabled={testPending}
              accept="image/png,image/jpeg,image/webp,image/gif,image/svg+xml"
              onChange={(event) => onTestFile(event.target.files?.[0] ?? null)}
            />
          </div>
          <Button type="button" variant="secondary" disabled={!testFile || testPending} onClick={runTest}>
            {t("imageTestRun")}
          </Button>
        </div>
        {testResult ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm">
              {t("imageTestBefore")}: {formatBytes(testResult.originalSizeBytes)}
              {" · "}
              {testResult.processedSizeBytes === null
                ? t("imageTestUnchanged")
                : `${t("imageTestAfter")}: ${formatBytes(testResult.processedSizeBytes)} (${testResult.mimeType ?? ""})`}
            </p>
            <div className="grid gap-3 sm:grid-cols-2">
              {testPreviewUrl ? (
                <figure className="flex flex-col gap-1.5">
                  <figcaption className="text-xs font-medium">{t("imageTestBefore")}</figcaption>
                  {/* Sample preview only; the bytes never leave this admin page flow. Object/data URLs cannot go through next/image. */}
                  {/* biome-ignore lint/performance/noImgElement: object-URL preview of the just-picked sample file */}
                  <img src={testPreviewUrl} alt="" className="max-h-64 rounded-lg border border-border object-contain" />
                </figure>
              ) : null}
              {testResult.previewDataUrl ? (
                <figure className="flex flex-col gap-1.5">
                  <figcaption className="text-xs font-medium">{t("imageTestAfter")}</figcaption>
                  {/* biome-ignore lint/performance/noImgElement: data-URL preview returned by the test endpoint */}
                  <img src={testResult.previewDataUrl} alt="" className="max-h-64 rounded-lg border border-border object-contain" />
                </figure>
              ) : null}
            </div>
          </div>
        ) : null}
      </section>
    </div>
  );
}
