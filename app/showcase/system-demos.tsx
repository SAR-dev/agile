"use client";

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
  if (shouldThrow) throw new Error("Demo render failure");
  return <p className="text-sm text-muted-foreground">This section loaded successfully.</p>;
}

function ErrorBoundaryDemo() {
  const [shouldThrow, setShouldThrow] = React.useState(false);
  return (
    <div className="flex max-w-lg flex-col gap-2">
      <ErrorBoundary onReset={() => setShouldThrow(false)}>
        <BrokenContent shouldThrow={shouldThrow} />
      </ErrorBoundary>
      <div>
        <Button variant="secondary" size="sm" onClick={() => setShouldThrow(true)}>
          Trigger error
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">Demo: trigger an error, then use Retry to recover the section.</p>
    </div>
  );
}

export default function SystemShowcase() {
  return (
    <>
      <Section title="System: page states">
        <div className="grid gap-4 lg:grid-cols-2">
          <NotFoundPage className="min-h-0" />
          <NoAccessPage className="min-h-0" />
          <Error500Page className="min-h-0" />
          <MaintenancePage className="min-h-0" />
        </div>
      </Section>

      <Section title="System: notices">
        <div className="grid gap-4 lg:grid-cols-2">
          <InfoBox>Announcements and read-only notices use the same muted box so system messages never compete with app content.</InfoBox>
          <ReadOnlyNotice />
        </div>
      </Section>

      <Section title="System: error boundary">
        <ErrorBoundaryDemo />
      </Section>

      <Section title="System: keyboard shortcuts">
        <div className="flex flex-wrap items-center gap-3">
          <ShortcutsDialog />
          <p className="text-sm text-muted-foreground">Click the keyboard icon, or press ? outside a text field.</p>
        </div>
      </Section>

      <Section title="System: skeleton variants">
        <div className="grid gap-4 lg:grid-cols-3">
          <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
            <p className="text-[11px] font-medium text-muted-foreground uppercase">Rows</p>
            <RowSkeleton />
            <RowSkeleton className="w-5/6" />
            <RowSkeleton className="w-2/3" />
          </div>
          <CardSkeleton />
          <PanelSkeleton />
        </div>
      </Section>
    </>
  );
}
