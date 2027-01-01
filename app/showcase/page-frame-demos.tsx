"use client";

import { useTranslations } from "next-intl";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { Button } from "@/components/ui/button";
import { Section } from "./section";

/** Static showcase of the shared page frame: full-width divider, left-aligned content box. */
export function PageFrameDemos() {
  const t = useTranslations("showcase");
  return (
    <Section title={t("pageFrame")} group="foundations">
      <div className="flex flex-col gap-4">
        <div className="rounded-lg border border-border bg-background">
          <PageHeader
            title={t("pageHeaderCapped")}
            meta={t("pageHeaderHint")}
            actions={
              <Button size="sm" variant="secondary">
                {t("create")}
              </Button>
            }
          />
          <PageBody>
            <div className="rounded-lg border border-border bg-card p-3 text-sm text-muted-foreground">{t("pageBodyCapped")}</div>
          </PageBody>
        </div>
        <div className="rounded-lg border border-border bg-background">
          <PageHeader wide title={t("pageHeaderWide")} meta={t("pageHeaderHint")} />
          <PageBody wide>
            <div className="rounded-lg border border-border bg-card p-3 text-sm text-muted-foreground">{t("pageBodyWide")}</div>
          </PageBody>
        </div>
      </div>
    </Section>
  );
}
