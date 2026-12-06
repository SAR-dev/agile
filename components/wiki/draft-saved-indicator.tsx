import { Check, Circle } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

export type DraftSaveState = "saved" | "saving" | "unsaved";

type DraftSavedIndicatorProps = {
  state?: DraftSaveState;
  savedAt?: string;
  className?: string;
};

const MESSAGES: Record<DraftSaveState, string> = {
  saved: "Saved",
  saving: "Saving…",
  unsaved: "Unsaved changes",
};

export function DraftSavedIndicator({ state = "saved", savedAt, className }: DraftSavedIndicatorProps) {
  const Icon = state === "saved" ? Check : Circle;
  return (
    <span
      data-slot="draft-saved-indicator"
      data-state={state}
      role="status"
      aria-live="polite"
      className={cn("inline-flex items-center gap-1.5 text-xs text-muted-foreground", className)}
    >
      {state === "saving" ? <Spinner /> : <Icon className="size-4" aria-hidden="true" />}
      <span>
        {MESSAGES[state]}
        {state === "saved" && savedAt ? ` ${savedAt}` : ""}
      </span>
    </span>
  );
}
