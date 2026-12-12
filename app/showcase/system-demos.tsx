"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { Error500Page } from "@/components/system/error-500-page";
import { ErrorBoundary } from "@/components/system/error-boundary";
import { InfoBox, ReadOnlyNotice } from "@/components/system/info-box";
import { MaintenancePage } from "@/components/system/maintenance-page";
import { NoAccessPage } from "@/components/system/no-access-page";
import { NotFoundPage } from "@/components/system/not-found-page";
import { ShortcutsDialog } from "@/components/system/shortcuts-dialog";
import { CardSkeleton, PanelSkeleton, RowSkeleton } from "@/components/system/skeleton-variants";
import { Button } from "@/components/ui/button";
import { Section } from "./section";

function BrokenContent({ shouldThrow }: { shouldThrow: boolean }) {
  const t = useTranslations("showcase.system");
  if (shouldThrow) throw new Error("Demo render failure");
  return <p className="text-sm text-muted-foreground">{t("loadedSuccessfully")}</p>;
}

function ErrorBoundaryDemo() {
  const t = useTranslations("showcase.system");
  const [shouldThrow, setShouldThrow] = React.useState(false);
  return (
    <div className="flex max-w-lg flex-col gap-2">
      <ErrorBoundary onReset={() => setShouldThrow(false)}>
        <BrokenContent shouldThrow={shouldThrow} />
      </ErrorBoundary>
      <div>
        <Button variant="secondary" size="sm" onClick={() => setShouldThrow(true)}>
          {t("triggerError")}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{t("errorBoundaryHint")}</p>
    </div>
  );
}

export default function SystemShowcase() {
  const t = useTranslations("showcase.system");
  return (
    <>
      <Section title={t("sectionPageStates")}>
        <div className="grid gap-4 lg:grid-cols-2">
          <NotFoundPage className="min-h-0" />
          <NoAccessPage className="min-h-0" />
          <Error500Page className="min-h-0" />
          <MaintenancePage className="min-h-0" />
        </div>
      </Section>

      <Section title={t("sectionNotices")}>
        <div className="grid gap-4 lg:grid-cols-2">
          <InfoBox>{t("infoBox")}</InfoBox>
          <ReadOnlyNotice />
        </div>
      </Section>

      <Section title={t("sectionErrorBoundary")}>
        <ErrorBoundaryDemo />
      </Section>

      <Section title={t("sectionShortcuts")}>
        <div className="flex flex-wrap items-center gap-3">
          <ShortcutsDialog />
          <p className="text-sm text-muted-foreground">{t("shortcutsHint")}</p>
        </div>
      </Section>

      <Section title={t("sectionSkeletons")}>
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
