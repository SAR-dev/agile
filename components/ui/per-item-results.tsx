"use client";

import { CircleCheck, CircleX, MinusCircle, RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

export type PerItemResultStatus = "success" | "failed" | "skipped";

export type PerItemResult = {
  id: string;
  label: string;
  status: PerItemResultStatus;
  message?: string;
};

type PerItemResultsProps = {
  results?: PerItemResult[];
  loading?: boolean;
  onRetryFailed?: () => void;
  disabled?: boolean;
  className?: string;
};

const STATUS_ICON: Record<PerItemResultStatus, typeof CircleCheck> = {
  success: CircleCheck,
  failed: CircleX,
  skipped: MinusCircle,
};

const STATUS_CLASS: Record<PerItemResultStatus, string> = {
  success: "text-primary-strong",
  failed: "text-destructive",
  skipped: "text-muted-foreground",
};

/** Per-row success/failure summary after a batch action, with retry-failed (Wave 0). */
function PerItemResults({ results = [], loading, onRetryFailed, disabled, className }: PerItemResultsProps) {
  const t = useTranslations("sharedUi.perItem");
  const success = results.filter((result) => result.status === "success").length;
  const failed = results.filter((result) => result.status === "failed").length;

  if (loading) {
    return (
      <div data-slot="per-item-results" aria-busy="true" className={cn("flex items-center gap-2 text-sm text-muted-foreground", className)}>
        <Spinner /> {t("loading")}
      </div>
    );
  }

  if (results.length === 0) {
    return (
      <p data-slot="per-item-results" className={cn("text-sm text-muted-foreground", className)}>
        {t("empty")}
      </p>
    );
  }

  return (
    <div data-slot="per-item-results" className={cn("flex flex-col gap-2 rounded-lg border border-border bg-card p-3", className)}>
      <div className="flex items-center gap-2">
        <span role="status" className="text-sm font-medium">
          {t("summary", { success, failed })}
        </span>
        <div className="flex-1" />
        {failed > 0 && onRetryFailed ? (
          <Button type="button" variant="secondary" size="sm" disabled={disabled} onClick={onRetryFailed}>
            <RotateCcw className="size-4" /> {t("retryFailed")}
          </Button>
        ) : null}
      </div>
      <ul className="flex max-h-48 flex-col gap-1 overflow-y-auto">
        {results.map((result) => {
          const Icon = STATUS_ICON[result.status];
          return (
            <li key={result.id} className="flex items-start gap-2 text-sm">
              <Icon className={cn("mt-0.5 size-4 shrink-0", STATUS_CLASS[result.status])} aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{result.label}</span>
                {result.message ? <span className="block text-xs break-words text-muted-foreground">{result.message}</span> : null}
              </span>
              {result.status === "skipped" ? <span className="shrink-0 text-xs text-muted-foreground">{t("skipped")}</span> : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export type { PerItemResultsProps };
export { PerItemResults };
