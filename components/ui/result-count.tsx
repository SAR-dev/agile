"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

type ResultCountProps = {
  shown: number;
  total: number;
  onLoadMore?: () => void;
  loading?: boolean;
  disabled?: boolean;
  className?: string;
};

/** "Showing 50 of N" footer with a load-more continuation (Wave 0). */
function ResultCount({ shown, total, onLoadMore, loading, disabled, className }: ResultCountProps) {
  const t = useTranslations("sharedUi.resultCount");
  const hasMore = shown < total;
  return (
    <div data-slot="result-count" className={cn("flex items-center gap-3 text-sm text-muted-foreground", className)}>
      <span aria-live="polite">{hasMore ? t("showing", { shown, total }) : t("allShown", { total })}</span>
      {loading ? (
        <span className="flex items-center gap-1.5">
          <Spinner /> {t("loading")}
        </span>
      ) : hasMore && onLoadMore ? (
        <Button type="button" variant="secondary" size="sm" disabled={disabled} onClick={onLoadMore}>
          {t("loadMore")}
        </Button>
      ) : null}
    </div>
  );
}

export type { ResultCountProps };
export { ResultCount };
