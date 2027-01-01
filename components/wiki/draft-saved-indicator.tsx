import { Check, Circle } from "lucide-react";
import { useTranslations } from "next-intl";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

export type DraftSaveState = "saved" | "saving" | "unsaved";

type DraftSavedIndicatorProps = {
  state?: DraftSaveState;
  savedAt?: string;
  className?: string;
};

export function DraftSavedIndicator({ state = "saved", savedAt, className }: DraftSavedIndicatorProps) {
  const t = useTranslations("wiki");
  const message = state === "saved" ? t("saved") : state === "saving" ? t("saving") : t("unsavedChanges");
  const Icon = state === "saved" ? Check : Circle;
  return (
    <span
      data-slot="draft-saved-indicator"
      data-state={state}
      role="status"
      aria-live="polite"
      className={cn("inline-flex w-40 shrink-0 items-center gap-1.5 truncate text-xs text-muted-foreground", className)}
    >
      {state === "saving" ? <Spinner /> : <Icon className="size-4" aria-hidden="true" />}
      <span>
        {message}
        {state === "saved" && savedAt ? ` ${savedAt}` : ""}
      </span>
    </span>
  );
}
