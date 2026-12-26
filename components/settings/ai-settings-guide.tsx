import { useTranslations } from "next-intl";
import * as React from "react";

export const AI_CODE = {
  code: (chunks: React.ReactNode) => (
    <code className="wrap-anywhere rounded bg-card px-1 py-0.5 font-mono text-[11px] text-foreground">{chunks}</code>
  ),
};

const FIELDS = [
  ["baseUrl", "guideBaseUrl"],
  ["model", "guideModel"],
  ["apiKey", "guideApiKey"],
] as const;

/** Where each form value comes from. Open until a server is saved, then collapsed. */
export function AiSettingsGuide({ defaultOpen }: { defaultOpen: boolean }) {
  const t = useTranslations("ai");
  const [open, setOpen] = React.useState(defaultOpen);
  return (
    <details
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="rounded-lg border border-border bg-muted/50 p-3 text-xs wrap-anywhere"
    >
      <summary className="cursor-pointer font-semibold text-foreground">{t("guideTitle")}</summary>
      <div className="mt-2 grid gap-2 text-muted-foreground">
        <p>{t("guideIntro")}</p>
        <dl className="grid gap-2">
          {FIELDS.map(([label, text]) => (
            <div key={label} className="grid gap-0.5 sm:grid-cols-[110px_1fr] sm:gap-3">
              <dt className="font-medium text-foreground">{t(label)}</dt>
              <dd>{t.rich(text, AI_CODE)}</dd>
            </div>
          ))}
        </dl>
        <p>{t.rich("guideWorkersNote", AI_CODE)}</p>
      </div>
    </details>
  );
}
