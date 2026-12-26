import { useTranslations } from "next-intl";
import * as React from "react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export const AI_CODE = {
  code: (chunks: React.ReactNode) => (
    <code className="wrap-anywhere rounded bg-card px-1 py-0.5 font-mono text-[11px] text-foreground">{chunks}</code>
  ),
};

const PROVIDERS = ["openai", "cloudflare", "gemini", "openrouter", "others"] as const;
type Provider = (typeof PROVIDERS)[number];

const HOSTS: Record<string, Provider> = {
  "api.openai.com": "openai",
  "api.cloudflare.com": "cloudflare",
  "generativelanguage.googleapis.com": "gemini",
  "openrouter.ai": "openrouter",
};

function providerFor(baseUrl: string | null): Provider {
  if (!baseUrl) return "openai";
  try {
    return HOSTS[new URL(baseUrl).hostname] ?? "others";
  } catch {
    return "others";
  }
}

const FIELDS = ["baseUrl", "model", "apiKey"] as const;

/** Where each form value comes from, per provider. Open until a server is saved, then collapsed. */
export function AiSettingsGuide({ savedBaseUrl }: { savedBaseUrl: string | null }) {
  const t = useTranslations("ai");
  const [open, setOpen] = React.useState(savedBaseUrl === null);
  return (
    <details
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
      className="rounded-lg border border-border bg-muted/50 p-3 text-xs wrap-anywhere"
    >
      <summary className="cursor-pointer font-semibold text-foreground">{t("guideTitle")}</summary>
      <div className="mt-2 grid gap-3 text-muted-foreground">
        <p>{t("guideIntro")}</p>
        <Tabs defaultValue={providerFor(savedBaseUrl)} className="grid gap-3">
          <TabsList aria-label={t("guideProviderLabel")} className="h-auto flex-wrap">
            {PROVIDERS.map((provider) => (
              <TabsTrigger key={provider} value={provider} className="text-xs">
                {t(`guideProviders.${provider}.name`)}
              </TabsTrigger>
            ))}
          </TabsList>
          {PROVIDERS.map((provider) => (
            <TabsContent key={provider} value={provider} className="grid gap-2">
              <dl className="grid gap-2">
                {FIELDS.map((field) => (
                  <div key={field} className="grid gap-0.5 sm:grid-cols-[110px_1fr] sm:gap-3">
                    <dt className="font-medium text-foreground">{t(field)}</dt>
                    <dd>{t.rich(`guideProviders.${provider}.${field}`, AI_CODE)}</dd>
                  </div>
                ))}
              </dl>
              {provider === "cloudflare" ? <p>{t.rich("guideProviders.cloudflare.note", AI_CODE)}</p> : null}
            </TabsContent>
          ))}
        </Tabs>
      </div>
    </details>
  );
}
