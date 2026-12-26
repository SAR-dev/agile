import { Info } from "lucide-react";
import { useTranslations } from "next-intl";
import type * as React from "react";

export const AI_CODE = {
  code: (chunks: React.ReactNode) => (
    <code className="wrap-anywhere rounded bg-card px-1 py-0.5 font-mono text-[11px] text-foreground">{chunks}</code>
  ),
};

/** Maps the parts of a provider snippet (notably Cloudflare Workers AI) to the three form fields. */
export function AiSettingsGuide() {
  const t = useTranslations("ai");
  return (
    <div className="rounded-lg border border-border bg-muted/50 p-3">
      <div className="flex gap-2">
        <Info aria-hidden="true" className="mt-px size-4 shrink-0 text-muted-foreground" />
        <div className="grid min-w-0 gap-2 text-xs wrap-anywhere">
          <p className="font-semibold text-foreground">{t("guideTitle")}</p>
          <p className="text-muted-foreground">{t.rich("guideIntro", AI_CODE)}</p>
          <dl className="grid gap-2">
            <div className="grid gap-0.5 sm:grid-cols-[110px_1fr] sm:gap-3">
              <dt className="font-medium text-foreground">{t("baseUrl")}</dt>
              <dd className="text-muted-foreground">{t.rich("guideBaseUrl", AI_CODE)}</dd>
            </div>
            <div className="grid gap-0.5 sm:grid-cols-[110px_1fr] sm:gap-3">
              <dt className="font-medium text-foreground">{t("model")}</dt>
              <dd className="text-muted-foreground">{t.rich("guideModel", AI_CODE)}</dd>
            </div>
            <div className="grid gap-0.5 sm:grid-cols-[110px_1fr] sm:gap-3">
              <dt className="font-medium text-foreground">{t("apiKey")}</dt>
              <dd className="text-muted-foreground">{t.rich("guideApiKey", AI_CODE)}</dd>
            </div>
          </dl>
          <p className="text-muted-foreground">{t.rich("guideWorkersNote", AI_CODE)}</p>
        </div>
      </div>
    </div>
  );
}
