"use client";

import { AlertTriangle } from "lucide-react";
import { useTranslations } from "next-intl";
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
  const t = useTranslations("wiki");
  return (
    <Alert data-slot="conflict-banner" className={cn("border-border-strong bg-muted text-foreground", className)}>
      <AlertTriangle className="size-4 text-destructive" aria-hidden="true" />
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <AlertTitle className="font-semibold">{t("conflictTitle")}</AlertTitle>
        <AlertDescription>
          <p className="text-sm text-muted-foreground">{t("conflictBody", { editor: editorName, time: editedAt })}</p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="secondary" onClick={onViewTheirVersion}>
              {t("viewTheirVersion")}
            </Button>
            <Button type="button" size="sm" variant="secondary" onClick={onCopyMyChanges}>
              {t("copyMyChanges")}
            </Button>
            <Button type="button" size="sm" variant="destructive" onClick={onOverwrite}>
              {t("overwrite")}
            </Button>
          </div>
        </AlertDescription>
      </div>
    </Alert>
  );
}
