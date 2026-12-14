"use client";

import { Eye, EyeOff, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import * as React from "react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { cn } from "@/lib/utils";

type SecretRevealProps = {
  /** The one-time secret. Displayed masked until revealed; never logged. */
  value: string;
  title?: string;
  description?: string;
  label?: string;
  onRotate?: () => void;
  rotateDisabled?: boolean;
  /** When set, rotating first asks for confirmation with this title/body (the old value stops working). */
  rotateConfirmTitle?: string;
  rotateConfirmBody?: string;
  disabled?: boolean;
  className?: string;
};

/** One-time secret display (Wave 0): masked by default, copy, warn-once warning, rotate. */
function SecretReveal({
  value,
  title,
  description,
  label,
  onRotate,
  rotateDisabled,
  rotateConfirmTitle,
  rotateConfirmBody,
  disabled,
  className,
}: SecretRevealProps) {
  const t = useTranslations("sharedUi.secret");
  const tc = useTranslations("common");
  const [revealed, setRevealed] = React.useState(false);
  return (
    <div data-slot="secret-reveal" className={cn("flex flex-col gap-3 rounded-lg border border-border bg-card p-4", className)}>
      <div className="flex flex-col gap-1">
        <p className="text-sm font-semibold">{title ?? t("title")}</p>
        <p className="text-sm text-muted-foreground">{description ?? t("description")}</p>
      </div>
      <div className="flex flex-col gap-1.5">
        <span className="text-[11px] font-semibold text-muted-foreground">{label ?? t("label")}</span>
        <div className="flex min-w-0 items-center gap-2">
          <code className="min-w-0 flex-1 overflow-hidden rounded-lg border border-border bg-muted px-2.5 py-2 font-mono text-xs break-all">
            {revealed ? value : "••••••••••••••••"}
          </code>
          <Button
            type="button"
            variant="secondary"
            size="icon-sm"
            disabled={disabled}
            aria-label={revealed ? t("hide") : t("reveal")}
            aria-pressed={revealed}
            onClick={() => setRevealed((current) => !current)}
          >
            {revealed ? <EyeOff /> : <Eye />}
          </Button>
          <CopyButton value={value} iconOnly disabled={disabled} />
        </div>
      </div>
      <p role="note" className="rounded-md bg-panel-note-bg px-2.5 py-2 text-xs text-panel-note-fg">
        {t("wontShowAgain")}
      </p>
      {onRotate ? (
        <div className="flex justify-end">
          {rotateConfirmTitle && rotateConfirmBody ? (
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button type="button" variant="secondary" size="sm" disabled={disabled || rotateDisabled}>
                  <RefreshCw className="size-4" />
                  {t("rotate")}
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>{rotateConfirmTitle}</AlertDialogTitle>
                  <AlertDialogDescription>{rotateConfirmBody}</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>{tc("cancel")}</AlertDialogCancel>
                  <AlertDialogAction disabled={rotateDisabled} onClick={onRotate}>
                    {t("rotate")}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          ) : (
            <Button type="button" variant="secondary" size="sm" disabled={disabled || rotateDisabled} onClick={onRotate}>
              <RefreshCw className="size-4" />
              {t("rotate")}
            </Button>
          )}
        </div>
      ) : null}
    </div>
  );
}

export type { SecretRevealProps };
export { SecretReveal };
