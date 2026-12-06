"use client";

import { AlertTriangle } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type ConflictBannerProps = {
  editedAt?: string;
  editorName?: string;
  onViewTheirVersion?: () => void;
  onOverwrite?: () => void;
  onCopyMyChanges?: () => void;
  className?: string;
};

export function ConflictBanner({
  editedAt = "2 minutes ago",
  editorName = "Rafi Sayed",
  onViewTheirVersion,
  onOverwrite,
  onCopyMyChanges,
  className,
}: ConflictBannerProps) {
  return (
    <Alert data-slot="conflict-banner" className={cn("border-border-strong bg-muted text-foreground", className)}>
      <AlertTriangle className="size-4 text-destructive" aria-hidden="true" />
      <AlertTitle className="font-semibold">This page was updated elsewhere</AlertTitle>
      <AlertDescription>
        <p className="text-sm text-muted-foreground">
          {editorName} saved a newer version {editedAt}. Choose how to continue before publishing your draft.
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <Button type="button" size="sm" variant="secondary" onClick={onViewTheirVersion}>
            View their version
          </Button>
          <Button type="button" size="sm" variant="secondary" onClick={onCopyMyChanges}>
            Copy my changes
          </Button>
          <Button type="button" size="sm" variant="destructive" onClick={onOverwrite}>
            Overwrite
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  );
}
