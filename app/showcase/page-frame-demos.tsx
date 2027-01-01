"use client";

import { useTranslations } from "next-intl";
import { PageBody, PageHeader } from "@/components/shell/page-header";
import { PageSkeletonBody } from "@/components/system/page-skeleton";
import { Button } from "@/components/ui/button";
import { WikiPageFrame } from "@/components/wiki/page-frame";
import { Section } from "./section";

/** Static showcase of the five page types: same `h-14` header line, widths per type. */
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
        <div className="rounded-lg border border-border bg-background">
          <PageHeader title={t("pageFrameSettings")} meta={t("pageHeaderHint")} />
          <PageBody>
            <div className="max-w-2xl rounded-lg border border-border bg-card p-4 text-sm text-muted-foreground">
              {t("pageFrameSettingsBody")}
            </div>
          </PageBody>
        </div>
        <div className="rounded-lg border border-border bg-background">
          <p className="border-b border-border px-5 py-3 text-sm font-medium">{t("pageFrameReading")}</p>
          <WikiPageFrame>
            <p className="text-sm text-muted-foreground">{t("pageFrameReadingBody")}</p>
          </WikiPageFrame>
        </div>
        <div className="overflow-hidden rounded-lg border border-border bg-background">
          <p className="border-b border-border px-5 py-3 text-sm font-medium">{t("pageFrameFullHeight")}</p>
          <div className="flex h-40">
            <div className="w-44 shrink-0 border-r border-border bg-sidebar p-3 text-xs text-muted-foreground">
              {t("pageFrameFullHeightList")}
            </div>
            <div className="min-w-0 flex-1 p-3 text-sm text-muted-foreground">{t("pageFrameFullHeightBody")}</div>
          </div>
        </div>
        <div className="overflow-hidden rounded-lg border border-border bg-background">
          <p className="border-b border-border px-5 py-3 text-sm font-medium">{t("pageFrameSkeleton")}</p>
          <PageSkeletonBody />
        </div>
      </div>
    </Section>
  );
}
