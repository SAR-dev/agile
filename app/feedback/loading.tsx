import { useTranslations } from "next-intl";
import { RowSkeleton } from "@/components/system/skeleton-variants";
import { Skeleton } from "@/components/ui/skeleton";

/** Fallback for `/feedback/*`; the shell is already on screen from the layout. */
export default function FeedbackLoading() {
  const t = useTranslations("common");
  return (
    <div aria-busy="true" aria-live="polite" className="flex flex-col gap-5 p-5">
      <span className="sr-only">{t("loading")}</span>
      <div className="flex flex-col gap-2 border-b border-border pb-3">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-3 w-56" />
      </div>
      <div className="flex flex-col gap-2 rounded-lg border border-border bg-card p-3">
        <RowSkeleton />
        <RowSkeleton />
        <RowSkeleton />
      </div>
    </div>
  );
}
