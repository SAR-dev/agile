"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { removeAiSettingsAction, saveAiSettingsAction, setAiEnabledAction, testAiConnectionAction } from "@/app/actions/ai";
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

const EMPTY: AiSettingsView = { baseUrl: null, model: null, enabled: false, hasApiKey: false, updatedAt: null, updatedByName: null };

/** Owner form for the workspace AI server; members see the same fields read-only. */
export function AiSettingsForm({ slug, initial, canManage }: { slug: string; initial: AiSettingsView; canManage: boolean }) {
  const t = useTranslations("ai");
  const [view, setView] = React.useState(initial);
  const [baseUrl, setBaseUrl] = React.useState(initial.baseUrl ?? "");
  const [model, setModel] = React.useState(initial.model ?? "");
  const [apiKey, setApiKey] = React.useState("");
  const [clearApiKey, setClearApiKey] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const configured = view.baseUrl !== null;
  const dirty = baseUrl !== (view.baseUrl ?? "") || model !== (view.model ?? "") || apiKey.trim() !== "" || clearApiKey;

  const apply = (next: AiSettingsView) => {
    setView(next);
    setBaseUrl(next.baseUrl ?? "");
    setModel(next.model ?? "");
    setApiKey("");
    setClearApiKey(false);
  };

  const save = async () => {
    if (!baseUrl.trim()) {
      setError(t("baseUrlRequired"));
      return;
    }
    if (!model.trim()) {
      setError(t("modelRequired"));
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
      setError(result.error.message);
      return;
    }
    setError(null);
    apply(result.data);
    toast.success(t("saved"));
  };

  const test = async () => {
    setPending(true);
    const result = await testAiConnectionAction({ slug });
    setPending(false);
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    toast.success(t("testOk"));
  };

  const toggle = async (enabled: boolean) => {
    setPending(true);
    const result = await setAiEnabledAction({ slug, enabled });
    setPending(false);
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    setView(result.data);
  };

  const remove = async () => {
    setPending(true);
    const result = await removeAiSettingsAction({ slug });
    setPending(false);
    if (!result.ok) {
      toast.error(result.error.message);
      return;
    }
    apply(EMPTY);
    toast.success(t("removed"));
  };

  return (
    <div className="flex max-w-4xl flex-col gap-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold">{t("status")}</span>
        {configured ? (
          <Lozenge tone={view.enabled ? "done" : "neutral"}>{view.enabled ? t("enabledState") : t("disabledState")}</Lozenge>
        ) : (
          <Lozenge>{t("notConfiguredState")}</Lozenge>
        )}
      </div>
      {!configured ? <InfoBox>{t("notConfigured")}</InfoBox> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label htmlFor="ai-base-url">{t("baseUrl")}</Label>
          <Input
            id="ai-base-url"
            value={baseUrl}
            readOnly={!canManage}
            disabled={pending}
            placeholder={t("baseUrlPlaceholder")}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              setBaseUrl(event.target.value);
              setError(null);
            }}
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="ai-model">{t("model")}</Label>
          <Input
            id="ai-model"
            value={model}
            readOnly={!canManage}
            disabled={pending}
            placeholder={t("modelPlaceholder")}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => {
              setModel(event.target.value);
              setError(null);
            }}
          />
        </div>
        <div className="grid gap-1.5 sm:col-span-2">
          <Label htmlFor="ai-api-key">{t("apiKey")}</Label>
          <Input
            id="ai-api-key"
            type="password"
            autoComplete="off"
            spellCheck={false}
            readOnly={!canManage}
            disabled={clearApiKey || pending}
            value={apiKey}
            placeholder={view.hasApiKey ? t("apiKeyHint") : t("apiKeyOptional")}
            onChange={(event) => {
              setApiKey(event.target.value);
              setError(null);
            }}
          />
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
        <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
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
      </div>

      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
      <p className="text-xs text-muted-foreground">{t("privacyNote")}</p>

      {canManage ? (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-4">
          <div className="flex items-center gap-2">
            <Button type="button" variant="secondary" onClick={() => void test()} disabled={!configured || dirty || pending}>
              {t("test")}
            </Button>
            <Button type="button" onClick={() => void save()} disabled={pending}>
              {t("save")}
            </Button>
          </div>
          {configured ? (
            <AlertDialog>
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
                  <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
                  <AlertDialogAction
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    onClick={() => void remove()}
                  >
                    {t("remove")}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
