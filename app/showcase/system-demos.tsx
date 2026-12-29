"use client";

import { useTranslations } from "next-intl";
import { Error500Page } from "@/components/system/error-500-page";
import { InfoBox, ReadOnlyNotice } from "@/components/system/info-box";
import { MaintenancePage } from "@/components/system/maintenance-page";
import { NoAccessPage } from "@/components/system/no-access-page";
import { NotFoundPage } from "@/components/system/not-found-page";
import { ShortcutsDialog } from "@/components/system/shortcuts-dialog";
import { CardSkeleton, PanelSkeleton, RowSkeleton } from "@/components/system/skeleton-variants";
import { Section } from "./section";

export default function SystemShowcase() {
  const t = useTranslations("showcase.system");
  return (
    <>
      <Section title={t("sectionPageStates")} group="foundations">
        <div className="grid gap-4 lg:grid-cols-2">
          <NotFoundPage className="min-h-0" />
          <NoAccessPage className="min-h-0" />
          <Error500Page className="min-h-0" />
          <MaintenancePage className="min-h-0" />
        </div>
      </Section>

      <Section title={t("sectionNotices")} group="foundations">
        <div className="grid gap-4 lg:grid-cols-2">
          <InfoBox>{t("infoBox")}</InfoBox>
          <ReadOnlyNotice />
          <ReadOnlyNotice reasonKey="readOnlyReasonAutomations" />
          <ReadOnlyNotice reasonKey="readOnlyReasonComments" />
        </div>
      </Section>

      <Section title={t("sectionShortcuts")} group="foundations">
        <div className="flex flex-wrap items-center gap-3">
          <ShortcutsDialog />
          <p className="text-sm text-muted-foreground">{t("shortcutsHint")}</p>
        </div>
      </Section>

      <Section title={t("sectionSkeletons")} group="foundations">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="flex min-w-0 flex-col gap-2 rounded-lg border border-border bg-card p-3">
            <p className="text-[11px] font-medium text-muted-foreground uppercase">{t("rows")}</p>
            <RowSkeleton />
            <RowSkeleton className="w-5/6" />
            <RowSkeleton className="w-2/3" />
          </div>
          <CardSkeleton className="min-w-0" />
          <PanelSkeleton className="min-w-0" />
        </div>
      </Section>
    </>
  );
}
