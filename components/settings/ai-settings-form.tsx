"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import {
  removeAiSettingsAction,
  saveAiSettingsAction,
  setAiEnabledAction,
  setAiUploadsAction,
  testAiConnectionAction,
} from "@/app/actions/ai";
import { AI_CODE, AiSettingsGuide } from "@/components/settings/ai-settings-guide";
import { InfoBox } from "@/components/system/info-box";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Lozenge } from "@/components/ui/lozenge";
import { Switch } from "@/components/ui/switch";
import type { AiSettingsView } from "@/lib/ai/settings-service";

const EMPTY: AiSettingsView = {
  baseUrl: null,
  model: null,
  enabled: false,
  supportsImages: false,
  allowPdfUploads: false,
  hasApiKey: false,
  updatedAt: null,
  updatedByName: null,
};

/** Owner form for the workspace AI server; members see the same fields read-only. */
export function AiSettingsForm({ slug, initial, canManage }: { slug: string; initial: AiSettingsView; canManage: boolean }) {
  const t = useTranslations("ai");
  const [view, setView] = React.useState(initial);
  const [baseUrl, setBaseUrl] = React.useState(initial.baseUrl ?? "");
  const [model, setModel] = React.useState(initial.model ?? "");
  const [apiKey, setApiKey] = React.useState("");
  const [clearApiKey, setClearApiKey] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = React.useState<Record<string, string>>({});
  const [removeOpen, setRemoveOpen] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [testResult, setTestResult] = React.useState<{ ok: boolean; message: string } | null>(null);
  const [testing, setTesting] = React.useState(false);
  const configured = view.baseUrl !== null;
  const dirty = baseUrl !== (view.baseUrl ?? "") || model !== (view.model ?? "") || apiKey.trim() !== "" || clearApiKey;

  const apply = (next: AiSettingsView) => {
    setView(next);
    setBaseUrl(next.baseUrl ?? "");
    setModel(next.model ?? "");
    setApiKey("");
    setClearApiKey(false);
    setTestResult(null);
  };

  const focusField = (id: string) => setTimeout(() => document.getElementById(id)?.focus(), 0);

  const save = async () => {
    if (pending) return;
    if (!baseUrl.trim()) {
      setFieldErrors({ baseUrl: t("baseUrlRequired") });
      setError(null);
      focusField("ai-base-url");
      return;
    }
    if (!model.trim()) {
      setFieldErrors({ model: t("modelRequired") });
      setError(null);
      focusField("ai-model");
      return;
    }
    setPending(true);
    const result = await saveAiSettingsAction({
      slug,
      baseUrl,
      model,
      apiKey: apiKey.trim() || undefined,
      clearApiKey: clearApiKey || undefined,
      expectedUpdatedAt: view.updatedAt ?? undefined,
    });
    setPending(false);
    if (!result.ok) {
      const fields = result.error.fields ?? {};
      setFieldErrors(fields);
      if (Object.keys(fields).length === 0) {
        setError(result.error.message);
      } else {
        setError(null);
        const first = fields.baseUrl ? "ai-base-url" : fields.model ? "ai-model" : "ai-api-key";
        focusField(first);
      }
      return;
    }
    setError(null);
    setFieldErrors({});
    apply(result.data);
    toast.success(t("saved"));
  };

  const test = async () => {
    if (pending) return;
    setPending(true);
    setTesting(true);
    setTestResult(null);
    const result = await testAiConnectionAction({ slug });
    setTesting(false);
    setPending(false);
    setTestResult(result.ok ? { ok: true, message: t("testOk") } : { ok: false, message: result.error.message });
  };

  const toggle = async (enabled: boolean) => {
    if (pending) return;
    setPending(true);
    const result = await setAiEnabledAction({ slug, enabled });
    setPending(false);
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setView(result.data);
  };

  const toggleUploads = async (choice: { supportsImages?: boolean; allowPdfUploads?: boolean }) => {
    if (pending) return;
    setPending(true);
    const result = await setAiUploadsAction({ slug, ...choice });
    setPending(false);
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setView(result.data);
  };

  const remove = async () => {
    if (pending) return;
    setPending(true);
    const result = await removeAiSettingsAction({ slug });
    setPending(false);
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setRemoveOpen(false);
    apply(EMPTY);
    toast.success(t("removed"));
  };

  const testHint = !configured ? t("testNeedsSave") : dirty ? t("testNeedsResave") : null;

  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">{t("status")}</span>
        {configured ? (
          <Lozenge tone={view.enabled ? "done" : "neutral"}>{view.enabled ? t("enabledState") : t("disabledState")}</Lozenge>
        ) : (
          <Lozenge>{t("notConfiguredState")}</Lozenge>
        )}
      </div>
      {!configured ? <InfoBox>{t("notConfigured")}</InfoBox> : null}

      <div className="flex flex-col gap-4">
        <h2 className="text-sm font-semibold">{t("stepConnect")}</h2>
        <AiSettingsGuide savedBaseUrl={initial.baseUrl} />
        <div className="grid gap-1.5">
          <Label htmlFor="ai-base-url">{t("baseUrl")}</Label>
          <Input
            id="ai-base-url"
            value={baseUrl}
            disabled={!canManage || pending}
            aria-invalid={fieldErrors.baseUrl ? true : undefined}
            aria-describedby={fieldErrors.baseUrl ? "ai-base-url-error" : "ai-base-url-hint"}
            placeholder={t("baseUrlPlaceholder")}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              setBaseUrl(event.target.value);
              setError(null);
              setFieldErrors((prev) => ({ ...prev, baseUrl: "" }));
            }}
          />
          {fieldErrors.baseUrl ? (
            <p id="ai-base-url-error" role="alert" className="text-xs text-destructive">
              {fieldErrors.baseUrl}
            </p>
          ) : (
            <p id="ai-base-url-hint" className="text-xs text-muted-foreground">
              {t.rich("baseUrlHint", AI_CODE)}
            </p>
          )}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ai-model">{t("model")}</Label>
          <Input
            id="ai-model"
            value={model}
            disabled={!canManage || pending}
            aria-invalid={fieldErrors.model ? true : undefined}
            aria-describedby={fieldErrors.model ? "ai-model-error" : "ai-model-hint"}
            placeholder={t("modelPlaceholder")}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              setModel(event.target.value);
              setError(null);
              setFieldErrors((prev) => ({ ...prev, model: "" }));
            }}
          />
          {fieldErrors.model ? (
            <p id="ai-model-error" role="alert" className="text-xs text-destructive">
              {fieldErrors.model}
            </p>
          ) : (
            <p id="ai-model-hint" className="text-xs text-muted-foreground">
              {t.rich("modelHint", AI_CODE)}
            </p>
          )}
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ai-api-key">{t("apiKey")}</Label>
          <Input
            id="ai-api-key"
            type="password"
            autoComplete="off"
            spellCheck={false}
            disabled={!canManage || clearApiKey || pending}
            aria-invalid={fieldErrors.apiKey ? true : undefined}
            aria-describedby={fieldErrors.apiKey ? "ai-api-key-error" : "ai-api-key-help"}
            value={apiKey}
            placeholder={view.hasApiKey ? t("apiKeyHint") : t("apiKeyOptional")}
            onChange={(event) => {
              setApiKey(event.target.value);
              setError(null);
              setFieldErrors((prev) => ({ ...prev, apiKey: "" }));
            }}
          />
          {fieldErrors.apiKey ? (
            <p id="ai-api-key-error" role="alert" className="text-xs text-destructive">
              {fieldErrors.apiKey}
            </p>
          ) : (
            <p id="ai-api-key-help" className="text-xs text-muted-foreground">
              {t.rich("apiKeyHelp", AI_CODE)}
            </p>
          )}
          {view.hasApiKey ? (
            <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
              <span className="font-mono">••••••••</span>
              <span>{t("storedKey")}</span>
              {canManage ? (
                <Button type="button" variant="link" size="sm" disabled={pending} onClick={() => setClearApiKey((value) => !value)}>
                  {clearApiKey ? t("keepKey") : t("removeKey")}
                </Button>
              ) : null}
            </div>
          ) : null}
          {clearApiKey ? <p className="text-xs text-destructive">{t("keyWillBeRemoved")}</p> : null}
        </div>

        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}

        {canManage ? (
          <div className="grid gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" onClick={() => void save()} disabled={pending}>
                {t("save")}
              </Button>
              <Button
                type="button"
                variant="secondary"
                onClick={() => void test()}
                disabled={!configured || dirty || pending}
                aria-describedby="ai-test-status"
              >
                {testing ? t("testing") : t("test")}
              </Button>
            </div>
            <p
              id="ai-test-status"
              role="status"
              className={testResult && !testResult.ok && !testHint ? "text-xs text-destructive" : "text-xs text-muted-foreground"}
            >
              {testHint ?? testResult?.message}
            </p>
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-2 border-t border-border pt-4">
        <h2 className="text-sm font-semibold">{t("stepEnable")}</h2>
        <div className="flex flex-wrap items-center gap-2">
          <Switch
            id="ai-enabled"
            aria-label={t("enabled")}
            checked={view.enabled}
            disabled={!canManage || !configured || pending}
            onCheckedChange={(value) => void toggle(value)}
          />
          <Label htmlFor="ai-enabled">{t("enabled")}</Label>
          {!configured ? <span className="text-xs text-muted-foreground">{t("enableHint")}</span> : null}
        </div>
        <p className="text-xs text-muted-foreground">{t("privacyNote")}</p>
        <h3 className="mt-2 text-sm font-semibold">{t("uploads")}</h3>
        <div className="flex flex-wrap items-center gap-2">
          <Switch
            id="ai-pdfs"
            aria-label={t("pdfs")}
            aria-describedby="ai-pdfs-hint"
            checked={view.allowPdfUploads}
            disabled={!canManage || !configured || pending}
            onCheckedChange={(value) => void toggleUploads({ allowPdfUploads: value })}
          />
          <Label htmlFor="ai-pdfs">{t("pdfs")}</Label>
        </div>
        <p id="ai-pdfs-hint" className="text-xs text-muted-foreground">
          {t("pdfsHint")}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Switch
            id="ai-images"
            aria-label={t("images")}
            aria-describedby="ai-images-hint"
            checked={view.supportsImages}
            disabled={!canManage || !configured || pending}
            onCheckedChange={(value) => void toggleUploads({ supportsImages: value })}
          />
          <Label htmlFor="ai-images">{t("images")}</Label>
        </div>
        <p id="ai-images-hint" className="text-xs text-muted-foreground">
          {t("imagesHint")}
        </p>
      </div>

      {canManage && configured ? (
        <div className="border-t border-border pt-4">
          <AlertDialog
            open={removeOpen}
            onOpenChange={(open) => {
              if (!open && pending) return;
              setRemoveOpen(open);
            }}
          >
            <AlertDialogTrigger asChild>
              <Button type="button" variant="destructive" disabled={pending}>
                {t("remove")}
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>{t("removeTitle")}</AlertDialogTitle>
                <AlertDialogDescription>{t("removeDescription")}</AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel disabled={pending}>{t("cancel")}</AlertDialogCancel>
                <AlertDialogAction
                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                  disabled={pending}
                  aria-busy={pending || undefined}
                  onClick={(event) => {
                    event.preventDefault();
                    void remove();
                  }}
                >
                  {t("remove")}
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      ) : null}
    </div>
  );
}
