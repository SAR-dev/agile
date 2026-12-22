"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { adminSetVirusScanSettingsAction } from "@/app/actions/admin";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { VirusScanSettings } from "@/lib/attachments/virus-scan";
import { useAdminAction } from "../../use-admin-action";

type Props = {
  /** Stored policy from the server. */
  initial: VirusScanSettings;
  /** Master env switch (VIRUS_SCAN_ENABLED): when off, nothing here takes effect. */
  masterEnabled: boolean;
  /** Live probe result rendered by the server page. */
  status: { reachable: boolean; version: string | null };
};

/** System-admin controls for upload virus scanning (policy only — the scanner endpoint stays env-configured). */
export function VirusScanSection({ initial, masterEnabled, status }: Props) {
  const t = useTranslations("admin");
  const { run, pending } = useAdminAction();
  const [saved, setSaved] = React.useState(initial);
  const [enabled, setEnabled] = React.useState(initial.enabled);
  const [failClosed, setFailClosed] = React.useState(initial.failClosed);
  const [timeoutS, setTimeoutS] = React.useState(String(Math.round(initial.timeoutMs / 1000)));
  const [timeoutError, setTimeoutError] = React.useState<string | null>(null);
  const dirty = enabled !== saved.enabled || failClosed !== saved.failClosed || Number.parseInt(timeoutS, 10) * 1000 !== saved.timeoutMs;
  const disabled = pending || !masterEnabled;

  const save = () => {
    setTimeoutError(null);
    const timeoutMs = Number.parseInt(timeoutS, 10) * 1000;
    run(
      () =>
        adminSetVirusScanSettingsAction({
          enabled,
          failClosed,
          timeoutMs,
        }),
      t("virusScanSaved"),
      () => setSaved({ enabled, failClosed, timeoutMs }),
      (error) => {
        if (error.fields?.timeoutMs) setTimeoutError(error.fields.timeoutMs);
      },
    );
  };

  return (
    <section
      className="flex flex-col gap-4 rounded-lg border border-border bg-card p-4"
      aria-labelledby="virus-scan-title"
      aria-busy={pending || undefined}
    >
      <div>
        <h2 id="virus-scan-title" className="text-base font-semibold">
          {t("virusScanSettingsTitle")}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("virusScanHint")}</p>
      </div>

      <p role="status" className={status.reachable ? "text-xs text-muted-foreground" : "text-xs text-destructive"}>
        {status.reachable ? `${t("virusScanReachable")}${status.version ? ` · ${status.version}` : ""}` : t("virusScanUnreachable")}
      </p>
      {!masterEnabled ? <p className="text-xs text-destructive">{t("virusScanEnvDisabled")}</p> : null}

      <fieldset disabled={disabled} className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
        <div className="flex items-center gap-2">
          <Checkbox id="virus-scan-enabled" checked={enabled} onCheckedChange={(checked) => setEnabled(checked === true)} />
          <Label htmlFor="virus-scan-enabled" className="text-xs font-medium">
            {t("virusScanEnabled")}
          </Label>
        </div>
        <div className="flex items-center gap-2">
          <Checkbox id="virus-scan-fail-closed" checked={failClosed} onCheckedChange={(checked) => setFailClosed(checked === true)} />
          <Label htmlFor="virus-scan-fail-closed" className="text-xs font-medium">
            {t("virusScanFailClosed")}
          </Label>
        </div>
        <div className="flex max-w-56 flex-col gap-1.5">
          <Label htmlFor="virus-scan-timeout" className="text-xs font-medium">
            {t("virusScanTimeoutS")}
          </Label>
          <Input
            id="virus-scan-timeout"
            type="number"
            min="1"
            max="600"
            value={timeoutS}
            aria-invalid={timeoutError ? true : undefined}
            aria-describedby={timeoutError ? "virus-scan-timeout-error" : undefined}
            onChange={(event) => setTimeoutS(event.target.value)}
          />
          {timeoutError ? (
            <p id="virus-scan-timeout-error" role="alert" className="text-xs text-destructive">
              {timeoutError}
            </p>
          ) : null}
        </div>
      </fieldset>

      <div>
        <Button type="button" size="sm" disabled={disabled || !dirty} onClick={save}>
          {t("virusScanSave")}
        </Button>
      </div>
    </section>
  );
}
